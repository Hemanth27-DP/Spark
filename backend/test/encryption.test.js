const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const mongoose = require('mongoose');
const { useTestApp, newUser, request, PASSWORD } = require('./helpers/testApp');
const { requireDataKey, seal, open, token } = require('../security/vault');
const { checkDataKey } = require('../security/dataKey');
const { completeAddress, fillEmpty } = require('../scripts/setup');
const Transaction = require('../models/Transaction');
const Category = require('../models/Category');
const User = require('../models/User');
const Person = require('../models/Person');

useTestApp();
const raw = (name) => mongoose.connection.db.collection(name);
const withKey = async (key, run) => {
  const own = process.env.DATA_KEY;
  process.env.DATA_KEY = key;
  try { return await run(); } finally { process.env.DATA_KEY = own; }
};

test('a value opens only with the right key, in the right field, unchanged', async () => {
  for (const value of [85050, 'கடை ₹', { a: [1, null, new Date(0)] }, 0, false, [], 1.5, 123456789012]) assert.deepEqual(open('A.b', seal('A.b', value)), value);
  const sealed = seal('A.b', 'secret');
  assert.notDeepEqual(seal('A.b', 'secret').buffer, sealed.buffer, 'the same value must look different each time');
  assert.throws(() => open('A.c', sealed), /cannot be opened/);
  await withKey('ab'.repeat(32), () => assert.throws(() => open('A.b', sealed), /cannot be opened/));
  sealed.buffer[sealed.position - 1] ^= 1;
  assert.throws(() => open('A.b', sealed), /cannot be opened/);
  assert.equal(token('A.b', 'x'), token('A.b', 'x'));
  assert.notEqual(token('A.b', 'x'), token('A.c', 'x'));
  assert.equal(seal('A.b', 5).position, seal('A.b', 5000000).position, 'the size must not give the amount away');
});

test('a missing, short or made-up key is refused', () => {
  for (const DATA_KEY of [undefined, '', 'abc', '0'.repeat(64), 'z'.repeat(64)]) assert.throws(() => requireDataKey({ DATA_KEY }), /DATA_KEY/);
});

test('the database holds nothing readable about a person or their money', async () => {
  const u = await newUser();
  await u.call('PUT', '/api/profile', { name: 'Zebra Person' });
  await u.call('POST', '/api/accounts', { name: 'Quokka Bank', type: 'bank' });
  await u.expense(7654.32, { category: 'Food & Dining', notes: 'Wombat lunch', date: '2025-11-23' });
  await u.call('POST', '/api/categories', { type: 'expense', name: 'Ibex Care' });
  const upload = await u.upload({ file: 'Date,Narration,Debit,Credit\n17/11/2025,UPI-NARWHAL STORE-narwhal@okbank-512345678901,4321.09,\n', name: 'numbat-november.csv' });
  assert.equal(upload.status, 201, JSON.stringify(upload.body));
  const [tx] = await u.list();
  await u.call('PUT', `/api/transactions/${tx._id}`, { type: 'expense', amount: 7654.33, paymentType: 'cash', category: 'Food & Dining', date: '2025-11-24', notes: 'Wombat dinner', revision: tx.revision });
  await Person.create({ userId: u.id, name: 'Axolotl Friend', keys: ['upi:axolotl@okbank'] });
  await request('POST', '/api/auth/register', { name: 'Tapir New', email: 'tapir@example.test', password: 'secret12' });

  const words = ['Zebra', 'Quokka', 'Wombat', 'Ibex', 'NARWHAL', 'narwhal', 'numbat', 'Axolotl', 'axolotl', 'tapir', 'Tapir', u.email, '512345678901', '7654', '765432', '765433', '4321', '432109', '2025-11', '17/11', 'Food', '"expense"', '$2'];
  let checked = 0;
  for (const { name } of await mongoose.connection.db.listCollections().toArray()) {
    for (const doc of await raw(name).find().toArray()) {
      // Random ids, tokens and locked values can contain any letters by chance, so only the rest is searched.
      // "this" holds the original value: Binary turns itself into text before the function sees it
      const readable = JSON.stringify(doc, function (key, value) {
        return /(_id|Id|Token|Tokens|fingerprint|Hash)$/.test(key) || this[key]?._bsontype === 'Binary' ? undefined : value;
      });
      for (const word of words) assert.ok(!readable.includes(word), `${name} shows ${word}: ${readable}`);
      checked += 1;
    }
  }
  assert.ok(checked >= 9);
  // Bytes inside the locked values are not the text either
  const [stored] = await raw('ledger_transactions').find({ userId: u.id }).toArray();
  assert.ok(!Buffer.from(stored.notes.buffer).includes('Wombat'));
  // and the app still shows all of it
  assert.equal((await u.list())[0].notes, 'Wombat dinner');
});

test('sign-in and "already registered" still work, in any letter case', async () => {
  const u = await newUser();
  assert.equal((await request('POST', '/api/auth/login', { email: u.email.toUpperCase(), password: PASSWORD })).status, 200);
  await assert.rejects(User.create({ email: u.email, password: PASSWORD }), { code: 11000 });
  await u.call('POST', '/api/categories', { type: 'expense', name: 'Books' });
  await assert.rejects(Category.create({ userId: u.id, type: 'expense', name: 'BOOKS' }), { code: 11000 });
  const other = await newUser();
  await Category.create({ userId: other.id, type: 'expense', name: 'Books' });
});

test('a query the database cannot answer fails instead of finding nothing', async () => {
  const userId = new mongoose.Types.ObjectId();
  await assert.rejects(Transaction.find({ userId, category: 'Food' }), /encrypted/);
  await assert.rejects(Transaction.find({ $or: [{ userId }, { amountPaise: { $gt: 5 } }] }), /encrypted/);
  await assert.rejects(Transaction.find({ userId }).sort({ transactionDate: -1 }), /encrypted/);
  await assert.rejects(Transaction.aggregate([{ $group: { _id: null, total: { $sum: '$amountPaise' } } }]), /encrypted/);
  await assert.rejects(Transaction.updateMany({ userId }, { $inc: { amountPaise: 1 } }), /encrypted/);
  await assert.rejects(Transaction.distinct('category', { userId }), /encrypted/);
});

test('a locked value that was put into another field by hand is refused', async () => {
  const u = await newUser();
  await u.expense(10, { notes: 'original' });
  const [stored] = await raw('ledger_transactions').find({ userId: u.id }).toArray();
  await raw('ledger_transactions').updateOne({ _id: stored._id }, { $set: { notes: stored.category } });
  assert.equal((await u.call('GET', '/api/transactions')).status, 500);
});

test('the server refuses another key, and readable data from before', async () => {
  await raw('data_key').deleteMany({});
  assert.equal(await checkDataKey(), true);
  assert.equal(await checkDataKey(), true);
  await withKey(crypto.randomBytes(32).toString('hex'), async () => {
    await assert.rejects(checkDataKey(), /not the key/);
    await raw('data_key').deleteMany({}); // even without the note, the saved users give a wrong key away
    await assert.rejects(checkDataKey(), /not the key/);
  });
  assert.equal(await checkDataKey(), true);
});

test('setup completes an Atlas address and never replaces a key', () => {
  const atlas = 'mongodb+srv://me:<db_password>@cluster0.ab1cd.mongodb.net/?retryWrites=true&w=majority&appName=Cluster0';
  assert.equal(completeAddress(atlas, 'p@ss/w$&rd'), 'mongodb+srv://me:p%40ss%2Fw%24%26rd@cluster0.ab1cd.mongodb.net/spark?retryWrites=true&w=majority&appName=Cluster0');
  assert.equal(completeAddress('mongodb+srv://me:x@c.example.net'), 'mongodb+srv://me:x@c.example.net/spark');
  assert.equal(completeAddress('mongodb://127.0.0.1:27017/own'), 'mongodb://127.0.0.1:27017/own');
  assert.throws(() => completeAddress('https://cloud.mongodb.com'), /not a MongoDB address/);

  const example = fs.readFileSync(path.join(__dirname, '../.env.example'), 'utf8');
  const filled = fillEmpty(example, { DATA_KEY: 'one', JWT_SECRET: 'two' });
  assert.match(filled, /^DATA_KEY=one$/m);
  assert.match(filled, /^JWT_SECRET=two$/m);
  assert.equal(fillEmpty(filled, { DATA_KEY: 'three' }), filled);
  assert.match(fillEmpty('PORT=1', { DATA_KEY: 'a' }), /^PORT=1\nDATA_KEY=a\n$/);
});
