/**
 * Profile controller - update profile, change password, set balances, delete account
 */
const User = require('../models/User');
const { presentUser, deleteUser } = require('../services/userService');
const { getDefaultAccounts, getCashAndBank, setBalance } = require('../services/accountService');
const { parseRupees, toRupees } = require('../utils/money');
const { AppError, asyncHandler } = require('../utils/errors');

const getProfile = asyncHandler(async (req, res) => {
  res.json({ success: true, data: { user: await presentUser(req.user) } });
});

const updateProfile = asyncHandler(async (req, res) => {
  const { name, email } = req.body;
  const user = req.user;
  if (typeof name === 'string') user.name = name.trim();
  if (typeof email === 'string' && email.trim()) {
    const wanted = email.trim().toLowerCase();
    if (await User.exists({ email: wanted, _id: { $ne: req.userId } })) throw new AppError(400, 'Email already in use');
    user.email = wanted;
  }
  await user.save();
  res.json({ success: true, data: { user: await presentUser(user) } });
});

const changePassword = asyncHandler(async (req, res) => {
  const { currentPassword, newPassword } = req.body;
  if (typeof currentPassword !== 'string' || typeof newPassword !== 'string' || !currentPassword || !newPassword) {
    throw new AppError(400, 'Current password and new password are required');
  }
  if (newPassword.length < 6) throw new AppError(400, 'New password must be at least 6 characters');
  const user = await User.findById(req.userId).select('+password');
  if (!(await user.comparePassword(currentPassword))) throw new AppError(400, 'Current password is incorrect');
  user.password = newPassword;
  await user.save();
  res.json({ success: true, message: 'Password updated successfully' });
});

const deleteAccount = asyncHandler(async (req, res) => {
  await deleteUser(req.userId);
  res.json({ success: true, message: 'Account deleted successfully' });
});

/**
 * PUT /api/balance - tell Spark the real cash and bank balance. Requires the password.
 */
const updateBalance = asyncHandler(async (req, res) => {
  const { cashAmount, bankAmount, password } = req.body;
  if (typeof password !== 'string' || !password) {
    throw new AppError(400, 'Password confirmation is required to update balance');
  }
  // Check both amounts before changing either
  const cash = cashAmount == null ? null : parseRupees(cashAmount, 'Cash', { allowZero: true });
  const bank = bankAmount == null ? null : parseRupees(bankAmount, 'Bank', { allowZero: true });

  const user = await User.findById(req.userId).select('+password');
  if (!(await user.comparePassword(password))) throw new AppError(401, 'Incorrect password. Balance not updated.');

  const accounts = await getDefaultAccounts(req.userId);
  if (cash !== null) await setBalance(req.userId, accounts.cash, cash);
  if (bank !== null) await setBalance(req.userId, accounts.bank, bank);

  const { cashPaise, bankPaise } = await getCashAndBank(req.userId);
  res.json({
    success: true,
    message: 'Balance updated successfully',
    data: { cashAmount: toRupees(cashPaise), bankAmount: toRupees(bankPaise) }
  });
});

module.exports = { getProfile, updateProfile, changePassword, deleteAccount, updateBalance };
