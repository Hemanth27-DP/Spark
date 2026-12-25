/**
 * Transaction model - income or expense linked to user
 * Fields: amount, type (income/expense), category, subcategory, paymentType, date, notes, userId
 */
const mongoose = require('mongoose');

const transactionSchema = new mongoose.Schema({
  amount: {
    type: Number,
    required: true,
    min: 0
  },
  type: {
    type: String,
    required: true,
    enum: ['income', 'expense']
  },
  category: {
    type: String,
    default: '',
    trim: true,
    enum: ['', 'Groceries', 'Petrol', 'Merchant', 'People', 'Other']
  },
  subcategory: {
    type: String,
    default: '',
    trim: true
  },
  senderName: {
    type: String,
    default: '',
    trim: true
  },
  paymentType: {
    type: String,
    required: true,
    enum: ['cash', 'bank']
  },
  date: {
    type: Date,
    required: true,
    default: Date.now
  },
  notes: {
    type: String,
    default: '',
    trim: true
  },
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  }
}, { timestamps: true });

// Sort by date descending by default
transactionSchema.index({ userId: 1, date: -1 });
transactionSchema.index({ userId: 1, date: 1 }); // for month/year range queries

module.exports = mongoose.model('Transaction', transactionSchema);
