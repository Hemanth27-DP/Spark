/**
 * Startup settings check.
 * JWT_SECRET signs every login token, so anyone who knows it can log in as any user.
 * There is deliberately no default: the server refuses to start without a private one.
 */
const MIN_SECRET_LENGTH = 32;

// Values that have been published in this repository and must never be used
const PUBLISHED_SECRETS = ['your-secret-key-change-in-production', 'your-secret-key'];

function requireJwtSecret(env = process.env) {
  const secret = (env.JWT_SECRET || '').trim();
  let problem = null;
  if (!secret) problem = 'JWT_SECRET is not set.';
  else if (PUBLISHED_SECRETS.includes(secret)) problem = 'JWT_SECRET is an example value that is public.';
  else if (secret.length < MIN_SECRET_LENGTH) problem = `JWT_SECRET must be at least ${MIN_SECRET_LENGTH} characters.`;

  if (problem) {
    throw new Error(
      `${problem}\n` +
      'Run this to create it:\n  npm run setup'
    );
  }
  return secret;
}

module.exports = { requireJwtSecret };
