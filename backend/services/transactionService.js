/**
 * Recording, changing and removing transactions.
 *
 * Every write here touches exactly one document. MongoDB saves one document
 * completely or not at all, so there is no half-finished state to repair.
 */
const mongoose = require('mongoose');
const Transaction = require('../models/Transaction');
const { AppError } = require('../utils/errors');
const { requireOwnAccounts } = require('./accountService');

const EDITABLE = ['kind', 'direction', 'amountPaise', 'accountId', 'toAccountId', 'transactionDate', 'transactionTime',
  'category', 'subcategory', 'counterparty', 'personId', 'paymentMethod', 'notes', 'linkedTransactionId'];

const snapshot = (tx) => Object.fromEntries(EDITABLE.map((key) => [key, tx[key] ?? null]));

async function requireValidLinks(userId, fields) {
  await requireOwnAccounts(userId, [fields.accountId, fields.toAccountId]);
  if (fields.linkedTransactionId &&
      !(await Transaction.exists({ _id: fields.linkedTransactionId, userId, deletedAt: null }))) {
    throw new AppError(404, 'Linked transaction not found');
  }
}

async function record(userId, fields) {
  await requireValidLinks(userId, fields);
  return Transaction.create({ ...fields, userId });
}

async function get(userId, id) {
  const tx = mongoose.isValidObjectId(id) && await Transaction.findOne({ _id: id, userId, deletedAt: null });
  if (!tx) throw new AppError(404, 'Transaction not found');
  return tx;
}

function list(userId, period) {
  const filter = { userId, deletedAt: null };
  if (period) filter.transactionDate = { $gte: period.from, $lt: period.before };
  return Transaction.find(filter).sort({ transactionDate: -1, _id: -1 });
}

/**
 * Saves only if nobody else changed the record since it was read (same revision),
 * and stores the previous values in the same write.
 */
async function saveChange(tx, action, set) {
  const updated = await Transaction.findOneAndUpdate(
    { _id: tx._id, userId: tx.userId, revision: tx.revision, deletedAt: null },
    { $set: set, $inc: { revision: 1 }, $push: { history: { at: new Date(), action, before: snapshot(tx) } } },
    { returnDocument: 'after' }
  );
  if (!updated) throw new AppError(409, 'This transaction was just changed elsewhere. Reload and try again.');
  return updated;
}

async function update(tx, fields) {
  await requireValidLinks(tx.userId, fields);
  // A different name may be a different person
  if (fields.counterparty !== undefined && fields.counterparty !== tx.counterparty) fields = { ...fields, personId: null };
  const candidate = new Transaction({ ...tx.toObject(), ...fields });
  await candidate.validate();
  return saveChange(tx, 'updated', snapshot(candidate));
}

const remove = (tx) => saveChange(tx, 'deleted', { deletedAt: new Date() });

module.exports = { record, get, list, update, remove };
