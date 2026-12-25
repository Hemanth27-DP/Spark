/**
 * AppError: a problem we expected and can explain to the user (bad input, not found).
 * Anything else is a bug or an outage, and its details stay in the server log.
 */
class AppError extends Error {
  constructor(status, message) {
    super(message);
    this.name = 'AppError';
    this.status = status;
  }
}

// Lets controllers be plain async functions: a rejected promise goes to the error middleware
const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

module.exports = { AppError, asyncHandler };
