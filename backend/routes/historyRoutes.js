/**
 * History routes. All require auth.
 * Questions use POST so that they are not kept in addresses or logs.
 */
const express = require('express');
const { getReport, ask } = require('../controllers/historyController');
const { auth } = require('../middleware/auth');

const router = express.Router();

router.get('/history', auth, getReport);
router.post('/ask', auth, ask);

module.exports = router;
