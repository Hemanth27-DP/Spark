/**
 * Auth API routes - register, login, me (no auth for register/login)
 */
const express = require('express');
const { register, login, me } = require('../controllers/authController');
const { auth } = require('../middleware/auth');

const router = express.Router();

router.post('/auth/register', register);
router.post('/auth/login', login);
router.get('/auth/me', auth, me);

module.exports = router;
