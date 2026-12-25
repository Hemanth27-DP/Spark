/**
 * PendingSignup: someone who filled in the sign-up form but has not entered the emailed code yet.
 * It is not a User, so it cannot sign in and has no money records.
 */
const mongoose = require('mongoose');
const { protect } = require('../security/protect');

const pendingSignupSchema = new mongoose.Schema({
  // Known only to the browser that filled in the form (stored hashed). It ties the code to that form.
  signupIdHash: { type: String, required: true, unique: true },
  email: { type: String, required: true },
  emailToken: { type: String, index: true, select: false },
  name: { type: String, default: '' },
  passwordHash: { type: String, required: true },
  codeHash: { type: String, required: true },
  codeExpiresAt: { type: Date, required: true },
  attempts: { type: Number, default: 0 },
  sentAt: { type: [Date], default: [] },
  // MongoDB deletes the record by itself after this time
  removeAt: { type: Date, required: true, expires: 0 }
});

module.exports = protect(mongoose.model('PendingSignup', pendingSignupSchema), {
  fields: ['name', 'email', 'passwordHash', 'codeHash'],
  tokens: { emailToken: ['email'] }
});
