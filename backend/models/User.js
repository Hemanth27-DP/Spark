/**
 * User: sign-in details. Money lives in Account and Transaction.
 */
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const userSchema = new mongoose.Schema({
  name: { type: String, trim: true, default: '' },
  email: { type: String, required: true, unique: true, trim: true, lowercase: true },
  password: { type: String, required: true, minlength: 6, select: false },
  // 1 = this user's money is in the ledger. Missing = created before it and not migrated yet.
  ledgerVersion: { type: Number, select: false },
  // Old stored balances. Only the migration reads them; nothing updates them any more.
  cashAmount: { type: Number, select: false },
  bankAmount: { type: Number, select: false }
}, { timestamps: true });

// Hash password before saving. A finished sign-up already holds a hashed one.
userSchema.pre('save', async function () {
  if (this.isModified('password') && !this.$locals.passwordIsHashed) this.password = await bcrypt.hash(this.password, 10);
});

userSchema.methods.comparePassword = function (candidatePassword) {
  return bcrypt.compare(candidatePassword, this.password);
};

module.exports = mongoose.model('User', userSchema);
