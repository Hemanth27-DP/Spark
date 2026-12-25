/**
 * ImportRow: one transaction found in a file, waiting for the user's approval.
 * It becomes a real transaction only when it is saved, and reports never read it.
 */
const mongoose = require('mongoose');
const { protect } = require('../security/protect');
const { KINDS } = require('../config/transactionKinds');

const { ObjectId, Mixed } = mongoose.Schema.Types;

const importRowSchema = new mongoose.Schema({
  userId: { type: ObjectId, ref: 'User', required: true },
  importId: { type: ObjectId, ref: 'Import', required: true },
  rowNumber: { type: Number, required: true },
  extracted: { type: Mixed, required: true }, // exactly what was read; never changed afterwards

  // The values that will be saved. They start as the extracted ones and the user can correct them.
  fields: {
    kind: { type: String, enum: Object.keys(KINDS).filter((k) => k !== 'adjustment') },
    side: { type: String, enum: ['in', 'out', null] }, // did money enter or leave this account?
    amountPaise: Number,
    transactionDate: String,
    transactionTime: String,
    otherAccountId: { type: ObjectId, ref: 'Account' }, // the other account of a transfer
    personId: { type: ObjectId, ref: 'Person' },
    counterparty: { type: String, maxlength: 200 },
    upiId: { type: String, maxlength: 200 },
    reference: { type: String, maxlength: 100 },
    paymentMethod: String,
    category: { type: String, maxlength: 100 },
    subcategory: { type: String, maxlength: 100 },
    notes: { type: String, maxlength: 1000 },
    linkedTransactionId: { type: ObjectId, ref: 'Transaction' }
  },
  remember: { type: Boolean, default: false }, // the user wants this name and category used next time
  remembered: { type: String, enum: ['person', 'rule', null], default: null }, // filled in from memory
  personMatch: { type: Mixed, default: null }, // someone already known who may be the same person
  confirmed: [String], // questions the user has answered
  match: { type: Mixed, default: null }, // a saved transaction this may repeat, or be the other half of
  fingerprint: { type: String, required: true },
  status: { type: String, required: true, enum: ['needs_review', 'ready', 'skipped', 'saving', 'saved'] },
  transactionId: { type: ObjectId, ref: 'Transaction' },
  revision: { type: Number, default: 0 }
}, { timestamps: true });

importRowSchema.index({ userId: 1, importId: 1, rowNumber: 1 }, { unique: true });

module.exports = protect(mongoose.model('ImportRow', importRowSchema), {
  fields: ['extracted', 'fields', 'personMatch', 'match', 'confirmed']
});
