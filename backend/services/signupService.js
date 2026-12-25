/**
 * Sign-up in two steps: 1. email a code, 2. create the profile once the code is entered.
 */
const crypto = require('node:crypto');
const bcrypt = require('bcryptjs');
const User = require('../models/User');
const PendingSignup = require('../models/PendingSignup');
const { sendSignupCode } = require('./mailService');
const { requireJwtSecret } = require('../config/env');
const { AppError } = require('../utils/errors');

const MINUTE = 60 * 1000;
const CODE_MINUTES = 15;
const MAX_ATTEMPTS = 5;
const RESEND_SECONDS = 60;
const MAX_EMAILS_PER_HOUR = 5; // to one address, so Spark cannot be used to flood someone's inbox
const KEEP_MS = 24 * 60 * MINUTE;

const SIGN_UP_AGAIN = 'This sign-up has expired. Please fill in the form again.';
const ALREADY_REGISTERED = 'Email already registered. Please sign in.';

const hashId = (signupId) => crypto.createHash('sha256').update(signupId).digest('hex');
// Keyed with the server's secret: a plain hash of 6 digits could be reversed by trying all of them
const hashCode = (signupId, code) =>
  crypto.createHmac('sha256', requireJwtSecret()).update(`signup-code:${signupId}:${code}`).digest('hex');

function newCode(signupId) {
  const code = String(crypto.randomInt(1000000)).padStart(6, '0');
  return { code, codeHash: hashCode(signupId, code), codeExpiresAt: new Date(Date.now() + CODE_MINUTES * MINUTE) };
}

async function checkEmailLimit(email) {
  const since = Date.now() - 60 * MINUTE;
  const signups = await PendingSignup.find({ email }).select('sentAt').lean();
  const sent = signups.flatMap((s) => s.sentAt).filter((date) => date.getTime() > since).length;
  if (sent >= MAX_EMAILS_PER_HOUR) throw new AppError(429, 'Too many codes were sent to this address. Please try again in an hour.');
}

const answer = (signupId, email, delivery) => ({
  signupId, email, delivery, codeMinutes: CODE_MINUTES, resendInSeconds: RESEND_SECONDS
});

async function startSignup({ name, email, password }) {
  if (await User.exists({ email })) throw new AppError(400, ALREADY_REGISTERED);
  await checkEmailLimit(email);

  const signupId = crypto.randomBytes(32).toString('hex');
  const { code, ...codeFields } = newCode(signupId);
  // Saved before sending, so a code that arrives always works
  const pending = await PendingSignup.create({
    signupIdHash: hashId(signupId), email, name, ...codeFields,
    passwordHash: await bcrypt.hash(password, 10),
    sentAt: [new Date()],
    removeAt: new Date(Date.now() + KEEP_MS)
  });
  try {
    return answer(signupId, email, await sendSignupCode(email, code, CODE_MINUTES));
  } catch (err) {
    await PendingSignup.deleteOne({ _id: pending._id });
    throw err;
  }
}

async function resendCode(signupId) {
  const signupIdHash = hashId(signupId);
  const pending = await PendingSignup.findOne({ signupIdHash });
  if (!pending) throw new AppError(410, SIGN_UP_AGAIN);
  await checkEmailLimit(pending.email);

  const { code, ...codeFields } = newCode(signupId);
  const now = new Date();
  // The time check is part of the update, so two clicks at once send only one email
  const updated = await PendingSignup.findOneAndUpdate(
    { signupIdHash, sentAt: { $not: { $gt: new Date(now - RESEND_SECONDS * 1000) } } },
    { $set: { ...codeFields, attempts: 0 }, $push: { sentAt: now } }
  );
  if (!updated) throw new AppError(429, 'A code was just sent. Please wait a minute before asking for another.');
  return answer(signupId, pending.email, await sendSignupCode(pending.email, code, CODE_MINUTES));
}

/** Creates and returns the user if the code is right. */
async function finishSignup(signupId, code) {
  const signupIdHash = hashId(signupId);
  // Count the attempt before checking it, so many guesses at the same moment cannot pass the limit
  const pending = await PendingSignup.findOneAndUpdate(
    { signupIdHash, attempts: { $lt: MAX_ATTEMPTS }, codeExpiresAt: { $gt: new Date() } },
    { $inc: { attempts: 1 } },
    { returnDocument: 'after' }
  );
  if (!pending) {
    if (await PendingSignup.exists({ signupIdHash })) {
      throw new AppError(400, 'This code has expired or was tried too many times. Ask for a new one.');
    }
    throw new AppError(410, SIGN_UP_AGAIN);
  }

  const right = crypto.timingSafeEqual(Buffer.from(hashCode(signupId, code)), Buffer.from(pending.codeHash));
  if (!right) {
    const left = MAX_ATTEMPTS - pending.attempts;
    throw new AppError(400, left > 0
      ? `That code is not right. ${left} ${left === 1 ? 'try' : 'tries'} left.`
      : 'That code is not right. Ask for a new one.');
  }

  const user = new User({ name: pending.name, email: pending.email, password: pending.passwordHash, ledgerVersion: 1 });
  user.$locals.passwordIsHashed = true;
  try {
    await user.save();
  } catch (err) {
    if (err.code === 11000) throw new AppError(400, ALREADY_REGISTERED);
    throw err;
  }
  await PendingSignup.deleteMany({ email: pending.email });
  return user;
}

module.exports = { startSignup, resendCode, finishSignup };
