/**
 * Category: a category or subcategory the user added. parent is empty for a category.
 */
const mongoose = require('mongoose');
const { protect } = require('../security/protect');

const categorySchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  type: { type: String, required: true, enum: ['expense', 'income'] },
  parent: { type: String, trim: true, default: '', maxlength: 60 },
  name: { type: String, required: true, trim: true, maxlength: 60 },
  nameToken: { type: String, select: false }
}, { timestamps: true });

// Upper and lower case count as the same name (see tokens in protect.js)
categorySchema.index({ userId: 1, nameToken: 1 }, { unique: true });

module.exports = protect(mongoose.model('Category', categorySchema), {
  fields: ['type', 'parent', 'name'],
  tokens: { nameToken: ['type', 'parent', 'name'] }
});
