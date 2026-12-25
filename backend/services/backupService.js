/**
 * Saves the whole database to one file, and puts it back.
 *
 * Records are copied exactly as they are stored, so the file is encrypted like the database and
 * useless without DATA_KEY. The key itself is never in the file.
 *
 * File: gzip, one record per line. The first line says what it is, the last one how many records
 * there must be, so a file that was cut off is noticed.
 */
const fs = require('node:fs');
const readline = require('node:readline');
const zlib = require('node:zlib');
const { once } = require('node:events');
const { finished } = require('node:stream/promises');
const mongoose = require('mongoose');
const { checkDataKey, opensNote } = require('../security/dataKey');

const { EJSON } = mongoose.mongo.BSON;
const KIND = 'spark-backup-1';
const KEY_NOTE = 'data_key';
const SKIP = ['pendingsignups']; // sign-ups that wait for a code; they expire within a day
const BATCH = 500;

const collectionNames = async () => (await mongoose.connection.db.listCollections({}, { nameOnly: true }).toArray())
  .map((c) => c.name).filter((name) => !name.startsWith('system.') && !SKIP.includes(name)).sort();

/** Calls onRecord for each record, and returns the number per collection. Throws if the file is damaged. */
async function readBackup(file, onRecord = () => {}) {
  const input = fs.createReadStream(file);
  const unzip = zlib.createGunzip();
  input.on('error', (err) => unzip.destroy(err));
  const counts = {};
  let expected = null;
  let first = true;
  try {
    for await (const line of readline.createInterface({ input: input.pipe(unzip), crlfDelay: Infinity })) {
      const entry = EJSON.parse(line, { relaxed: false });
      if (first && entry.kind !== KIND) throw new Error('not a backup');
      first = false;
      if (entry.end) expected = entry.end;
      if (!entry.in) continue;
      counts[entry.in] = (counts[entry.in] || 0) + 1;
      await onRecord(entry.in, entry.record);
    }
  } catch (err) {
    if (err.code === 'ENOENT') throw new Error(`There is no file ${file}`);
    if (err.fromDatabase) throw err;
    throw new Error('This file is damaged or is not a Spark backup.');
  }
  const same = expected && Object.keys({ ...expected, ...counts }).every((name) => String(expected[name]) === String(counts[name]));
  if (!same) throw new Error('This backup is not complete.');
  return counts;
}

async function backup(file) {
  if (!await checkDataKey()) throw new Error('This database is not encrypted yet. Run this first: npm run encrypt');
  const zip = zlib.createGzip();
  // wx: never writes over an earlier backup. 0o600: only you can read it
  const output = fs.createWriteStream(file, { flags: 'wx', mode: 0o600 });
  const done = finished(zip.pipe(output));
  done.catch(() => {}); // reported by the await below
  const write = async (entry) => { if (!zip.write(EJSON.stringify(entry, { relaxed: false }) + '\n')) await Promise.race([once(zip, 'drain'), done]); };

  const counts = {};
  await write({ kind: KIND, savedAt: new Date() });
  for (const name of await collectionNames()) {
    for await (const record of mongoose.connection.db.collection(name).find()) {
      await write({ in: name, record });
      counts[name] = (counts[name] || 0) + 1;
    }
  }
  zip.end(EJSON.stringify({ end: counts }) + '\n');
  await done;
  await readBackup(file); // a backup counts only once it has been read back
  return counts;
}

/** Fills an empty database. It never adds to or replaces records that are already there. */
async function restore(file) {
  const { db } = mongoose.connection;
  let note = null;
  // Everything is checked before anything is written
  await readBackup(file, (name, record) => { if (name === KEY_NOTE) note = record; });
  if (!note || !opensNote(note)) throw new Error('DATA_KEY is not the key of this backup. Put the key you saved into backend/.env. Nothing was changed.');
  for (const name of await collectionNames()) {
    if (name !== KEY_NOTE && await db.collection(name).findOne()) {
      throw new Error('This database already has records, so nothing was changed. Restore into a new one: change the name after the last / in MONGODB_URI, for example to /spark2');
    }
  }

  let batch = [];
  let current = null;
  const flush = async () => {
    if (batch.length) await db.collection(current).insertMany(batch).catch((err) => { throw Object.assign(err, { fromDatabase: true }); });
    batch = [];
  };
  const counts = await readBackup(file, async (name, record) => {
    if (name === KEY_NOTE) return;
    if (name !== current || batch.length === BATCH) await flush();
    current = name;
    batch.push(record);
  });
  await flush();
  await db.collection(KEY_NOTE).replaceOne({ _id: note._id }, note, { upsert: true });
  for (const [name, count] of Object.entries(counts)) {
    if (await db.collection(name).countDocuments() !== Number(count)) throw new Error('Not every record arrived. Restore again into another new database.');
  }
  return counts;
}

module.exports = { backup, restore, readBackup };
