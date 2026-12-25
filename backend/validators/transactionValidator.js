/**
 * Checks what the pages send and turns it into ledger fields.
 */
const { KINDS } = require('../config/transactionKinds');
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

const PAYMENT_METHODS = ['cash', 'bank_transfer', 'upi', 'debit_card', 'credit_card', 'other'];

function parseKind(value) {
  if (typeof value !== 'string' || !Object.hasOwn(KINDS, value) || value === 'adjustment') throw new AppError(400, 'Choose what kind of transaction this is, such as income or expense');
  return value;
}

function parseCategory(value, { required = false } = {}) {
  if (!value && !required) return '';
  if (!CATEGORIES.includes(value)) throw new AppError(400, required && !value ? 'Category is required for expense' : 'Choose a category from the list');
  return value;
}

function parsePaymentMethod(value) {
  if (!value) return undefined;
  if (!PAYMENT_METHODS.includes(value)) throw new AppError(400, 'Choose a payment method from the list');
  return value;
}

/**
 * accounts are the user's default { cash, bank }. A request names its account either as
 * paymentType 'cash' or 'bank', or as an exact accountId.
 */
function parseTransaction(body, accounts) {
  const input = body || {};
  if (!input.kind && input.type !== 'income' && input.type !== 'expense') throw new AppError(400, 'type must be "income" or "expense"');
  const kind = parseKind(input.kind || input.type);
  const { direction } = KINDS[kind];
  if (!input.accountId && input.paymentType !== 'cash' && input.paymentType !== 'bank') throw new AppError(400, 'paymentType must be "cash" or "bank"');
  if (!direction && input.direction !== 'in' && input.direction !== 'out') throw new AppError(400, 'Say whether the money came in or went out');

  const counterparty = readText(input.counterparty ?? input.senderName, 'Name', 200);
  if (kind === 'income' && !counterparty) throw new AppError(400, 'Sender name is required for income');
  const category = kind === 'income' ? '' : parseCategory(input.category, { required: kind === 'expense' });

  return {
    kind,
    direction: direction || input.direction,
    amountPaise: parseRupees(input.amount),
    accountId: input.accountId || accounts[input.paymentType]._id,
    toAccountId: direction === 'move' ? input.toAccountId || null : null,
    transactionDate: parseCalendarDate(input.date),
    category,
    subcategory: category ? readText(input.subcategory, 'Subcategory', 100) : '',
    counterparty,
    ...('paymentMethod' in input && { paymentMethod: parsePaymentMethod(input.paymentMethod) }),
    notes: readText(input.notes, 'Notes', 1000)
  };
}

module.exports = { CATEGORIES, readText, parseKind, parseCategory, parsePaymentMethod, parseTransaction };
