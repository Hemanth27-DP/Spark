/**
 * Profile controller - update profile, change password, delete account
 */
const User = require('../models/User');
const Transaction = require('../models/Transaction');

/**
 * GET /api/profile
 * Get current user profile (auth).
 */
const getProfile = async (req, res) => {
  try {
    res.json({ success: true, data: { user: req.user } });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message || 'Server error' });
  }
};

/**
 * PUT /api/profile
 * Update name, email (auth). Cannot change password here.
 */
const updateProfile = async (req, res) => {
  try {
    const { name, email } = req.body;
    const user = await User.findById(req.userId);
    if (!user) return res.status(404).json({ success: false, message: 'User not found' });

    if (typeof name === 'string') user.name = name.trim();
    if (typeof email === 'string' && email.trim()) {
      const existing = await User.findOne({ email: email.trim().toLowerCase(), _id: { $ne: req.userId } });
      if (existing) return res.status(400).json({ success: false, message: 'Email already in use' });
      user.email = email.trim().toLowerCase();
    }
    await user.save();
    const out = user.toObject();
    delete out.password;
    res.json({ success: true, data: { user: out } });
  } catch (err) {
    console.error('Update profile error:', err);
    res.status(500).json({ success: false, message: err.message || 'Server error' });
  }
};

/**
 * PUT /api/profile/password
 * Change password (auth). Body: currentPassword, newPassword.
 */
const changePassword = async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body;
    if (!currentPassword || !newPassword) {
      return res.status(400).json({ success: false, message: 'Current password and new password are required' });
    }
    if (newPassword.length < 6) {
      return res.status(400).json({ success: false, message: 'New password must be at least 6 characters' });
    }
    const user = await User.findById(req.userId).select('+password');
    if (!user) return res.status(404).json({ success: false, message: 'User not found' });
    const match = await user.comparePassword(currentPassword);
    if (!match) {
      return res.status(400).json({ success: false, message: 'Current password is incorrect' });
    }
    user.password = newPassword;
    await user.save();
    res.json({ success: true, message: 'Password updated successfully' });
  } catch (err) {
    console.error('Change password error:', err);
    res.status(500).json({ success: false, message: err.message || 'Server error' });
  }
};

/**
 * DELETE /api/profile
 * Delete account and all user transactions (optional, auth).
 */
const deleteAccount = async (req, res) => {
  try {
    await Transaction.deleteMany({ userId: req.userId });
    await User.findByIdAndDelete(req.userId);
    res.json({ success: true, message: 'Account deleted successfully' });
  } catch (err) {
    console.error('Delete account error:', err);
    res.status(500).json({ success: false, message: err.message || 'Server error' });
  }
};

/**
 * PUT /api/profile/balance
 * Set cash and bank balance (auth). Requires password confirmation.
 */
const updateBalance = async (req, res) => {
  try {
    const { cashAmount, bankAmount, password } = req.body;
    if (!password || typeof password !== 'string') {
      return res.status(400).json({ success: false, message: 'Password confirmation is required to update balance' });
    }
    const user = await User.findById(req.userId).select('+password');
    if (!user) return res.status(404).json({ success: false, message: 'User not found' });
    const match = await user.comparePassword(password);
    if (!match) {
      return res.status(401).json({ success: false, message: 'Incorrect password. Balance not updated.' });
    }
    if (typeof cashAmount === 'number' && cashAmount >= 0) user.cashAmount = cashAmount;
    if (typeof bankAmount === 'number' && bankAmount >= 0) user.bankAmount = bankAmount;
    await user.save();
    const out = user.toObject();
    delete out.password;
    res.json({
      success: true,
      message: 'Balance updated successfully',
      data: { cashAmount: user.cashAmount, bankAmount: user.bankAmount }
    });
  } catch (err) {
    console.error('Update balance error:', err);
    res.status(500).json({ success: false, message: err.message || 'Server error' });
  }
};

module.exports = {
  getProfile,
  updateProfile,
  changePassword,
  deleteAccount,
  updateBalance
};
