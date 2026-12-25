/**
 * Income and spending totals, always by transaction date.
 * Transfers, card bill payments and adjustments never appear here.
 */
const Transaction = require('../models/Transaction');
const { KINDS } = require('../config/transactionKinds');

const SPENDING_KINDS = ['expense', 'loan_payment'];

const inPeriod = (userId, period) => ({
  userId,
  deletedAt: null,
  ...(period && { transactionDate: { $gte: period.from, $lt: period.before } })
});

// Refunds and reversed expenses count as negative spending
const SPENDING_MATCH = { $or: [{ kind: { $in: [...SPENDING_KINDS, 'refund'] } }, { kind: 'reversal', direction: 'in' }] };
const SPENDING_AMOUNT = { $cond: [{ $in: ['$kind', SPENDING_KINDS] }, '$amountPaise', { $multiply: ['$amountPaise', -1] }] };

async function getTotals(userId, period) {
  const groups = await Transaction.aggregate([
    { $match: inPeriod(userId, period) },
    { $group: { _id: { kind: '$kind', direction: '$direction' }, total: { $sum: '$amountPaise' } } }
  ]);
  const totals = { incomePaise: 0, spendingPaise: 0, investmentPaise: 0 };
  for (const { _id: { kind, direction }, total } of groups) {
    const { report } = KINDS[kind];
    if (kind === 'reversal') totals[direction === 'in' ? 'spendingPaise' : 'incomePaise'] -= total;
    else if (kind === 'refund') totals.spendingPaise -= total;
    else if (report) totals[`${report}Paise`] += total;
  }
  return totals;
}

function getSpendingByCategory(userId, period) {
  return Transaction.aggregate([
    { $match: { ...inPeriod(userId, period), ...SPENDING_MATCH } },
    { $group: { _id: '$category', total: { $sum: SPENDING_AMOUNT } } }
  ]);
}

function getCategoryBreakdown(userId, category, period) {
  return Transaction.aggregate([
    { $match: { ...inPeriod(userId, period), ...SPENDING_MATCH, category } },
    { $group: { _id: { accountId: '$accountId', subcategory: '$subcategory' }, total: { $sum: SPENDING_AMOUNT } } },
    { $sort: { total: -1 } }
  ]);
}

module.exports = { getTotals, getSpendingByCategory, getCategoryBreakdown };
