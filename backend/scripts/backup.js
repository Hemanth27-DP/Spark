/**
 * npm run backup                      saves everything to one encrypted file in spark-backup/
 * npm run restore -- <backup file>    puts it into the EMPTY database that MONGODB_URI names
 */
require('dotenv').config();
const fs = require('node:fs');
const path = require('node:path');
const mongoose = require('mongoose');
const { backup, restore } = require('../services/backupService');

const FOLDER = path.join(__dirname, '../../spark-backup');

const total = (counts) => Object.entries(counts).filter(([name]) => name !== 'data_key').reduce((sum, [, count]) => sum + Number(count), 0);

async function main() {
  const [action, file] = process.argv.slice(2);
  if (action === 'restore' && !file) throw new Error('Name the backup file: npm run restore -- ../spark-backup/<file>');
  await mongoose.connect(process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/expense-tracker', { autoIndex: false });

  if (action === 'restore') {
    const counts = await restore(file);
    console.log(`Restored ${total(counts)} records, including ${counts.ledger_transactions || 0} transactions. Next: npm start`);
    return;
  }
  fs.mkdirSync(FOLDER, { recursive: true });
  const target = path.join(FOLDER, `spark-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.gz`);
  const counts = await backup(target);
  console.log(`Saved ${total(counts)} records, including ${counts.ledger_transactions || 0} transactions, and checked the file:\n${target}\n\n` +
    'Copy this file to another place, such as a USB drive or cloud storage.\n' +
    'It can only be opened with your DATA_KEY. Keep that key in a password manager, never next to the backup.');
}

main()
  .catch((err) => {
    console.error('Stopped: ' + err.message);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
