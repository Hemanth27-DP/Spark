/**
 * Sends Spark's emails. The rest of the app does not need to know how.
 */
const nodemailer = require('nodemailer');
const { readMailSettings } = require('../config/mail');
const { AppError } = require('../utils/errors');

// The code and reply number are enough to find the cause. The full message can contain addresses.
const reasonFor = (err) => [err.code, err.responseCode].filter(Boolean).join(' ') || err.name;

/** Returns 'email', or 'console' when no mail service is set up. */
async function sendSignupCode(email, code, minutes) {
  const settings = readMailSettings();
  if (!settings) {
    // Real visitors cannot see the server window, so on a live site this would be a dead end
    if (process.env.NODE_ENV === 'production') throw new AppError(503, 'Sign-up is not available right now');
    console.log(`\nEmail is not set up, so here is the sign-up code for ${email}: ${code}\n`);
    return 'console';
  }
  try {
    await nodemailer.createTransport(settings.transport).sendMail({
      from: settings.from,
      to: { name: '', address: email },
      subject: 'Your Spark sign-up code',
      text: `Your Spark sign-up code is ${code}\n\n` +
        `Enter it on the sign-up page within ${minutes} minutes to create your profile.\n\n` +
        'If you did not try to sign up, ignore this email. No profile is created without the code. Never share the code with anyone.\n'
    });
  } catch (err) {
    console.error(`Could not send a sign-up email: ${reasonFor(err)}`);
    throw new AppError(502, 'We could not send the email. Check the address and try again.');
  }
  return 'email';
}

/** Signs in to the mail service without sending anything, so a wrong password shows up at startup. */
async function checkMailConnection() {
  const settings = readMailSettings();
  if (!settings) return 'Email is not set up: sign-up codes will be printed in this window. See "Sign-up email" in README.md.';
  try {
    await nodemailer.createTransport(settings.transport).verify();
    return 'Email is ready: sign-up codes will be emailed.';
  } catch (err) {
    return `Email is NOT working (${reasonFor(err)}): new sign-ups will fail, existing users can still sign in. Check the SMTP_ lines in backend/.env.`;
  }
}

module.exports = { sendSignupCode, checkMailConnection };
