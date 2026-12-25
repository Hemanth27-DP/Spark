/**
 * Transaction API routes - full CRUD, optional ?month=MM&year=YYYY on GET list
 * All require auth. GET /api/transactions?month=MM&year=YYYY
 */
const express = require('express');
const {
  createTransaction,
  getTransactions,
  getTransaction,
  updateTransaction,
  deleteTransaction
} = require('../controllers/transactionController');
const { auth } = require('../middleware/auth');

const router = express.Router();

router.post('/transactions', auth, createTransaction);
router.get('/transactions', auth, getTransactions);
router.get('/transactions/:id', auth, getTransaction);
router.put('/transactions/:id', auth, updateTransaction);
router.delete('/transactions/:id', auth, deleteTransaction);

module.exports = router;
