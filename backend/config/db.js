/**
 * MongoDB connection using Mongoose
 * Uses MONGODB_URI from environment or default local URI
 */
const mongoose = require('mongoose');

/** Spark can only protect its own door. A database that others can reach directly needs its own lock. */
function databaseWarning(uri) {
  const [, scheme, login, hosts] = /^(mongodb(?:\+srv)?):\/\/(?:([^/]*)@)?([^/?]+)/.exec(uri) || [];
  if (!hosts || hosts.split(',').every((h) => /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(h))) return null;
  const missing = [!login && 'a user name and password', scheme === 'mongodb' && !/[?&](tls|ssl)=true/i.test(uri) && 'encryption on the way (tls=true)'].filter(Boolean);
  return missing.length ? `Warning: the database is on another computer without ${missing.join(' or ')}. Other people may be able to read it.` : null;
}

const connectDB = async () => {
  try {
    const uri = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/expense-tracker';
    const warning = databaseWarning(uri);
    if (warning) console.warn(warning);
    await mongoose.connect(uri);
    console.log('MongoDB connected successfully');
  } catch (err) {
    console.error('MongoDB connection error:', err.message);
    process.exit(1);
  }
};

module.exports = connectDB;
module.exports.databaseWarning = databaseWarning;
