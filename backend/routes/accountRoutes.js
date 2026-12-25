/**
 * Account routes. All require auth.
 */
const express = require('express');
const { getAccounts, addAccount } = require('../controllers/accountController');
const { auth } = require('../middleware/auth');

const router = express.Router();

router.get('/accounts', auth, getAccounts);
router.post('/accounts', auth, addAccount);

module.exports = router;
