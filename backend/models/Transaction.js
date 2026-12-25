/**
 * Transaction: one movement of money, and the single source of every total.
 * Manual entries and future imports share this shape.
 *
 * Stored in 'ledger_transactions'. The original 'transactions' collection is
 * left untouched by the migration (see LegacyTransaction).
 */
const mongoose = require('mongoose');
const { protect } = require('../security/protect');
const { KINDS } = require('../config/transactionKinds');
const { isCalendarDate } = require('../utils/dates');

const { ObjectId, Mixed } = mongoose.Schema.Types;
const text = (maxlength) => ({ type: String, trim: true, default: '', maxlength });

const transactionSchema = new mongoose.Schema({
  userId: { type: ObjectId, ref: 'User', required: true },
  kind: { type: String, required: true, enum: Object.keys(KINDS) },
  direction: { type: String, required: true, enum: ['in', 'out', 'move'] },
  amountPaise: {
    type: Number, required: true, min: 1,
    validate: { validator: Number.isSafeInteger, message: 'must be whole paise' }
  },
  accountId: { type: ObjectId, ref: 'Account', required: true },
  toAccountId: { type: ObjectId, ref: 'Account', default: null }, // only for 'move'

  // When it really happened. Never filled in from the upload or save time.
  transactionDate: { type: String, required: true, validate: { validator: isCalendarDate, message: 'must be a real YYYY-MM-DD date' } },
  transactionTime: { type: String, match: /^([01]\d|2[0-3]):[0-5]\d$/ },

  category: text(100),
  subcategory: text(100),
  counterparty: text(200), // the person or merchant on the other side
  personId: { type: ObjectId, ref: 'Person' }, // set once the user has said who this is
  paymentMethod: { type: String, enum: ['cash', 'bank_transfer', 'upi', 'debit_card', 'credit_card', 'other'] },
  notes: text(1000),
  linkedTransactionId: { type: ObjectId, ref: 'Transaction', default: null }, // the original of a refund or reversal

  source: { type: String, required: true, enum: ['manual', 'migration', 'import'] },
  // Filled in only by imports
  importedAt: Date,
  originalNarration: { type: String, maxlength: 2000 }, // exact words from the statement
  reference: { type: String, trim: true, maxlength: 100 }, // UTR or bank reference
  upiId: { type: String, trim: true, lowercase: true, maxlength: 200 },
  balanceAfterPaise: Number, // the running balance printed on the statement
  importId: { type: ObjectId, ref: 'Import' },
  fingerprint: { type: String, maxlength: 128 }, // same fingerprint = same statement row

  // Audit trail. Kept inside the record so a change and its history are saved together or not at all.
  revision: { type: Number, default: 0 },
  history: [{
    _id: false,
    at: { type: Date, required: true },
    action: { type: String, required: true, enum: ['updated', 'deleted'] },
    before: Mixed
  }],
  deletedAt: { type: Date, default: null } // hidden and not counted, but never erased
}, { timestamps: true, collection: 'ledger_transactions' });

transactionSchema.pre('validate', function () {
  const rule = KINDS[this.kind];
  if (!rule) return;
  if (rule.direction) this.direction = rule.direction;
  else if (this.direction === 'move') this.invalidate('direction', 'must be in or out');

  if (this.direction === 'move') {
    if (!this.toAccountId) this.invalidate('toAccountId', 'is required when moving money');
    else if (this.toAccountId.equals(this.accountId)) this.invalidate('toAccountId', 'must be a different account');
  } else if (this.toAccountId) {
    this.invalidate('toAccountId', 'is only for moving money between accounts');
  }
});

transactionSchema.index({ userId: 1, deletedAt: 1 });
transactionSchema.index({ userId: 1, importId: 1 }, { partialFilterExpression: { importId: { $exists: true } } });
// The database itself refuses to store the same imported row twice
transactionSchema.index(
  { userId: 1, accountId: 1, fingerprint: 1 },
  { unique: true, partialFilterExpression: { fingerprint: { $type: 'string' } } }
);

module.exports = protect(mongoose.model('Transaction', transactionSchema), {
  fields: ['kind', 'direction', 'amountPaise', 'transactionDate', 'transactionTime', 'category', 'subcategory', 'counterparty',
    'paymentMethod', 'notes', 'originalNarration', 'reference', 'upiId', 'balanceAfterPaise'],
  lists: ['history']
});
