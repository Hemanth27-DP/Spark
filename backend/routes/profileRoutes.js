/**
 * Profile API routes - get/update profile, change password, delete account, update balance
 * All require auth.
 */
const express = require('express');
const {
  getProfile,
  updateProfile,
  changePassword,
  deleteAccount,
  updateBalance
} = require('../controllers/profileController');
const { auth } = require('../middleware/auth');

const router = express.Router();

router.get('/profile', auth, getProfile);
router.put('/profile', auth, updateProfile);
router.put('/profile/password', auth, changePassword);
router.delete('/profile', auth, deleteAccount);
router.put('/balance', auth, updateBalance);

module.exports = router;
