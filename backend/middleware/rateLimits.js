/**
 * Limits per visitor (IP address) on the sign-up steps, which anyone can use without signing in.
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

module.exports = {
  signupEmailLimit: perHour(20), // each request can send an email
  signupCodeLimit: perHour(60)
};
