/**
 * Encrypts records that were saved before Spark had encryption. The values stay the same.
 * It can be stopped and run again: records that are already encrypted are skipped.
 */
const mongoose = require('mongoose');
const { checkDataKey, markEncrypted } = require('../security/dataKey');
const { token } = require('../security/vault');

const MODELS = ['Transaction', 'Account', 'Import', 'ImportRow', 'Category', 'Person', 'Rule', 'PendingSignup', 'LegacyTransaction', 'User']
  .map((name) => require(`../models/${name}`));

// Plain fingerprints from before (64 characters 0-9 a-f) are locked with the key too
const OLD_HASH = /^[0-9a-f]{64}$/;
const HASHES = { fingerprint: 'Import.line', fileHash: 'Import.file' };

function lockedHashes(doc) {
  return Object.fromEntries(Object.entries(HASHES).filter(([field]) => OLD_HASH.test(doc[field])).map(([field, place]) => [field, token(place, doc[field])]));
}

async function encryptDatabase() {
  await checkDataKey();
  let changed = 0;
  for (const model of MODELS) {
    const { hidden, lockValues, isReadable } = model.protection;
    // Goes past the model on purpose, to see what is really stored
    const stored = mongoose.connection.db.collection(model.collection.collectionName);
    for await (const doc of stored.find()) {
      if (!isReadable(doc)) continue;
      const values = Object.fromEntries(Object.entries(doc).filter(([field]) => hidden.has(field)));
      await stored.updateOne({ _id: doc._id }, { $set: { ...lockValues(values), ...lockedHashes(doc) } });
      changed += 1;
    }
    for await (const doc of stored.find()) {
      if (isReadable(doc)) throw new Error('Some records changed while they were being encrypted. Stop Spark, then run this again.');
    }
    // Lookups and "no duplicates" rules now use the tokens
    if (model.modelName !== 'LegacyTransaction') await model.syncIndexes();
  }
  await markEncrypted();
  return changed;
}

module.exports = { encryptDatabase };
