/**
 * Account endpoints: the places the user keeps or owes money.
 */
const { listAccounts, createAccount } = require('../services/accountService');
const { readText } = require('../validators/transactionValidator');
const { parseRupees, toRupees } = require('../utils/money');
const { AppError, asyncHandler } = require('../utils/errors');

const TYPES = ['cash', 'savings', 'salary', 'credit_card', 'other'];

const getAccounts = asyncHandler(async (req, res) => {
  const accounts = await listAccounts(req.userId);
  res.json({ success: true, data: { accounts: accounts.map((a) => ({ _id: a._id, name: a.name, type: a.type, isDefault: Boolean(a.systemKey), balance: toRupees(a.balancePaise) })) } });
});

const addAccount = asyncHandler(async (req, res) => {
  const { type, balance } = req.body || {};
  const name = readText(req.body?.name, 'Account name', 60);
  if (!name) throw new AppError(400, 'Give the account a name');
  if (!TYPES.includes(type)) throw new AppError(400, 'Choose what kind of account this is');
  const existing = await listAccounts(req.userId);
  if (existing.some((a) => a.name.toLowerCase() === name.toLowerCase())) throw new AppError(409, 'You already have an account with this name');
  if (existing.length >= 50) throw new AppError(400, 'You have reached the limit of 50 accounts');
  const paise = balance == null || balance === '' ? 0 : parseRupees(balance, 'Balance', { allowZero: true });
  // On a credit card the balance is money you owe
  const account = await createAccount(req.userId, { name, type, openingBalancePaise: type === 'credit_card' && paise ? -paise : paise });
  res.status(201).json({ success: true, data: { account: { _id: account._id, name: account.name, type: account.type, balance: toRupees(account.openingBalancePaise) } } });
});

module.exports = { getAccounts, addAccount };
