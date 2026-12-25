/**
 * Financial memory: who is who, and what they are usually for.
 *
 * recall  fills an import with what the user confirmed before, as suggestions
 * check   spots names that may mean someone already known, so the user is asked
 * learn   stores an answer, only when the user asked for it to be remembered
 */
const Person = require('../models/Person');
const Rule = require('../models/Rule');
const { categoryTypeOf } = require('../config/categories');

const clean = (value) => String(value || '').toLowerCase().replace(/\s+/g, ' ').trim();
const upiKey = (upiId) => (upiId ? `upi:${clean(upiId)}` : null);
const nameKey = (name) => (name ? `name:${clean(name)}` : null);

const typeOfRow = (row) => categoryTypeOf({ kind: row.fields.kind, direction: row.fields.side });

async function loadPeople(userId) {
  const people = await Person.find({ userId }).lean();
  const byKey = new Map(people.flatMap((p) => p.keys.map((key) => [key, p])));
  return { people, byKey, byId: new Map(people.map((p) => [String(p._id), p])) };
}

/** Puts a known person on a row, with the usual category unless the row already has one. */
function applyPerson(row, person) {
  row.fields.personId = person._id;
  row.fields.counterparty = person.name;
  const type = typeOfRow(row);
  if (type && !row.fields.category && person[`${type}Category`]) {
    row.fields.category = person[`${type}Category`];
    row.fields.subcategory = person[`${type}Subcategory`];
  }
}

async function recall(userId, rows) {
  const [{ byKey }, rules] = await Promise.all([loadPeople(userId), Rule.find({ userId }).lean()]);
  for (const row of rows) {
    const known = byKey.get(upiKey(row.fields.upiId)) || (!row.fields.upiId && byKey.get(nameKey(row.fields.counterparty)));
    if (known) {
      applyPerson(row, known);
      row.remembered = 'person';
      continue;
    }
    // The longest matching text is the most specific rule
    const narration = clean(row.extracted.narration);
    const [rule] = rules.filter((r) => r.side === row.fields.side && narration.includes(r.contains)).sort((a, b) => b.contains.length - a.contains.length);
    if (!rule) continue;
    if (rule.counterparty) row.fields.counterparty = rule.counterparty;
    if (rule.category && typeOfRow(row)) Object.assign(row.fields, { category: rule.category, subcategory: rule.subcategory });
    row.remembered = 'rule';
  }
}

/**
 * A new UPI ID with a name that is already known could be the same person or someone else
 * with the same name. That is for the user to say.
 */
async function check(userId, rows) {
  const { people, byKey } = await loadPeople(userId);
  for (const row of rows) {
    const { fields, extracted } = row;
    row.personMatch = null;
    if (fields.personId || !fields.counterparty) continue;
    const mine = byKey.get(upiKey(fields.upiId));
    if (mine && clean(mine.name) === clean(fields.counterparty)) { fields.personId = mine._id; continue; }

    const candidates = people.filter((p) => clean(p.name) === clean(fields.counterparty) ||
      [fields.counterparty, extracted.counterparty].some((n) => n && (p.keys.includes(nameKey(n)) || p.sharedNames.includes(nameKey(n)))));
    const open = candidates.find((p) => !row.confirmed.includes(`samePerson:${p._id}`));
    if (!open) continue;
    row.personMatch = {
      personId: String(open._id), name: open.name,
      known: open.keys.filter((k) => k.startsWith('upi:')).map((k) => k.slice(4)).slice(0, 3)
    };
  }
}

/**
 * Stores what the user confirmed about one row and returns the person.
 * Returns undefined when there is nothing to remember.
 */
async function learn(userId, row) {
  const { fields, extracted } = row;
  if (!row.remember || !fields.counterparty) return fields.personId;
  const type = typeOfRow(row);
  const usual = type && fields.category ? { [`${type}Category`]: fields.category, [`${type}Subcategory`]: fields.subcategory } : {};
  const { people, byKey, byId } = await loadPeople(userId);
  const joined = (a, b) => [...new Set([...a, ...b])];
  const ownerOf = (key) => { const owner = byKey.get(key); return owner && String(owner._id) !== String(fields.personId) ? owner : null; };
  const upi = upiKey(fields.upiId);
  // The user renamed a known UPI ID and asked to remember it, so it now belongs to the new name
  if (upi && ownerOf(upi)) await Person.updateOne({ _id: ownerOf(upi)._id, userId }, { $set: { keys: ownerOf(upi).keys.filter((key) => key !== upi) } });
  // Once two people have the same name, the name alone identifies neither, and the user is asked
  const name = nameKey(extracted.counterparty);
  const other = name && ownerOf(name);
  if (other) {
    await Person.updateOne({ _id: other._id, userId }, { $set: { keys: other.keys.filter((key) => key !== name && key !== upi), sharedNames: [...other.sharedNames, name] } });
  }
  const shared = name && (other || people.some((p) => p.sharedNames.includes(name))) ? [name] : [];
  const keys = [upi, name && !shared.length ? name : null].filter(Boolean);

  try {
    const mine = fields.personId && byId.get(String(fields.personId));
    if (mine) {
      await Person.updateOne({ _id: fields.personId, userId }, { $set: { ...usual, keys: joined(mine.keys, keys), sharedNames: joined(mine.sharedNames, shared) } });
      return fields.personId;
    }
    return (await Person.create({ userId, name: fields.counterparty, keys, sharedNames: shared, ...usual }))._id;
  } catch (err) {
    if (err.code !== 11000) throw err;
    // Saved at the same moment by another request
    return (await Person.findOne({ userId, keys: { $in: keys } }).lean())?._id;
  }
}

module.exports = { loadPeople, recall, check, learn, applyPerson, clean, upiKey, nameKey };
