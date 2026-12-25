/**
 * Dashboard and analytics API routes - all require auth
 * GET /api/dashboard?month=MM&year=YYYY
 * GET /api/breakdown/:category?month=MM&year=YYYY
 */
const express = require('express');
const {
  getDashboard,
  getCategorySummary,
  getBreakdown
} = require('../controllers/dashboardController');
const { auth } = require('../middleware/auth');

const router = express.Router();

router.get('/dashboard', auth, getDashboard);
router.get('/category-summary', auth, getCategorySummary);
router.get('/breakdown/:category', auth, getBreakdown);

module.exports = router;
