/**
 * Limits per visitor (IP address) on the sign-up and login steps, which anyone can use without signing in.
 * Counts are kept in memory, so a restart clears them.
 */
const { rateLimit } = require('express-rate-limit');

const perHour = (limit) => rateLimit({
  windowMs: 60 * 60 * 1000,
  limit,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Too many tries. Please wait an hour and try again.' }
});

// Only wrong passwords count, so nobody is stopped from signing in normally
const loginLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Too many wrong passwords. Please wait 15 minutes and try again.' }
});

module.exports = {
  loginLimit,
  signupEmailLimit: perHour(20), // each request can send an email
  signupCodeLimit: perHour(60)
};
