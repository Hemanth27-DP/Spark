/**
 * An import from upload to saved transactions:
 * read the file -> show what was found -> the user corrects and approves -> save.
 */
const crypto = require('node:crypto');
const mongoose = require('mongoose');
const Import = require('../models/Import');
const ImportRow = require('../models/ImportRow');
const Transaction = require('../models/Transaction');
const Account = require('../models/Account');
const { extract } = require('../importing');
const { KINDS } = require('../config/transactionKinds');
const { findMatches, findRepeats } = require('./duplicateService');
const { questionsFor, statusFor } = require('./importQuestions');
const accountService = require('./accountService');
const transactionService = require('./transactionService');
const memoryService = require('./memoryService');
const { checkCategory, getTree } = require('./categoryService');
const { categoryTypeOf } = require('../config/categories');
const { readTransactions } = require('./ledger');
const { token } = require('../security/vault');
const { AppError } = require('../utils/errors');

const MAX_TRANSACTIONS = 5000;
const OPEN = ['needs_review', 'ready'];
// Recognises a file or a line that was seen before. Made with the secret key, so it reveals nothing about the content.
const hash = (value, place = 'Import.line') => token(place, crypto.createHash('sha256').update(value).digest('hex'));

async function findImport(userId, id) {
  const found = mongoose.isValidObjectId(id) && await Import.findOne({ _id: id, userId }).lean();
  if (!found) throw new AppError(404, 'Import not found');
  return found;
}

/** Identical for the same line of the same statement, whenever and however often it is uploaded. */
function fingerprints(transactions) {
  const seen = new Map();
  return transactions.map((t) => {
    const key = [t.transactionDate || t.dateText, t.direction, t.amountPaise, t.balancePaise, t.reference, t.narration.toUpperCase().replace(/[^A-Z0-9@]/g, '')].join('|');
    const count = (seen.get(key) || 0) + 1;
    seen.set(key, count);
    return hash(`${key}|${count}`);
  });
}

function toRow(t, base) {
  return {
    ...base,
    extracted: t,
    fields: {
      kind: t.direction === 'in' ? 'income' : 'expense',
      side: t.direction,
      amountPaise: t.amountPaise,
      transactionDate: t.transactionDate,
      transactionTime: t.transactionTime || undefined,
      counterparty: t.counterparty, upiId: t.upiId, reference: t.reference,
      paymentMethod: t.paymentMethod || undefined,
      category: '', subcategory: '', notes: ''
    },
    confirmed: []
  };
}

function findClosing({ transactions, newestFirst }) {
  const last = newestFirst ? transactions[0] : transactions.at(-1);
  return newestFirst != null && last.balancePaise != null && last.transactionDate
    ? { date: last.transactionDate, balancePaise: last.balancePaise } : null;
}

/** Looks for duplicates again and works out which rows still have questions. Changes nothing in the database. */
async function assess(userId, account, rows) {
  const accounts = await Account.find({ userId }).select('name').lean();
  const matches = await findMatches(userId, account, accounts, rows);
  const repeats = findRepeats(rows);
  await memoryService.check(userId, rows);
  for (const row of rows) {
    row.match = matches.get(String(row._id)) || repeats.get(String(row._id)) || null;
    row.status = statusFor(row);
  }
  return rows;
}

async function create(userId, { accountId, file, text, password }) {
  await accountService.requireOwnAccounts(userId, [accountId]);
  const account = await Account.findOne({ _id: accountId, userId });
  const found = await extract(file ? { bytes: file.buffer, password } : { text });
  if (!found.transactions.length) {
    throw new AppError(422, 'No transactions were found. Check that the file lists payments with a date and an amount.');
  }
  if (found.transactions.length > MAX_TRANSACTIONS) {
    throw new AppError(413, `This file has more than ${MAX_TRANSACTIONS} transactions. Split it into shorter periods.`);
  }

  const importId = new mongoose.Types.ObjectId();
  const prints = fingerprints(found.transactions);
  const rows = found.transactions.map((t, i) => toRow(t, {
    _id: new mongoose.Types.ObjectId(), userId, importId, rowNumber: i + 1, fingerprint: prints[i]
  }));
  await memoryService.recall(userId, rows);
  await assess(userId, account, rows);

  // The rows go in first, so an import that is visible is always complete
  await ImportRow.insertMany(rows);
  return Import.create({
    _id: importId, userId, accountId,
    fileName: file?.originalname || 'Pasted text',
    fileHash: hash(file ? file.buffer : text, 'Import.file'),
    source: found.source,
    detected: rows.length,
    notUnderstood: found.notUnderstood,
    dateQuestion: found.dateQuestion,
    closing: findClosing(found)
  });
}

const emptyCounts = () => ({ needs_review: 0, ready: 0, skipped: 0, saving: 0, saved: 0 });

async function countRows(userId, importIds) {
  const groups = await ImportRow.aggregate([
    { $match: { userId, importId: { $in: importIds } } },
    { $group: { _id: { importId: '$importId', status: '$status' }, count: { $sum: 1 } } }
  ]);
  const counts = new Map(importIds.map((id) => [String(id), emptyCounts()]));
  for (const { _id, count } of groups) counts.get(String(_id.importId))[_id.status] = count;
  return counts;
}

async function list(userId) {
  const imports = await Import.find({ userId }).sort({ createdAt: -1 }).limit(100).lean();
  const counts = await countRows(userId, imports.map((i) => i._id));
  return imports.map((i) => ({ ...i, counts: counts.get(String(i._id)) }));
}

const savedIds = (rows) => rows.filter((row) => row.status === 'saved').map((row) => row.transactionId);

async function get(userId, id) {
  const session = await findImport(userId, id);
  const [rows, account, earlier] = await Promise.all([
    ImportRow.find({ userId, importId: session._id }).sort({ rowNumber: 1 }).lean(),
    Account.findOne({ _id: session.accountId, userId }).lean(),
    Import.findOne({ userId, fileHash: session.fileHash, createdAt: { $lt: session.createdAt }, discardedAt: null }).sort({ createdAt: -1 }).lean()
  ]);
  const counts = emptyCounts();
  for (const row of rows) counts[row.status]++;
  return { session, account, rows, counts, earlier, balance: await describeBalance(userId, session, account, counts, savedIds(rows)) };
}

/**
 * Applies the same change to one or more rows. Answering a question by entering a
 * value also confirms it.
 */
async function changeRows(userId, id, { rowIds, change = {}, confirm = [], skip, remember, personId }) {
  const session = await findImport(userId, id);
  const account = await Account.findOne({ _id: session.accountId, userId });
  if (change.otherAccountId) {
    await accountService.requireOwnAccounts(userId, [change.otherAccountId]);
    if (String(change.otherAccountId) === String(account._id)) throw new AppError(400, 'Choose a different account from the one on this statement');
  }
  if (change.linkedTransactionId) await transactionService.get(userId, change.linkedTransactionId);

  const rows = await ImportRow.find({ _id: { $in: rowIds }, userId, importId: session._id, status: { $in: [...OPEN, 'skipped'] } }).lean();
  if (rows.length !== new Set(rowIds.map(String)).size) throw new AppError(409, 'Some of these transactions were already saved. Reload the page.');

  const tree = await getTree(userId);
  const person = personId ? (await memoryService.loadPeople(userId)).byId.get(personId) : null;
  if (personId && !person) throw new AppError(404, 'Person not found');
  const answered = [
    ...confirm,
    ...(change.kind ? ['kind'] : []),
    // Someone who filled in both the amount and the date has compared them with the picture
    ...(change.amountPaise && change.transactionDate ? ['picture'] : [])
  ];
  for (const row of rows) {
    const typeBefore = categoryTypeOf({ kind: row.fields.kind, direction: row.fields.side });
    // A different name means a different person
    if (change.counterparty !== undefined && change.counterparty !== row.fields.counterparty) row.fields.personId = undefined;
    Object.assign(row.fields, change);
    if (person) memoryService.applyPerson(row, person);
    if (remember !== undefined) row.remember = remember;
    // The kind and the side must agree: a refund always comes in, spending always goes out
    const expected = KINDS[row.fields.kind].direction;
    if (row.fields.side && expected !== 'move' && expected && expected !== row.fields.side) {
      if (change.kind) row.fields.side = expected;
      else row.fields.kind = row.fields.side === 'in' ? 'income' : 'expense';
    }
    if (KINDS[row.fields.kind].direction !== 'move') row.fields.otherAccountId = undefined;
    const typeNow = categoryTypeOf({ kind: row.fields.kind, direction: row.fields.side });
    if (typeNow !== typeBefore && !change.category) row.fields.category = row.fields.subcategory = '';
    const { category, subcategory } = await checkCategory(userId, { kind: row.fields.kind, direction: row.fields.side, category: row.fields.category, subcategory: row.fields.subcategory }, { tree });
    Object.assign(row.fields, { category, subcategory });
    row.confirmed = [...new Set([...row.confirmed, ...answered])];
  }
  await assess(userId, account, rows);
  if (skip) for (const row of rows) row.status = 'skipped';
  await storeRows(rows);
  return rows.length;
}

/** Writes each row only if it was not changed or saved in the meantime. */
async function storeRows(rows) {
  if (!rows.length) return;
  const result = await ImportRow.bulkWrite(rows.map((row) => ({
    updateOne: {
      filter: { _id: row._id, userId: row.userId, revision: row.revision, status: { $nin: ['saving', 'saved'] } },
      update: { $set: { fields: row.fields, confirmed: row.confirmed, match: row.match, status: row.status, remember: row.remember, personMatch: row.personMatch }, $inc: { revision: 1 } }
    }
  })));
  if (result.matchedCount !== rows.length) throw new AppError(409, 'This import was just changed elsewhere. Reload the page.');
}

/** One answer for the whole file: is 05/11 the 5th of November or the 11th of May? */
async function answerDateOrder(userId, id, order) {
  const session = await findImport(userId, id);
  const account = await Account.findOne({ _id: session.accountId, userId });
  const all = await ImportRow.find({ userId, importId: session._id, status: { $in: OPEN } }).lean();
  const rows = all.filter((r) => r.extracted.dateOptions);
  const pick = (options) => options[order === 'dmy' ? 0 : 1];
  for (const row of rows) {
    const { dateOptions } = row.extracted;
    // Leaves a date alone if the user already typed a different one
    if (!row.fields.transactionDate || dateOptions.includes(row.fields.transactionDate)) row.fields.transactionDate = pick(dateOptions);
  }
  await assess(userId, account, rows);
  await storeRows(rows);
  const last = await lastStatementRow(session);
  await Import.updateOne({ _id: session._id, userId }, { $set: { dateQuestion: null, ...(last && { closing: last }) } });
}

async function lastStatementRow(session) {
  const rows = await ImportRow.find({ userId: session.userId, importId: session._id }).sort({ rowNumber: 1 }).select('extracted fields').lean();
  const usable = rows.filter((r) => r.extracted.balancePaise != null && r.fields.transactionDate);
  if (!usable.length || !usable.some((r) => r.extracted.balanceCheck === 'matches')) return null;
  const last = usable[0].fields.transactionDate > usable.at(-1).fields.transactionDate ? usable[0] : usable.at(-1);
  return { date: last.fields.transactionDate, balancePaise: last.extracted.balancePaise };
}

function toTransaction(row, session) {
  const { side, otherAccountId, transactionTime, paymentMethod, linkedTransactionId, personId, ...fields } = row.fields;
  const move = KINDS[fields.kind].direction === 'move';
  const incomingMove = move && side === 'in';
  return {
    ...fields,
    // Reusing the row's id means a repeated save can never create a second transaction
    _id: row._id,
    userId: row.userId,
    direction: move ? 'move' : side,
    accountId: incomingMove ? otherAccountId : session.accountId,
    toAccountId: move ? (incomingMove ? session.accountId : otherAccountId) : null,
    ...(transactionTime && { transactionTime }),
    ...(paymentMethod && { paymentMethod }),
    ...(linkedTransactionId && { linkedTransactionId }),
    ...(personId && { personId }),
    source: 'import',
    importId: session._id,
    importedAt: session.createdAt,
    originalNarration: row.extracted.narration,
    balanceAfterPaise: row.extracted.balancePaise ?? undefined,
    fingerprint: row.fingerprint
  };
}

async function saveRow(row, session) {
  const claimed = await ImportRow.findOneAndUpdate(
    { _id: row._id, revision: row.revision, status: { $in: ['ready', 'saving'] } },
    { $set: { status: 'saving' } }
  );
  if (!claimed) return false;

  const fields = toTransaction(row, session);
  try {
    await Transaction.create(fields);
  } catch (err) {
    if (err.code !== 11000) throw err;
    if (!(await Transaction.exists({ _id: row._id }))) {
      const same = await Transaction.findOne({ userId: row.userId, accountId: fields.accountId, fingerprint: row.fingerprint }).lean();
      const approved = same && row.confirmed.includes(`duplicate:${same._id}`);
      if (same && !same.deletedAt && !approved) {
        const match = { type: 'duplicate', transactionId: String(same._id), date: same.transactionDate, why: 'the same line was imported before' };
        await ImportRow.updateOne({ _id: row._id }, { $set: { status: 'needs_review', match }, $inc: { revision: 1 } });
        return false;
      }
      // Deleted earlier, or the user chose to keep both
      await Transaction.create({ ...fields, fingerprint: undefined });
    }
  }
  await ImportRow.updateOne({ _id: row._id }, { $set: { status: 'saved', transactionId: row._id }, $inc: { revision: 1 } });
  return true;
}

/** Saves approved rows. Rows with open questions are never saved, whatever the request says. */
async function save(userId, id, rowIds) {
  const session = await findImport(userId, id);
  const account = await Account.findOne({ _id: session.accountId, userId });
  const interrupted = await ImportRow.find({ userId, importId: session._id, status: 'saving' }).lean();
  const wanted = await ImportRow.find({ userId, importId: session._id, status: 'ready', ...(rowIds && { _id: { $in: rowIds } }) }).lean();

  // Something may have been saved since the user last looked, so check once more
  const snapshot = (row) => JSON.stringify([row.match, row.personMatch, row.fields.personId]);
  const before = wanted.map(snapshot);
  await assess(userId, account, wanted);
  const people = new Set();
  for (const row of wanted) {
    if (row.status !== 'ready' || !row.remember) continue;
    // Two different UPI IDs given the same new name in one import: the second one is asked about
    if (people.has(memoryService.clean(row.fields.counterparty))) await assess(userId, account, [row]);
    if (row.status !== 'ready') continue;
    row.fields.personId = await memoryService.learn(userId, row);
    people.add(memoryService.clean(row.fields.counterparty));
  }
  await storeRows(wanted.filter((row, i) => snapshot(row) !== before[i]));

  let saved = 0;
  const queue = [...interrupted, ...wanted.filter((row) => row.status === 'ready')];
  const fresh = new Map((await ImportRow.find({ _id: { $in: queue.map((r) => r._id) }, userId }).lean()).map((r) => [String(r._id), r]));
  for (let i = 0; i < queue.length; i += 20) {
    const results = await Promise.all(queue.slice(i, i + 20).map((row) => saveRow(fresh.get(String(row._id)), session)));
    saved += results.filter(Boolean).length;
  }
  return { saved, held: interrupted.length + wanted.length - saved };
}

/** "Yes, this is the same money": turns the saved half into one transfer instead of adding a second record. */
async function joinTransfer(userId, id, rowId) {
  const session = await findImport(userId, id);
  const row = mongoose.isValidObjectId(rowId) && await ImportRow.findOne({ _id: rowId, userId, importId: session._id, status: { $in: OPEN } }).lean();
  if (!row || row.match?.type !== 'otherHalf') throw new AppError(409, 'This transaction has changed. Reload the page.');
  const other = await transactionService.get(userId, row.match.transactionId);
  const [accountId, toAccountId] = row.fields.side === 'in' ? [other.accountId, session.accountId] : [session.accountId, other.accountId];
  await transactionService.update(other, { kind: 'transfer', direction: 'move', accountId, toAccountId, category: '', subcategory: '' });
  await ImportRow.updateOne({ _id: row._id }, { $set: { status: 'saved', transactionId: other._id, match: null }, $inc: { revision: 1 } });
}

/** Throws away what was not saved. Saved transactions stay. */
async function discard(userId, id) {
  const session = await findImport(userId, id);
  await ImportRow.deleteMany({ userId, importId: session._id, status: { $in: [...OPEN, 'skipped'] } });
  await Import.updateOne({ _id: session._id, userId }, { $set: { discardedAt: new Date(), notUnderstood: [], dateQuestion: null } });
}

/** What importing old transactions did to the balance, so the user can say which figure is right. */
async function describeBalance(userId, session, account, counts, transactionIds) {
  if (!counts.saved) return null;
  const [balances, imported] = await Promise.all([
    accountService.getBalances(userId), accountService.getChangeFrom(userId, account._id, transactionIds)
  ]);
  const nowPaise = balances.get(String(account._id));
  const notYetCounted = imported - (account.alreadyCounted?.[String(session._id)] || 0);
  const finished = counts.needs_review + counts.ready + counts.saving === 0;
  let statement = null;
  if (finished && session.closing) {
    const shownPaise = await accountService.getBalanceOn(userId, account, session.closing.date);
    if (shownPaise !== session.closing.balancePaise) statement = { ...session.closing, shownPaise };
  }
  return { nowPaise, beforePaise: nowPaise - notYetCounted, statement, finished };
}

async function chooseBalance(userId, id, choice) {
  const { session, account, balance, rows } = await get(userId, id);
  if (!balance) throw new AppError(400, 'Save some transactions first');
  if (choice === 'before') return accountService.keepBalance(userId, account._id, session._id, savedIds(rows));
  if (!balance.statement) throw new AppError(400, 'Finish reviewing this statement first');
  return accountService.matchStatement(userId, account._id, balance.statement);
}

/** Earlier payments that a refund or reversal may belong to. */
async function findOriginals(userId, id, rowId) {
  const session = await findImport(userId, id);
  const row = mongoose.isValidObjectId(rowId) && await ImportRow.findOne({ _id: rowId, userId, importId: session._id }).lean();
  if (!row) throw new AppError(404, 'Transaction not found');
  const { amountPaise, transactionDate, side } = row.fields;
  if (!amountPaise || !transactionDate) return [];
  const kind = side === 'in' ? 'expense' : 'income';
  const found = await readTransactions(userId, { where: (tx) => tx.kind === kind && tx.amountPaise >= amountPaise && tx.transactionDate <= transactionDate });
  return found.sort((a, b) => (b.amountPaise === amountPaise) - (a.amountPaise === amountPaise)).slice(0, 20);
}

module.exports = { create, list, get, changeRows, answerDateOrder, save, joinTransfer, discard, chooseBalance, findOriginals, questionsFor };
