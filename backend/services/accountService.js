/**
 * Accounts and balances.
 */
const mongoose = require('mongoose');
const Account = require('../models/Account');
const Transaction = require('../models/Transaction');
const { readTransactions } = require('./ledger');
const { AppError } = require('../utils/errors');
const { today } = require('../utils/dates');

const DEFAULT_ACCOUNTS = {
  cash: { name: 'Cash', type: 'cash' },
  bank: { name: 'Bank', type: 'savings' }
};

const MOVEMENT = 'direction amountPaise accountId toAccountId';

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
          { $setOnInsert: { ...DEFAULT_ACCOUNTS[systemKey], openingBalancePaise: 0, revision: 0 } },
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
    readTransactions(userId, { fields: MOVEMENT })
  ]);

  const balances = new Map(accounts.map((a) => [String(a._id), a.openingBalancePaise]));
  const add = (id, paise) => balances.set(String(id), (balances.get(String(id)) || 0) + paise);
  for (const { accountId, toAccountId, direction, amountPaise } of movements) {
    add(accountId, direction === 'in' ? amountPaise : -amountPaise);
    if (direction === 'move') add(toAccountId, amountPaise);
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
    await Account.updateOne({ _id: account._id, userId }, { $set: { openingBalancePaise: targetPaise }, $inc: { revision: 1 } });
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

/** What a set of transactions did to one account: money in minus money out. */
function sumMovements(transactions, accountId) {
  const isIt = (id) => String(id) === String(accountId);
  return transactions.reduce((total, { direction, amountPaise, ...tx }) => {
    if (isIt(tx.accountId)) return total + (direction === 'in' ? amountPaise : -amountPaise);
    return direction === 'move' && isIt(tx.toAccountId) ? total + amountPaise : total;
  }, 0);
}

const getChangeFrom = async (userId, accountId, transactionIds) =>
  sumMovements(await readTransactions(userId, { fields: MOVEMENT, ids: transactionIds }), accountId);

const getBalanceOn = async (userId, account, date) =>
  account.openingBalancePaise + sumMovements(await readTransactions(userId, { fields: MOVEMENT, where: (tx) => tx.transactionDate <= date }), account._id);

/** Moves the opening balance, keeping the old value. Refuses if it changed since it was read. */
async function changeOpening(account, differencePaise, reason, extra = {}) {
  const result = await Account.updateOne(
    { _id: account._id, userId: account.userId, revision: account.revision ?? { $exists: false } },
    {
      $set: { openingBalancePaise: account.openingBalancePaise + differencePaise, ...extra },
      $inc: { revision: 1 },
      $push: { openingHistory: { at: new Date(), reason, beforePaise: account.openingBalancePaise } }
    }
  );
  if (!result.matchedCount) throw new AppError(409, 'This balance was just changed elsewhere. Reload and try again.');
}

/** The balance you typed already included these older payments, so importing them must not change it. */
async function keepBalance(userId, accountId, importId, transactionIds) {
  const account = await Account.findOne({ _id: accountId, userId }).lean();
  const total = await getChangeFrom(userId, accountId, transactionIds);
  const difference = total - (account.alreadyCounted?.[String(importId)] || 0);
  if (difference) await changeOpening(account, -difference, 'Imported payments were already counted', { alreadyCounted: { ...account.alreadyCounted, [String(importId)]: total } });
}

/** Makes the balance on the statement's last day equal the one the bank printed. */
async function matchStatement(userId, accountId, { date, balancePaise }) {
  const account = await Account.findOne({ _id: accountId, userId }).lean();
  await changeOpening(account, balancePaise - await getBalanceOn(userId, account, date), `Matched to the statement of ${date}`);
}

async function listAccounts(userId) {
  await getDefaultAccounts(userId);
  const [accounts, balances] = await Promise.all([Account.find({ userId }).sort({ createdAt: 1, _id: 1 }).lean(), getBalances(userId)]);
  return accounts.map((a) => ({ ...a, balancePaise: balances.get(String(a._id)) }));
}

const createAccount = (userId, fields) => Account.create({ ...fields, userId });

async function requireOwnAccounts(userId, ids) {
  const wanted = [...new Set(ids.filter(Boolean).map(String))];
  if (!wanted.every((id) => mongoose.isValidObjectId(id))) throw new AppError(404, 'Account not found');
  const found = await Account.countDocuments({ userId, _id: { $in: wanted } });
  if (found !== wanted.length) throw new AppError(404, 'Account not found');
}

module.exports = {
  DEFAULT_ACCOUNTS, getDefaultAccounts, listAccounts, createAccount, getBalances, getCashAndBank, getBalanceOn, getChangeFrom,
  setBalance, keepBalance, matchStatement, requireOwnAccounts
};
