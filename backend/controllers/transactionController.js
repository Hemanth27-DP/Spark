/**
 * Transaction endpoints: read the request, call the service, shape the answer.
 */
const transactionService = require('../services/transactionService');
const { getDefaultAccounts, getCashAndBank } = require('../services/accountService');
const Account = require('../models/Account');
const { parseTransaction } = require('../validators/transactionValidator');
const { checkCategory } = require('../services/categoryService');
const { parseHistoryPeriod, parseFilters } = require('../validators/historyValidator');
const { loadRecords, select } = require('../services/historyService');
const { toRupees } = require('../utils/money');
const { categoryTypeOf } = require('../config/categories');
const { AppError, asyncHandler } = require('../utils/errors');

const readAccounts = async (userId) => {
  const defaults = await getDefaultAccounts(userId);
  const all = await Account.find({ userId }).select('name').lean();
  return { ...defaults, names: new Map(all.map((a) => [String(a._id), a.name])) };
};

// The shape the pages understand
function present(tx, accounts) {
  return {
    _id: tx._id,
    type: tx.kind,
    direction: tx.direction,
    amount: toRupees(tx.amountPaise),
    date: tx.transactionDate,
    time: tx.transactionTime || null,
    category: tx.category,
    subcategory: tx.subcategory,
    senderName: tx.counterparty,
    counterparty: tx.counterparty,
    paymentType: tx.accountId.equals(accounts.cash._id) ? 'cash' : 'bank',
    paymentMethod: tx.paymentMethod || '',
    accountId: tx.accountId,
    accountName: accounts.names.get(String(tx.accountId)) || '',
    toAccountId: tx.toAccountId,
    toAccountName: tx.toAccountId ? accounts.names.get(String(tx.toAccountId)) || '' : '',
    notes: tx.notes,
    source: tx.source,
    importedAt: tx.importedAt || null,
    originalNarration: tx.originalNarration || '',
    reference: tx.reference || '',
    createdAt: tx.createdAt,
    updatedAt: tx.updatedAt
  };
}

/** Fields left out of the request keep their current value. */
function mergeRequest(current, body) {
  const merged = { ...current, kind: current.type, ...body };
  if (body.type && !body.kind) merged.kind = body.type;
  // The older form sends only cash or bank. Switching that means switching to the default account.
  if (body.paymentType && !body.accountId && body.paymentType !== current.paymentType) delete merged.accountId;
  // An income category means nothing on an expense, and the other way round
  if (body.category === undefined && categoryTypeOf({ ...merged }) !== categoryTypeOf({ kind: current.type, direction: current.direction })) merged.category = '';
  if (body.senderName !== undefined && body.counterparty === undefined) merged.counterparty = body.senderName;
  return merged;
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
  const accounts = await readAccounts(req.userId);
  const fields = await checkCategory(req.userId, parseTransaction(req.body, accounts));
  const tx = await transactionService.record(req.userId, { ...fields, source: 'manual' });
  res.status(201).json({
    success: true,
    message: tx.kind === 'expense' ? 'Expense added' : 'Income added',
    data: { transaction: present(tx, accounts), ...(await balancesAfterChange(req.userId)) }
  });
});

const getTransactions = asyncHandler(async (req, res) => {
  const period = parseHistoryPeriod(req.query);
  const filters = parseFilters(req.query);
  const accounts = await readAccounts(req.userId);
  let transactions = await transactionService.list(req.userId, period.from ? period : null);
  let who;
  if (Object.keys(filters).length) {
    // The same rules as the History page, so a chart and the list it opens always agree
    const chosen = select(await loadRecords(req.userId), period, filters);
    const ids = new Set(chosen.map((r) => String(r._id)));
    transactions = transactions.filter((tx) => ids.has(String(tx._id)));
    who = filters.who && chosen[0]?.name;
  }
  res.json({ success: true, data: { transactions: transactions.map((tx) => present(tx, accounts)), period: period.label, ...(who && { who }) } });
});

const getTransaction = asyncHandler(async (req, res) => {
  const tx = await transactionService.get(req.userId, req.params.id);
  res.json({ success: true, data: { transaction: present(tx, await readAccounts(req.userId)) } });
});

const updateTransaction = asyncHandler(async (req, res) => {
  const accounts = await readAccounts(req.userId);
  const tx = await transactionService.get(req.userId, req.params.id);
  if (tx.kind === 'adjustment') throw new AppError(400, 'A balance adjustment cannot be edited. Delete it, or correct the balance again.');
  const fields = await checkCategory(req.userId, parseTransaction(mergeRequest(present(tx, accounts), req.body || {}), accounts), { keep: tx.category });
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
