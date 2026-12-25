/**
 * Balance model - deprecated for per-user balances.
 * User model now holds cashAmount and bankAmount.
 * Kept only for backward compatibility; new code uses User.cashAmount / User.bankAmount.
 */
const mongoose = require('mongoose');

const balanceSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
  cashAmount: { type: Number, default: 0, min: 0 },
  bankAmount: { type: Number, default: 0, min: 0 }
}, { timestamps: true });

balanceSchema.statics.getOrCreate = async function (userId) {
  let balance = await this.findOne({ userId });
  if (!balance) {
    balance = await this.create({ userId, cashAmount: 0, bankAmount: 0 });
  }
  return balance;
};

module.exports = mongoose.model('Balance', balanceSchema);
