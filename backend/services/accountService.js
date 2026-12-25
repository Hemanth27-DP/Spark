/**
 * Accounts and balances.
 */
const Account = require('../models/Account');
const Transaction = require('../models/Transaction');
const { AppError } = require('../utils/errors');
const { today } = require('../utils/dates');

const DEFAULT_ACCOUNTS = {
  cash: { name: 'Cash', type: 'cash' },
  bank: { name: 'Bank', type: 'savings' }
};

/**
 * Returns the user's { cash, bank } accounts, creating any that are missing.
 * Safe to call repeatedly: the unique index allows only one of each.
 */
async function getDefaultAccounts(userId) {
  const keys = Object.keys(DEFAULT_ACCOUNTS);
  let accounts = await Account.find({ userId, systemKey: { $in: keys } });
  if (accounts.length < keys.length) {
    for (const systemKey of keys) {
      try {
        await Account.updateOne(
          { userId, systemKey },
          { $setOnInsert: { ...DEFAULT_ACCOUNTS[systemKey], openingBalancePaise: 0 } },
          { upsert: true }
        );
      } catch (err) {
        if (err.code !== 11000) throw err; // another request created it first
      }
    }
    accounts = await Account.find({ userId, systemKey: { $in: keys } });
  }
  return Object.fromEntries(accounts.map((a) => [a.systemKey, a]));
}

/**
 * Balance of every account, as a Map of account id -> paise:
 * opening balance + everything that came in - everything that went out.
 */
async function getBalances(userId) {
  const [accounts, movements] = await Promise.all([
    Account.find({ userId }).lean(),
    Transaction.aggregate([
      { $match: { userId, deletedAt: null } },
      { $group: { _id: { from: '$accountId', to: '$toAccountId', direction: '$direction' }, total: { $sum: '$amountPaise' } } }
    ])
  ]);

  const balances = new Map(accounts.map((a) => [String(a._id), a.openingBalancePaise]));
  const add = (id, paise) => balances.set(String(id), (balances.get(String(id)) || 0) + paise);
  for (const { _id: { from, to, direction }, total } of movements) {
    add(from, direction === 'in' ? total : -total);
    if (direction === 'move') add(to, total);
  }
  return balances;
}

async function getCashAndBank(userId) {
  const accounts = await getDefaultAccounts(userId);
  const balances = await getBalances(userId);
  return {
    cashPaise: balances.get(String(accounts.cash._id)),
    bankPaise: balances.get(String(accounts.bank._id))
  };
}

/**
 * Makes an account show the balance the user says is right.
 * Before any transactions this sets the opening balance. Afterwards it adds a
 * visible adjustment, so the correction can be seen, questioned and undone.
 */
async function setBalance(userId, account, targetPaise) {
  const used = await Transaction.exists({ userId, $or: [{ accountId: account._id }, { toAccountId: account._id }] });
  if (!used) {
    await Account.updateOne({ _id: account._id, userId }, { $set: { openingBalancePaise: targetPaise } });
    return;
  }
  const difference = targetPaise - (await getBalances(userId)).get(String(account._id));
  if (difference === 0) return;
  await Transaction.create({
    userId,
    kind: 'adjustment',
    direction: difference > 0 ? 'in' : 'out',
    amountPaise: Math.abs(difference),
    accountId: account._id,
    transactionDate: today(),
    notes: 'Balance corrected by you',
    source: 'manual'
  });
}

async function requireOwnAccounts(userId, ids) {
  const wanted = [...new Set(ids.filter(Boolean).map(String))];
  const found = await Account.countDocuments({ userId, _id: { $in: wanted } });
  if (found !== wanted.length) throw new AppError(404, 'Account not found');
}

module.exports = { DEFAULT_ACCOUNTS, getDefaultAccounts, getBalances, getCashAndBank, setBalance, requireOwnAccounts };
