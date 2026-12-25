/**
 * Last stop for every error. Expected problems are explained to the user.
 * Unexpected ones are logged without the message, which can contain personal data.
 */
module.exports = function errorHandler(err, req, res, next) {
  if (res.headersSent) return next(err);
  if (err.name === 'AppError') return res.status(err.status).json({ success: false, message: err.message, ...(err.code && { code: err.code }) });
  if (err.type === 'entity.parse.failed') return res.status(400).json({ success: false, message: 'The request is not valid JSON' });
  if (err.type === 'entity.too.large') return res.status(413).json({ success: false, message: 'The request is too large' });

  if (err.name === 'MulterError') {
    const tooLarge = err.code === 'LIMIT_FILE_SIZE';
    return res.status(tooLarge ? 413 : 400).json({ success: false, message: tooLarge ? 'This file is larger than 10 MB. Split it into shorter periods.' : 'Upload one file at a time' });
  }

  const where = String(err.stack || '').split('\n').filter((line) => /^\s+at /.test(line)).slice(0, 8).join('\n');
  console.error(`${err.name || 'Error'} in ${req.method} ${req.baseUrl}${req.route?.path || ''}\n${where}`);
  res.status(500).json({ success: false, message: 'Something went wrong. Please try again.' });
};
