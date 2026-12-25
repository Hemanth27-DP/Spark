/**
 * Account: somewhere money is kept or owed (wallet, bank account, credit card).
 * There is no balance field on purpose. The balance is always worked out as
 * opening balance + money in - money out, so it cannot disagree with the records.
 */
const mongoose = require('mongoose');
const { protect } = require('../security/protect');

const integer = { validator: Number.isSafeInteger, message: 'must be whole paise' };

const accountSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  name: { type: String, required: true, trim: true, maxlength: 60 },
  type: { type: String, required: true, enum: ['cash', 'savings', 'salary', 'credit_card', 'other'] },
  openingBalancePaise: { type: Number, required: true, default: 0, validate: integer },
  // Earlier opening balances, so a correction can always be traced
  openingHistory: [{ _id: false, at: Date, reason: { type: String, maxlength: 60 }, beforePaise: Number }],
  // Money from each import that the balance already included: import id -> paise
  alreadyCounted: { type: Map, of: Number, default: undefined },
  revision: { type: Number, default: 0 }, // goes up when the opening balance changes
  // 'cash' and 'bank' mark the two accounts every user starts with
  systemKey: { type: String, enum: ['cash', 'bank'] }
}, { timestamps: true });

accountSchema.index(
  { userId: 1, systemKey: 1 },
  { unique: true, partialFilterExpression: { systemKey: { $type: 'string' } } }
);

module.exports = protect(mongoose.model('Account', accountSchema), {
  fields: ['name', 'type', 'openingBalancePaise', 'alreadyCounted'],
  lists: ['openingHistory']
});
