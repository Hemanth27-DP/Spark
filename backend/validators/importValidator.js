/**
 * Checks what the import page sends. Only known fields are passed on.
 */
const mongoose = require('mongoose');
const { AppError } = require('../utils/errors');
const { parseRupees } = require('../utils/money');
const { parseCalendarDate } = require('../utils/dates');
const { readText, parseKind, parsePaymentMethod } = require('./transactionValidator');

const MAX_ROWS = 5000;
const MAX_TEXT = 200_000;

function parseId(value, message) {
  if (typeof value !== 'string' || !mongoose.isValidObjectId(value)) throw new AppError(400, message);
  return value;
}

function parseUpload({ file, body = {} }) {
  const accountId = parseId(body.accountId, 'Choose which account this belongs to');
  const text = typeof body.text === 'string' ? body.text.trim() : '';
  if (!file && !text) throw new AppError(400, 'Choose a file, or paste some text');
  if (file && !file.size) throw new AppError(400, 'This file is empty');
  if (text.length > MAX_TEXT) throw new AppError(413, 'The pasted text is too long. Paste a shorter period.');
  const password = typeof body.password === 'string' && body.password ? body.password.slice(0, 200) : undefined;
  return { accountId, file, text: file ? undefined : text, password };
}

const READERS = {
  amount: (v) => ({ amountPaise: parseRupees(v) }),
  date: (v) => ({ transactionDate: parseCalendarDate(v) }),
  side: (v) => {
    if (v !== 'in' && v !== 'out') throw new AppError(400, 'Choose whether you paid or received this money');
    return { side: v };
  },
  kind: (v) => ({ kind: parseKind(v) }),
  counterparty: (v) => ({ counterparty: readText(v, 'Name', 200) }),
  category: (v) => ({ category: readText(v, 'Category', 100) }),
  subcategory: (v) => ({ subcategory: readText(v, 'Subcategory', 100) }),
  paymentMethod: (v) => ({ paymentMethod: parsePaymentMethod(v) }),
  notes: (v) => ({ notes: readText(v, 'Notes', 1000) }),
  otherAccountId: (v) => ({ otherAccountId: new mongoose.Types.ObjectId(parseId(v, 'Choose one of your accounts')) }),
  linkedTransactionId: (v) => ({ linkedTransactionId: v ? new mongoose.Types.ObjectId(parseId(v, 'Choose the original payment')) : undefined })
};

function parseRowIds(value) {
  if (!Array.isArray(value) || !value.length || value.length > MAX_ROWS) throw new AppError(400, 'Choose at least one transaction');
  return value.map((id) => parseId(id, 'Unknown transaction'));
}

function parseChange(body = {}) {
  const change = {};
  for (const [name, value] of Object.entries(body.change || {})) {
    if (!Object.hasOwn(READERS, name)) throw new AppError(400, `"${String(name).slice(0, 30)}" cannot be changed`);
    Object.assign(change, READERS[name](value));
  }
  const confirm = Array.isArray(body.confirm) ? body.confirm.filter((c) => typeof c === 'string' && c.length <= 60).slice(0, 10) : [];
  return {
    rowIds: parseRowIds(body.rowIds), change, confirm, skip: body.skip === true,
    ...(typeof body.remember === 'boolean' && { remember: body.remember }),
    ...(body.personId && { personId: parseId(body.personId, 'Unknown person') })
  };
}

module.exports = { parseUpload, parseChange, parseRowIds };
