/**
 * Auth controller - sign up (register, verify, resend) and sign in (JWT)
 */
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const { JWT_SECRET } = require('../middleware/auth');
const { presentUser } = require('../services/userService');
const { startSignup, resendCode, finishSignup } = require('../services/signupService');
const { AppError, asyncHandler } = require('../utils/errors');

const JWT_EXPIRY = '7d';
// One plain address: no spaces, commas or brackets that could smuggle in a second recipient
const EMAIL_SHAPE = /^[^\s@,;:<>()"\\]+@[^\s@,;:<>()"\\]+\.[^\s@,;:<>()"\\]+$/;

function readCredentials({ email, password } = {}) {
  if (typeof email !== 'string' || typeof password !== 'string' || !email.trim() || !password) {
    throw new AppError(400, 'Email and password are required');
  }
  return { email: email.trim().toLowerCase(), password };
}

function readSignupId({ signupId } = {}) {
  if (typeof signupId !== 'string' || !/^[0-9a-f]{64}$/.test(signupId)) throw new AppError(400, 'Please fill in the sign-up form again');
  return signupId;
}

async function sessionFor(user) {
  return {
    user: await presentUser(user),
    token: jwt.sign({ userId: user._id }, JWT_SECRET, { expiresIn: JWT_EXPIRY })
  };
}

// Step 1: check the form and email a code. No profile exists yet.
const register = asyncHandler(async (req, res) => {
  const { email, password } = readCredentials(req.body);
  const name = typeof req.body.name === 'string' ? req.body.name.trim() : '';
  if (email.length > 254 || !EMAIL_SHAPE.test(email)) throw new AppError(400, 'Please enter a valid email address');
  if (name.length > 100) throw new AppError(400, 'Name must be 100 characters or fewer');
  if (password.length < 6) throw new AppError(400, 'Password must be at least 6 characters');
  res.status(202).json({ success: true, message: 'Enter the code to finish signing up', data: await startSignup({ name, email, password }) });
});

// Step 2: the code is right, so create the profile and sign in
const verify = asyncHandler(async (req, res) => {
  const signupId = readSignupId(req.body);
  const code = typeof req.body.code === 'string' ? req.body.code.replace(/\s/g, '') : '';
  if (!/^\d{6}$/.test(code)) throw new AppError(400, 'Enter the 6-digit code');
  const user = await finishSignup(signupId, code);
  res.status(201).json({ success: true, message: 'Registered successfully', data: await sessionFor(user) });
});

const resend = asyncHandler(async (req, res) => {
  res.json({ success: true, message: 'New code sent', data: await resendCode(readSignupId(req.body)) });
});

const login = asyncHandler(async (req, res) => {
  const { email, password } = readCredentials(req.body);
  const user = await User.findOne({ email }).select('+password');
  if (!user || !(await user.comparePassword(password))) throw new AppError(401, 'Invalid email or password');
  res.json({ success: true, message: 'Logged in successfully', data: await sessionFor(user) });
});

const me = asyncHandler(async (req, res) => {
  res.json({ success: true, data: { user: await presentUser(req.user) } });
});

module.exports = { register, verify, resend, login, me };
