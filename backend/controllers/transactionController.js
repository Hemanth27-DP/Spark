/**
 * Transaction endpoints: read the request, call the service, shape the answer.
 */
const transactionService = require('../services/transactionService');
const { getDefaultAccounts, getCashAndBank } = require('../services/accountService');
const { parseTransaction } = require('../validators/transactionValidator');
const { parsePeriod } = require('../utils/dates');
const { toRupees } = require('../utils/money');
const { AppError, asyncHandler } = require('../utils/errors');

// The shape the pages already understand
function present(tx, accounts) {
  return {
    _id: tx._id,
    type: tx.kind,
    direction: tx.direction,
    amount: toRupees(tx.amountPaise),
    date: tx.transactionDate,
    category: tx.category,
    subcategory: tx.subcategory,
    senderName: tx.counterparty,
    paymentType: tx.accountId.equals(accounts.cash._id) ? 'cash' : 'bank',
    notes: tx.notes,
    createdAt: tx.createdAt,
    updatedAt: tx.updatedAt
  };
}

async function balancesAfterChange(userId) {
  const { cashPaise, bankPaise } = await getCashAndBank(userId);
  const negative = [cashPaise < 0 && 'Cash', bankPaise < 0 && 'Bank'].filter(Boolean);
  return {
    cashAmount: toRupees(cashPaise),
    bankAmount: toRupees(bankPaise),
    // A warning, not a refusal: overdrafts and entries added out of order are real
    ...(negative.length && { warning: `${negative.join(' and ')} balance is now below zero. Check for a missing income or a wrong balance.` })
  };
}

const createTransaction = asyncHandler(async (req, res) => {
  const accounts = await getDefaultAccounts(req.userId);
  const tx = await transactionService.record(req.userId, { ...parseTransaction(req.body, accounts), source: 'manual' });
  res.status(201).json({
    success: true,
    message: tx.kind === 'expense' ? 'Expense added' : 'Income added',
    data: { transaction: present(tx, accounts), ...(await balancesAfterChange(req.userId)) }
  });
});

const getTransactions = asyncHandler(async (req, res) => {
  const period = parsePeriod(req.query);
  const accounts = await getDefaultAccounts(req.userId);
  const transactions = await transactionService.list(req.userId, period);
  res.json({ success: true, data: { transactions: transactions.map((tx) => present(tx, accounts)) } });
});

const getTransaction = asyncHandler(async (req, res) => {
  const tx = await transactionService.get(req.userId, req.params.id);
  res.json({ success: true, data: { transaction: present(tx, await getDefaultAccounts(req.userId)) } });
});

const updateTransaction = asyncHandler(async (req, res) => {
  const accounts = await getDefaultAccounts(req.userId);
  const tx = await transactionService.get(req.userId, req.params.id);
  if (tx.kind !== 'income' && tx.kind !== 'expense') throw new AppError(400, 'Only income and expenses can be edited');
  // Fields left out of the request keep their current value
  const fields = parseTransaction({ ...present(tx, accounts), ...req.body }, accounts);
  const updated = await transactionService.update(tx, fields);
  res.json({
    success: true,
    message: 'Transaction updated',
    data: { transaction: present(updated, accounts), ...(await balancesAfterChange(req.userId)) }
  });
});

const deleteTransaction = asyncHandler(async (req, res) => {
  await transactionService.remove(await transactionService.get(req.userId, req.params.id));
  res.json({ success: true, message: 'Transaction deleted', data: await balancesAfterChange(req.userId) });
});

module.exports = { createTransaction, getTransactions, getTransaction, updateTransaction, deleteTransaction };
