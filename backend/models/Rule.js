/**
 * Rule: "when the description contains AIRTEL, it is Airtel, Housing & Utilities".
 * Written by the user. It fills in suggestions on an import and never changes saved records.
 */
const mongoose = require('mongoose');
const { protect } = require('../security/protect');

const ruleSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  contains: { type: String, required: true, trim: true, lowercase: true, minlength: 3, maxlength: 100 },
  side: { type: String, required: true, enum: ['in', 'out'] },
  counterparty: { type: String, trim: true, default: '', maxlength: 200 },
  category: { type: String, trim: true, default: '', maxlength: 100 },
  subcategory: { type: String, trim: true, default: '', maxlength: 100 },
  ruleToken: { type: String, select: false }
}, { timestamps: true });

ruleSchema.index({ userId: 1, ruleToken: 1 }, { unique: true });

module.exports = protect(mongoose.model('Rule', ruleSchema), {
  fields: ['contains', 'side', 'counterparty', 'category', 'subcategory'],
  tokens: { ruleToken: ['side', 'contains'] }
});
