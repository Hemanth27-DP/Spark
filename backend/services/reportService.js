/**
 * Income and spending totals, always by transaction date.
 * Transfers, card bill payments and adjustments never appear here.
 */
const { readTransactions, during } = require('./ledger');
const { KINDS } = require('../config/transactionKinds');

/** What a transaction adds to spending. Refunds and reversed expenses lower it; most kinds add nothing. */
function spendingOf({ kind, direction, amountPaise }) {
  if (KINDS[kind].report === 'spending' && kind !== 'refund') return amountPaise;
  return kind === 'refund' || (kind === 'reversal' && direction === 'in') ? -amountPaise : null;
}

async function getTotals(userId, period) {
  const totals = { incomePaise: 0, spendingPaise: 0, investmentPaise: 0 };
  for (const tx of await readTransactions(userId, { fields: 'kind direction amountPaise', where: during(period) })) {
    const { report } = KINDS[tx.kind];
    const spending = spendingOf(tx);
    if (spending !== null) totals.spendingPaise += spending;
    else if (tx.kind === 'reversal') totals.incomePaise -= tx.amountPaise;
    else if (report) totals[`${report}Paise`] += tx.amountPaise;
  }
  return totals;
}

/** Adds up spending per group: [{ _id, total }], largest first. */
async function groupSpending(userId, period, idOf, wanted = () => true) {
  const groups = new Map();
  const fields = 'kind direction amountPaise accountId category subcategory';
  for (const tx of await readTransactions(userId, { fields, where: (t) => during(period)(t) && wanted(t) })) {
    const spending = spendingOf(tx);
    if (spending === null) continue;
    const _id = idOf(tx);
    const key = JSON.stringify(_id);
    groups.set(key, { _id, total: (groups.get(key)?.total || 0) + spending });
  }
  return [...groups.values()].sort((a, b) => b.total - a.total);
}

const getSpendingByCategory = (userId, period) => groupSpending(userId, period, (tx) => tx.category);

const getCategoryBreakdown = (userId, category, period) =>
  groupSpending(userId, period, ({ accountId, subcategory }) => ({ accountId, subcategory }), (tx) => tx.category === category);

module.exports = { getTotals, getSpendingByCategory, getCategoryBreakdown };
