/**
 * Locks and unlocks single values with a key that only this server has (DATA_KEY in .env).
 *
 * seal   AES-256-GCM with a new random nonce each time, so equal values look different, and a
 *        value that was changed or moved to another field cannot be opened.
 * token  A keyed fingerprint (HMAC-SHA-256). The same text always gives the same token, so an
 *        email or UPI ID can be looked up, but nobody without the key can turn it back or test a guess.
 */
const crypto = require('node:crypto');
const { mongo: { BSON, Binary } } = require('mongoose');

const VERSION = 1;
const NONCE = 12;
const TAG = 16;
const BLOCK = 32; // text is filled up to a multiple of this, which hides its exact length

let cached = {};
function keys() {
  const secret = requireDataKey();
  if (cached.secret !== secret) {
    // One key from .env, two separate keys for the two jobs
    const derive = (use) => Buffer.from(crypto.hkdfSync('sha256', Buffer.from(secret, 'hex'), '', `spark ${use} v1`, 32));
    cached = { secret, seal: derive('seal'), token: derive('token') };
  }
  return cached;
}

function requireDataKey(env = process.env) {
  const key = (env.DATA_KEY || '').trim().toLowerCase();
  const problem = !key ? 'DATA_KEY is not set.' : !/^[0-9a-f]{64}$/.test(key) ? 'DATA_KEY must be 64 characters, 0-9 and a-f.' : /^(.)\1*$/.test(key) ? 'DATA_KEY is not random.' : null;
  if (problem) {
    throw new Error(`${problem}\nIt encrypts everything you save. If you already have data, put back the key you used before.\n` +
      'On a new installation, run this to create it:\n  npm run setup');
  }
  return key;
}

const isSealed = (value) => value?._bsontype === 'Binary' && value.sub_type === Binary.SUBTYPE_USER_DEFINED;

function seal(place, value) {
  const body = BSON.serialize({ v: value });
  const padded = Buffer.alloc(Math.ceil(body.length / BLOCK) * BLOCK);
  padded.set(body);
  const nonce = crypto.randomBytes(NONCE);
  const cipher = crypto.createCipheriv('aes-256-gcm', keys().seal, nonce);
  cipher.setAAD(Buffer.from(place));
  const locked = Buffer.concat([cipher.update(padded), cipher.final()]);
  return new Binary(Buffer.concat([Buffer.from([VERSION]), nonce, cipher.getAuthTag(), locked]), Binary.SUBTYPE_USER_DEFINED);
}

function open(place, sealed) {
  const bytes = Buffer.from(sealed.buffer.buffer, sealed.buffer.byteOffset, sealed.position);
  try {
    if (bytes[0] !== VERSION) throw new Error();
    const decipher = crypto.createDecipheriv('aes-256-gcm', keys().seal, bytes.subarray(1, 1 + NONCE), { authTagLength: TAG });
    decipher.setAAD(Buffer.from(place));
    decipher.setAuthTag(bytes.subarray(1 + NONCE, 1 + NONCE + TAG));
    const body = Buffer.concat([decipher.update(bytes.subarray(1 + NONCE + TAG)), decipher.final()]);
    return BSON.deserialize(body, { allowObjectSmallerThanBufferSize: true }).v;
  } catch {
    throw new Error(`A saved value (${place}) cannot be opened. It was changed outside Spark, or DATA_KEY is not the key it was saved with.`);
  }
}

const token = (place, text) => crypto.createHmac('sha256', keys().token).update(`${place}\0${text}`).digest('base64url');

module.exports = { requireDataKey, seal, open, token, isSealed };
