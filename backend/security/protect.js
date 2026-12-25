/**
 * Puts the vault between one model and the database.
 *
 * Every read and write of the model passes through its driver collection, so that is where values
 * are locked and unlocked. The rest of Spark works with ordinary values, and cannot save a
 * protected field readable by mistake. The database cannot search, sort or add up what it cannot
 * read, so a query that tries is an error here, instead of quietly finding nothing.
 *
 * fields  locked as a whole
 * lists   lists that grow with $push: every entry is locked by itself
 * tokens  { emailToken: ['email'] }: a lookup token made from these fields. When it is made from one
 *         field, a search for that field is turned into a search for its token.
 */
const { seal, open, token, isSealed } = require('./vault');

const isEmpty = (value) => value === null || value === undefined || value === '';
const rootOf = (path) => path.split('.')[0];

function protect(model, { fields, lists = [], tokens = {} }) {
  const name = model.modelName;
  const hidden = new Set([...fields, ...lists]);
  const lookup = new Map(Object.entries(tokens).filter(([, from]) => from.length === 1).map(([key, [field]]) => [field, key]));
  const place = (field) => `${name}.${field}`;
  const refuse = (field, action) => { throw new Error(`${place(field)} is encrypted, so the database cannot ${action} it`); };

  const lock = (field, value) => (isEmpty(value) || isSealed(value) ? value : seal(place(field), value));
  const unlock = (field, value) => (isSealed(value) ? open(place(field), value) : value);
  const makeToken = (key, value) => (Array.isArray(value) ? value.map((v) => token(place(key), v)) : token(place(key), value));

  function lockValues(values) {
    const result = { ...values };
    for (const path of Object.keys(values)) if (path !== rootOf(path) && hidden.has(rootOf(path))) refuse(path, 'change part of');
    for (const [key, from] of Object.entries(tokens)) {
      const given = from.filter((field) => field in values);
      if (!given.length) continue;
      if (given.length < from.length) refuse(from.join(' + '), 'update part of');
      if (given.some((field) => isSealed(values[field]))) continue;
      result[key] = from.length === 1 ? makeToken(key, values[from[0]]) : makeToken(key, JSON.stringify(from.map((field) => String(values[field] ?? '').toLowerCase())));
    }
    for (const field of fields) if (field in values) result[field] = lock(field, values[field]);
    for (const field of lists) if (Array.isArray(values[field])) result[field] = values[field].map((entry) => lock(field, entry));
    return result;
  }

  function unlockDocument(doc) {
    if (!doc) return doc;
    for (const field of fields) if (field in doc) doc[field] = unlock(field, doc[field]);
    for (const field of lists) if (Array.isArray(doc[field])) doc[field] = doc[field].map((entry) => unlock(field, entry));
    return doc;
  }

  function lockUpdate(update) {
    if (Array.isArray(update)) refuse('A record', 'calculate');
    const result = {};
    for (const [operator, values] of Object.entries(update)) {
      if (operator === '$set' || operator === '$setOnInsert') { result[operator] = lockValues(values); continue; }
      result[operator] = { ...values };
      for (const [path, value] of Object.entries(values)) {
        const field = rootOf(path);
        if (!hidden.has(field)) continue;
        if (operator === '$push' && lists.includes(path)) {
          result[operator][path] = value?.$each ? { ...value, $each: value.$each.map((entry) => lock(field, entry)) } : lock(field, value);
        } else if (operator !== '$unset' || path !== field || lookup.has(field)) refuse(path, `use ${operator} on`);
      }
    }
    return result;
  }

  function translateFilter(filter = {}) {
    const result = {};
    for (const [path, value] of Object.entries(filter)) {
      if (['$and', '$or', '$nor'].includes(path)) { result[path] = value.map(translateFilter); continue; }
      if (path === '$expr' || path === '$where') refuse('A record', 'calculate');
      if (!hidden.has(rootOf(path))) { result[path] = value; continue; }
      const key = lookup.get(path);
      if (key && typeof value === 'string') result[key] = makeToken(key, value);
      else if (key && Array.isArray(value?.$in) && Object.keys(value).length === 1) result[key] = { $in: makeToken(key, value.$in) };
      else refuse(path, 'search');
    }
    return result;
  }

  function checkSort(options) {
    const sort = options?.sort instanceof Map ? [...options.sort.keys()] : Object.keys(options?.sort || {});
    for (const path of sort) if (hidden.has(rootOf(path))) refuse(path, 'sort');
    return options;
  }

  function checkPipeline(part) {
    if (typeof part === 'string') { if (part[0] === '$' && hidden.has(rootOf(part.replace(/^\$+/, '')))) refuse(part.slice(1), 'calculate'); return; }
    if (!part || typeof part !== 'object' || part._bsontype || part instanceof Date) return;
    for (const [key, value] of Object.entries(part)) {
      if (!Array.isArray(part) && hidden.has(rootOf(key))) refuse(key, 'search');
      checkPipeline(value);
    }
  }

  const { collection } = model;
  const wrap = (method, change) => {
    const original = collection[method].bind(collection);
    collection[method] = change(original);
  };
  const readsOne = (result) => (result && 'value' in result && 'ok' in result ? { ...result, value: unlockDocument(result.value) } : unlockDocument(result));

  wrap('insertOne', (run) => (doc, options) => run(lockValues(doc), options));
  wrap('insertMany', (run) => (docs, options) => run(docs.map(lockValues), options));
  wrap('find', (run) => (filter, options) => {
    const cursor = run(translateFilter(filter), checkSort(options));
    // While the connection is being restored, Mongoose waits and then calls this same method again
    return typeof cursor.then === 'function' ? cursor : cursor.map(unlockDocument);
  });
  wrap('findOne', (run) => async (filter, options) => unlockDocument(await run(translateFilter(filter), checkSort(options))));
  wrap('findOneAndUpdate', (run) => async (filter, update, options) => readsOne(await run(translateFilter(filter), lockUpdate(update), checkSort(options))));
  wrap('findOneAndDelete', (run) => async (filter, options) => readsOne(await run(translateFilter(filter), checkSort(options))));
  wrap('findOneAndReplace', (run) => async (filter, doc, options) => readsOne(await run(translateFilter(filter), lockValues(doc), checkSort(options))));
  wrap('replaceOne', (run) => (filter, doc, options) => run(translateFilter(filter), lockValues(doc), options));
  for (const method of ['updateOne', 'updateMany']) wrap(method, (run) => (filter, update, options) => run(translateFilter(filter), lockUpdate(update), options));
  for (const method of ['deleteOne', 'deleteMany', 'countDocuments']) wrap(method, (run) => (filter, options) => run(translateFilter(filter), options));
  wrap('distinct', (run) => (field, filter, options) => (hidden.has(rootOf(field)) ? refuse(field, 'list') : run(field, translateFilter(filter), options)));
  wrap('aggregate', (run) => (pipeline, options) => { checkPipeline(pipeline); return run(pipeline, options); });
  wrap('bulkWrite', (run) => (operations, options) => run(operations.map((operation) => {
    const [[kind, body]] = Object.entries(operation);
    if (kind === 'insertOne') return { insertOne: { document: lockValues(body.document) } };
    const filter = translateFilter(body.filter);
    if (kind === 'replaceOne') return { replaceOne: { ...body, filter, replacement: lockValues(body.replacement) } };
    return { [kind]: { ...body, filter, ...(body.update && { update: lockUpdate(body.update) }) } };
  }), options));

  model.protection = { hidden, lockValues, isReadable: (doc) => [...hidden].some((f) => !isEmpty(doc[f]) && !(Array.isArray(doc[f]) ? doc[f].every(isSealed) : isSealed(doc[f]))) };
  return model;
}

module.exports = { protect };
