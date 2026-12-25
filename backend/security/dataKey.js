/**
 * Makes sure DATA_KEY is the key this database was encrypted with, before anything is read or saved.
 *
 * The first start saves a small locked note in the database. Later starts must be able to open it.
 * Without this check, a wrong key would lock new records differently from the old ones.
 */
const mongoose = require('mongoose');
const { requireDataKey, seal, open, isSealed } = require('./vault');

const PLACE = 'DataKey.check';
const WORD = 'spark';
const notes = () => mongoose.connection.db.collection('data_key');

const WRONG_KEY = 'DATA_KEY is not the key this database was encrypted with.\n' +
  'Nothing was changed. Put the original DATA_KEY back into backend/.env.';

function opens(place, value) {
  try { open(place, value); return true; } catch { return false; }
}

const opensNote = (note) => opens(PLACE, note.check);

/** Returns true when the database is encrypted with this key, false when it still holds readable records. */
async function checkDataKey() {
  requireDataKey();
  let note = await notes().findOne({ _id: 1 });
  if (!note) {
    const user = await mongoose.connection.db.collection('users').findOne({}, { projection: { email: 1 } });
    if (user && isSealed(user.email) && !opens('User.email', user.email)) throw new Error(WRONG_KEY);
    note = { _id: 1, check: seal(PLACE, WORD), encrypted: !user || isSealed(user.email) };
    await notes().updateOne({ _id: 1 }, { $setOnInsert: note }, { upsert: true });
    note = await notes().findOne({ _id: 1 });
  }
  if (!opensNote(note)) throw new Error(WRONG_KEY);
  return note.encrypted;
}

const markEncrypted = () => notes().updateOne({ _id: 1 }, { $set: { encrypted: true } });

module.exports = { checkDataKey, markEncrypted, opensNote };
