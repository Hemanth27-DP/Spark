/**
 * npm run setup   first-time setup: creates backend/.env with private keys and your database address
 *
 * It only fills in lines that are empty. A key that is already there is never changed, because
 * a new DATA_KEY cannot open what the old one encrypted.
 */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const readline = require('node:readline/promises');
const { parse } = require('dotenv');

const LOCAL = 'mongodb://127.0.0.1:27017/expense-tracker';

/** Puts the password into an Atlas address and names the database, which Atlas leaves out. */
function completeAddress(address, password = '') {
  const filled = address.trim().replace(/<(db_)?password>/, () => encodeURIComponent(password));
  const parts = /^(mongodb(?:\+srv)?:\/\/[^/?]+)(?:\/([^?]*))?(\?.*)?$/.exec(filled);
  if (!parts || /[<>\s]/.test(filled)) throw new Error('This is not a MongoDB address. It starts with mongodb+srv:// or mongodb://');
  return `${parts[1]}/${parts[2] || 'spark'}${parts[3] || ''}`;
}

/** Sets the given lines of an .env text, and leaves lines that have a value alone. */
function fillEmpty(text, values) {
  const current = parse(text);
  for (const [name, value] of Object.entries(values)) {
    if (current[name]) continue;
    const line = new RegExp(`^${name}=.*$`, 'm');
    // A function, because $ in a password would mean something else in a replacement text
    text = line.test(text) ? text.replace(line, () => `${name}=${value}`) : `${text.trimEnd()}\n${name}=${value}\n`;
  }
  return text;
}

async function askForAddress() {
  const input = readline.createInterface({ input: process.stdin, output: process.stdout });
  try {
    for (;;) {
      const address = await input.question('Paste your MongoDB connection string (or press Enter for MongoDB on this computer):\n> ');
      if (!address.trim()) return LOCAL;
      const password = /<(db_)?password>/.test(address) ? await input.question('Password of the database user (it will be visible while you type):\n> ') : '';
      try {
        return completeAddress(address, password.trim());
      } catch (err) {
        console.log(err.message + '\n');
      }
    }
  } finally {
    input.close();
  }
}

async function main() {
  const file = path.join(__dirname, '../.env');
  const isNew = !fs.existsSync(file);
  const example = fs.readFileSync(path.join(__dirname, '../.env.example'), 'utf8').replace(/^MONGODB_URI=.*$/m, 'MONGODB_URI=');
  const before = isNew ? example : fs.readFileSync(file, 'utf8');
  const had = parse(before);
  const after = fillEmpty(before, {
    MONGODB_URI: had.MONGODB_URI || await askForAddress(),
    JWT_SECRET: crypto.randomBytes(48).toString('hex'),
    DATA_KEY: crypto.randomBytes(32).toString('hex')
  });
  if (after === before) { console.log('backend/.env is already complete. Nothing was changed.'); return; }
  fs.writeFileSync(file, after, { mode: 0o600 }); // only you can read it
  console.log(`\n${isNew ? 'Created' : 'Completed'} backend/.env.`);
  if (!had.DATA_KEY) {
    console.log('\nIMPORTANT: open backend/.env and save a copy of the DATA_KEY line in a password manager now.\n' +
      'Without that key, nobody can read your saved data again. Never share it or commit it.');
  }
  console.log('\nNext: npm start');
}

if (require.main === module) {
  main().catch((err) => {
    console.error('Setup stopped: ' + err.message);
    process.exitCode = 1;
  });
}

module.exports = { completeAddress, fillEmpty };
