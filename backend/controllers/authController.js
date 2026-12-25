/**
 * Auth controller - register, login (JWT)
 */
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const { JWT_SECRET } = require('../middleware/auth');
const { presentUser } = require('../services/userService');
const { AppError, asyncHandler } = require('../utils/errors');

const JWT_EXPIRY = '7d';

function readCredentials({ email, password } = {}) {
  if (typeof email !== 'string' || typeof password !== 'string' || !email.trim() || !password) {
    throw new AppError(400, 'Email and password are required');
  }
  return { email: email.trim().toLowerCase(), password };
}

async function sessionFor(user) {
  return {
    user: await presentUser(user),
    token: jwt.sign({ userId: user._id }, JWT_SECRET, { expiresIn: JWT_EXPIRY })
  };
}

const register = asyncHandler(async (req, res) => {
  const { email, password } = readCredentials(req.body);
  const name = typeof req.body.name === 'string' ? req.body.name.trim() : '';
  if (password.length < 6) throw new AppError(400, 'Password must be at least 6 characters');
  if (await User.exists({ email })) throw new AppError(400, 'Email already registered');

  let user;
  try {
    user = await User.create({ name, email, password, ledgerVersion: 1 });
  } catch (err) {
    if (err.code === 11000) throw new AppError(400, 'Email already registered');
    throw err;
  }
  res.status(201).json({ success: true, message: 'Registered successfully', data: await sessionFor(user) });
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

module.exports = { register, login, me };
