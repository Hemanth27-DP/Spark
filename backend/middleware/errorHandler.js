/**
 * Last stop for every error. Expected problems are explained to the user.
 * Unexpected ones are logged without the message, which can contain personal data.
 */
module.exports = function errorHandler(err, req, res, next) {
  if (res.headersSent) return next(err);
  if (err.name === 'AppError') return res.status(err.status).json({ success: false, message: err.message });
  if (err.type === 'entity.parse.failed') return res.status(400).json({ success: false, message: 'The request is not valid JSON' });
  if (err.type === 'entity.too.large') return res.status(413).json({ success: false, message: 'The request is too large' });

  const where = String(err.stack || '').split('\n').filter((line) => /^\s+at /.test(line)).slice(0, 8).join('\n');
  console.error(`${err.name || 'Error'} in ${req.method} ${req.baseUrl}${req.route?.path || ''}\n${where}`);
  res.status(500).json({ success: false, message: 'Something went wrong. Please try again.' });
};
