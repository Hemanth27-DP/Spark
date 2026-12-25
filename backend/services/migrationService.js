/**
 * Moves data from the old format (decimal rupees, editable balances) to the ledger.
 *
 * - The old records and old balances are only read, never changed.
 * - Each balance stays exactly what the user sees today: the opening balance is
 *   set to (old stored balance) - (net of the old transactions).
 * - A user is marked as migrated last, and only if the new balances match.
 *   If anything stops half-way, running it again starts that user afresh.
 */
const User = require('../models/User');
const Account = require('../models/Account');
const Transaction = require('../models/Transaction');
const LegacyTransaction = require('../models/LegacyTransaction');
const { getDefaultAccounts, getBalances } = require('./accountService');
const { legacyRupeesToPaise } = require('../utils/money');
const { dateTimeIn } = require('../utils/dates');

const NOT_MIGRATED = { ledgerVersion: { $exists: false } };

const countUnmigratedUsers = () => User.countDocuments(NOT_MIGRATED);

// The old pages saved a chosen day as midnight UTC, so that text is the day the user picked.
// Any other time came from the clock, so it is read as India time.
function convertDate(value) {
  const moment = new Date(value);
  const iso = moment.toISOString();
  if (iso.endsWith('T00:00:00.000Z')) return { transactionDate: iso.slice(0, 10) };
  const { date, time } = dateTimeIn(moment);
  return { transactionDate: date, transactionTime: time };
}

function convert(old, accountId) {
  return new Transaction({
    _id: old._id, // same id, so each new record can be traced to its original
    userId: old.userId,
    kind: old.type,
    amountPaise: legacyRupeesToPaise(old.amount),
    accountId,
    ...convertDate(old.date),
    category: old.category || '',
    subcategory: old.subcategory || '',
    counterparty: old.senderName || '',
    notes: old.notes || '',
    source: 'migration',
    createdAt: old.createdAt
  });
}

async function planUser(user) {
  const oldRecords = await LegacyTransaction.find({ userId: user._id }).lean();
  const net = { cash: 0, bank: 0 };
  const problems = [];
  const records = [];
  for (const old of oldRecords) {
    const key = old.paymentType;
    try {
      if (!(key in net)) throw new Error('unknown payment type');
      const tx = convert(old, user._id); // placeholder account, replaced on apply
      await tx.validate();
      net[key] += tx.direction === 'in' ? tx.amountPaise : -tx.amountPaise;
      records.push({ key, tx });
    } catch (err) {
      problems.push({ id: String(old._id), reason: err.errors ? `invalid ${Object.keys(err.errors).join(', ')}` : err.message });
    }
  }
  const stored = { cash: legacyRupeesToPaise(user.cashAmount), bank: legacyRupeesToPaise(user.bankAmount) };
  return {
    userId: user._id,
    oldCount: oldRecords.length,
    records,
    problems,
    stored,
    opening: { cash: stored.cash - net.cash, bank: stored.bank - net.bank }
  };
}

async function applyPlan(plan) {
  const { userId } = plan;
  // Clear what an interrupted earlier run left. Nobody can have added records yet:
  // the server refuses to start while any user is waiting for migration.
  await Transaction.deleteMany({ userId, source: 'migration' });
  const accounts = await getDefaultAccounts(userId);
  for (const key of ['cash', 'bank']) {
    await Account.updateOne({ _id: accounts[key]._id }, { $set: { openingBalancePaise: plan.opening[key] } });
  }
  for (const { key, tx } of plan.records) tx.accountId = accounts[key]._id;
  if (plan.records.length) await Transaction.insertMany(plan.records.map(({ tx }) => tx));

  const balances = await getBalances(userId);
  for (const key of ['cash', 'bank']) {
    if (balances.get(String(accounts[key]._id)) !== plan.stored[key]) {
      throw new Error(`The new ${key} balance does not match the old one for user ${userId}. This user was not marked as migrated.`);
    }
  }
  if (await Transaction.countDocuments({ userId }) !== plan.records.length) {
    throw new Error(`Record count does not match for user ${userId}. This user was not marked as migrated.`);
  }
  await User.updateOne({ _id: userId, ...NOT_MIGRATED }, { $set: { ledgerVersion: 1 } });
}

/**
 * Returns one plan per waiting user. Writes only when apply is true, and only
 * if every old record of every user can be converted.
 */
async function migrate({ apply = false } = {}) {
  const users = await User.find(NOT_MIGRATED).select('+cashAmount +bankAmount').lean();
  const plans = [];
  for (const user of users) plans.push(await planUser(user));

  const blocked = plans.some((plan) => plan.problems.length > 0);
  if (apply && !blocked) {
    await Promise.all([Account.init(), Transaction.init()]);
    for (const plan of plans) await applyPlan(plan);
  }
  return { plans, applied: apply && !blocked, blocked };
}

module.exports = { countUnmigratedUsers, migrate };
