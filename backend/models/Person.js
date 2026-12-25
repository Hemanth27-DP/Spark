/**
 * Person: someone (or a shop) the user named, and how statements refer to them.
 * Created only from answers the user gave, never from a guess.
 */
const mongoose = require('mongoose');
const { protect } = require('../security/protect');

const text = (maxlength) => ({ type: String, trim: true, default: '', maxlength });

const personSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  name: { type: String, required: true, trim: true, maxlength: 200 },
  // 'upi:rahul@okaxis' or 'name:rahul kumar', exactly as statements write it
  keys: { type: [{ type: String, maxlength: 260 }], default: [] },
  keyTokens: { type: [String], select: false },
  // Names in statements that more than one known person has, so the name alone cannot tell them apart
  sharedNames: { type: [{ type: String, maxlength: 260 }], default: [] },
  // Usual category when you pay them, and when they pay you
  expenseCategory: text(100),
  expenseSubcategory: text(100),
  incomeCategory: text(100),
  incomeSubcategory: text(100)
}, { timestamps: true });

// One UPI ID can never belong to two people
personSchema.index({ userId: 1, keyTokens: 1 }, { unique: true, partialFilterExpression: { 'keyTokens.0': { $exists: true } } });

module.exports = protect(mongoose.model('Person', personSchema), {
  fields: ['name', 'keys', 'sharedNames', 'expenseCategory', 'expenseSubcategory', 'incomeCategory', 'incomeSubcategory'],
  tokens: { keyTokens: ['keys'] }
});
