/**
 * Mail settings, read from backend/.env.
 * None filled in = email is off, and codes are printed in the server window (for trying Spark out).
 * Some filled in = almost certainly a typo, so say which one is missing.
 */
const NEEDED = ['SMTP_HOST', 'SMTP_USER', 'SMTP_PASS'];

function readMailSettings(env = process.env) {
  const value = (key) => (env[key] || '').trim();
  const missing = NEEDED.filter((key) => !value(key));
  if (missing.length === NEEDED.length) return null;
  if (missing.length) throw new Error(`Email is only half set up. Add to backend/.env: ${missing.join(', ')}`);

  const port = Number(value('SMTP_PORT') || 465);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('SMTP_PORT must be a port number, such as 465 or 587.');
  const host = value('SMTP_HOST');
  const onThisComputer = ['localhost', '127.0.0.1'].includes(host);
  return {
    from: { name: 'Spark', address: value('MAIL_FROM') || value('SMTP_USER') },
    transport: {
      host,
      port,
      secure: port === 465,
      // Never send the mail password over an unencrypted connection
      requireTLS: port !== 465 && !onThisComputer,
      auth: { user: value('SMTP_USER'), pass: value('SMTP_PASS') },
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      socketTimeout: 15000
    }
  };
}

module.exports = { readMailSettings };
