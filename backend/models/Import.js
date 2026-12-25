/**
 * Import: one uploaded file or pasted text. The file itself is never stored.
 * How many rows are saved, waiting or skipped is counted from ImportRow, not kept here.
 */
const mongoose = require('mongoose');
const { protect } = require('../security/protect');

const importSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  accountId: { type: mongoose.Schema.Types.ObjectId, ref: 'Account', required: true },
  fileName: { type: String, trim: true, maxlength: 200, default: 'Pasted text' },
  fileHash: { type: String, required: true }, // recognises the same file; the content cannot be read back from it
  source: { type: String, required: true, enum: ['pdf', 'excel', 'csv', 'text', 'image'] },
  detected: { type: Number, required: true },
  notUnderstood: [{ type: String, maxlength: 200 }],
  // Set when no date in the file shows whether the day or the month comes first
  dateQuestion: { type: { _id: false, text: String, dayFirst: String, monthFirst: String }, default: null },
  // The last running balance on the statement
  closing: { type: { _id: false, date: String, balancePaise: Number }, default: null },
  discardedAt: { type: Date, default: null }
}, { timestamps: true });

importSchema.index({ userId: 1, createdAt: -1 });

module.exports = protect(mongoose.model('Import', importSchema), {
  fields: ['fileName', 'source', 'notUnderstood', 'dateQuestion', 'closing']
});
