const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');
const mongoose = require('mongoose');
const { useTestApp, newUser, request, PASSWORD } = require('./helpers/testApp');
const { backup, restore } = require('../services/backupService');
const { checkDataKey } = require('../security/dataKey');

useTestApp();
const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'spark-test-'));
test.after(() => fs.rmSync(folder, { recursive: true }));
const names = async () => (await mongoose.connection.db.listCollections().toArray()).map((c) => c.name).filter((n) => n !== 'pendingsignups').sort();
async function contents() {
  const all = {};
  for (const name of await names()) {
    const records = await mongoose.connection.db.collection(name).find().sort({ _id: 1 }).toArray();
    if (records.length) all[name] = records;
  }
  return mongoose.mongo.BSON.EJSON.stringify(all, { relaxed: false });
}
const empty = async () => { for (const name of await names()) await mongoose.connection.db.collection(name).deleteMany({}); };

test('everything comes back exactly after the database is lost, and only with the right key', async () => {
  const u = await newUser();
  await u.income(1234.56, { senderName: 'Pangolin Friend', date: '2025-11-02' });
  await u.expense(99.01, { notes: 'Wombat lunch' });
  await u.upload({ file: 'Date,Narration,Debit,Credit\n17/11/2025,UPI-MADEUP STORE,250.00,\n' });
  await checkDataKey();
  const before = await contents();
  const file = path.join(folder, 'good.gz');
  const counts = await backup(file);
  assert.equal(counts.ledger_transactions, 2);
  assert.equal(await contents(), before, 'a backup changes nothing');
  if (process.platform !== 'win32') assert.equal(fs.statSync(file).mode & 0o777, 0o600);

  const text = zlib.gunzipSync(fs.readFileSync(file)).toString();
  for (const secret of ['Pangolin', 'Wombat', 'MADEUP', u.email, process.env.DATA_KEY]) assert.ok(!text.includes(secret), secret);
  await assert.rejects(backup(file), { code: 'EEXIST' }, 'an earlier backup is never overwritten');

  await assert.rejects(restore(file), /already has records/);
  assert.equal(await contents(), before);

  await empty();
  const key = process.env.DATA_KEY;
  process.env.DATA_KEY = 'ab'.repeat(32);
  await assert.rejects(restore(file), /not the key of this backup/);
  process.env.DATA_KEY = key;

  const bytes = fs.readFileSync(file);
  const bad = path.join(folder, 'bad.gz');
  const lines = text.trimEnd().split('\n');
  for (const damaged of [bytes.subarray(0, bytes.length - 40), Buffer.from('hello'), zlib.gzipSync(lines.slice(0, -1).join('\n')), zlib.gzipSync([...lines.slice(0, 2), ...lines.slice(3)].join('\n'))]) {
    fs.writeFileSync(bad, damaged);
    await assert.rejects(restore(bad), /damaged|not complete/);
  }
  await assert.rejects(restore(path.join(folder, 'missing.gz')), /There is no file/);
  assert.equal(await contents(), '{}', 'a refused restore writes nothing');

  await checkDataKey(); // Spark was started once with the new, empty database
  await restore(file);
  assert.equal(await contents(), before);
  assert.equal((await request('POST', '/api/auth/login', { email: u.email, password: PASSWORD })).status, 200);
  assert.equal((await u.list()).find((tx) => tx.senderName).senderName, 'Pangolin Friend');
});
