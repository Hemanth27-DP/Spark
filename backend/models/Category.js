/**
 * Category: a category or subcategory the user added. parent is empty for a category.
 */
const mongoose = require('mongoose');

const categorySchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  type: { type: String, required: true, enum: ['expense', 'income'] },
  parent: { type: String, trim: true, default: '', maxlength: 60 },
  name: { type: String, required: true, trim: true, maxlength: 60 }
}, { timestamps: true });

// Upper and lower case count as the same name
categorySchema.index({ userId: 1, type: 1, parent: 1, name: 1 }, { unique: true, collation: { locale: 'en', strength: 2 } });

module.exports = mongoose.model('Category', categorySchema);
