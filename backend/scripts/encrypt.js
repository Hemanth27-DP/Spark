/**
 * npm run encrypt   encrypts records saved by a version of Spark without encryption
 */
require('dotenv').config();
const mongoose = require('mongoose');
const { encryptDatabase } = require('../services/encryptionService');

async function main() {
  await mongoose.connect(process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/expense-tracker', { autoIndex: false });
  const changed = await encryptDatabase();
  console.log(changed ? `Done. ${changed} record(s) are now encrypted. Backups made before today are still readable.` : 'Everything is already encrypted.');
}

main()
  .catch((err) => {
    console.error('Encryption stopped: ' + err.message);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
