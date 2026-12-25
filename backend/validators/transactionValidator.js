/**
 * Checks what the current pages send and turns it into ledger fields.
 */
const { AppError } = require('../utils/errors');
const { parseRupees } = require('../utils/money');
const { parseCalendarDate } = require('../utils/dates');

// The categories the current pages offer. The full category system replaces this in Phase 4.
const CATEGORIES = ['Groceries', 'Petrol', 'Merchant', 'People', 'Other'];

function readText(value, label, max) {
  if (value == null) return '';
  if (typeof value !== 'string') throw new AppError(400, `${label} must be text`);
  if (value.trim().length > max) throw new AppError(400, `${label} is too long (maximum ${max} characters)`);
  return value.trim();
}

function parseTransaction(body, accounts) {
  const { type, paymentType } = body || {};
  if (type !== 'income' && type !== 'expense') throw new AppError(400, 'type must be "income" or "expense"');
  if (paymentType !== 'cash' && paymentType !== 'bank') throw new AppError(400, 'paymentType must be "cash" or "bank"');

  const isExpense = type === 'expense';
  const counterparty = isExpense ? '' : readText(body.senderName, 'Sender name', 200);
  if (!isExpense && !counterparty) throw new AppError(400, 'Sender name is required for income');
  if (isExpense && !CATEGORIES.includes(body.category)) throw new AppError(400, 'Category is required for expense');

  return {
    kind: type,
    direction: isExpense ? 'out' : 'in',
    amountPaise: parseRupees(body.amount),
    accountId: accounts[paymentType]._id,
    transactionDate: parseCalendarDate(body.date),
    category: isExpense ? body.category : '',
    subcategory: isExpense ? readText(body.subcategory, 'Subcategory', 100) : '',
    counterparty,
    notes: readText(body.notes, 'Notes', 1000)
  };
}

module.exports = { CATEGORIES, parseTransaction };
