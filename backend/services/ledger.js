/**
 * Reads saved transactions. The database holds them encrypted, so it can only hand over all of a
 * user's records, and choosing, sorting and adding up happen here.
 */
const Transaction = require('../models/Transaction');

/**
 * Newest first. where is checked on every record; fields limits what is unlocked, which saves time.
 * ids picks single records.
 */
async function readTransactions(userId, { fields, ids, where } = {}) {
  const found = await Transaction.find({ userId, deletedAt: null, ...(ids && { _id: { $in: ids } }) })
    .select(fields ? `${fields} transactionDate` : '-history').lean();
  const chosen = where ? found.filter(where) : found;
  return chosen.sort((a, b) => (a.transactionDate === b.transactionDate ? String(b._id).localeCompare(String(a._id)) : a.transactionDate < b.transactionDate ? 1 : -1));
}

const during = (period) => (tx) => !period || ((!period.from || tx.transactionDate >= period.from) && (!period.before || tx.transactionDate < period.before));

module.exports = { readTransactions, during };
