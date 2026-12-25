/**
 * Auth API routes - sign up (register, verify, resend), login, me (only me needs a token)
 */
const express = require('express');
const { register, verify, resend, login, me } = require('../controllers/authController');
const { auth } = require('../middleware/auth');
const { loginLimit, signupEmailLimit, signupCodeLimit } = require('../middleware/rateLimits');

const router = express.Router();

router.post('/auth/register', signupEmailLimit, register);
router.post('/auth/resend', signupEmailLimit, resend);
router.post('/auth/verify', signupCodeLimit, verify);
router.post('/auth/login', loginLimit, login);
router.get('/auth/me', auth, me);

module.exports = router;
