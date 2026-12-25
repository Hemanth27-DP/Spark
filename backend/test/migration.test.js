const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const mongoose = require('mongoose');
const { useTestApp, request, newUser } = require('./helpers/testApp');
const { encryptDatabase } = require('../services/encryptionService');
const { migrate, countUnmigratedUsers } = require('../services/migrationService');
const LegacyTransaction = require('../models/LegacyTransaction');
const Transaction = require('../models/Transaction');
const Account = require('../models/Account');
const bcrypt = require('bcryptjs');

useTestApp();
const oid = () => new mongoose.Types.ObjectId();
const users = () => mongoose.connection.db.collection('users');
const oldTransactions = () => mongoose.connection.db.collection('transactions');

// Writes straight to the database, exactly as the old version stored things
async function oldUser(cashAmount, bankAmount, records) {
  const _id = oid();
  await users().insertOne({ _id, name: 'Old', email: `${_id}@example.test`, password: await bcrypt.hash('secret1', 4), cashAmount, bankAmount, createdAt: new Date(), updatedAt: new Date(), __v: 0 });
  if (records.length) {
    await oldTransactions().insertMany(records.map((r) => ({
      _id: oid(), userId: _id, subcategory: '', senderName: '', category: '', notes: '', date: new Date('2025-11-15'),
      createdAt: new Date('2025-11-16T10:00:00Z'), updatedAt: new Date('2025-11-16T10:00:00Z'), __v: 0, ...r
    })));
  }
  return _id;
}

test('migration previews, converts exactly, keeps originals and can be repeated', async (t) => {
  const a = await oldUser(300.30000000000004, 1000, [
    { type: 'income', amount: 500.1, paymentType: 'cash', senderName: 'Rahul' },
    { type: 'expense', amount: 199.8, paymentType: 'cash', category: 'Petrol', subcategory: 'Bike', notes: 'trip', date: new Date('2025-12-01') },
    { type: 'expense', amount: 50, paymentType: 'bank', category: 'Other', date: new Date('2025-11-30T20:00:00Z') }
  ]);
  const wrong = await oldUser(200, 0, [{ type: 'expense', amount: 800, paymentType: 'cash', category: 'Other' }]);
  const empty = await oldUser(0, 0, []);
  const before = JSON.stringify([await users().find().toArray(), await oldTransactions().find().toArray()]);

  await t.test('preview changes nothing', async () => {
    const { plans, applied } = await migrate();
    assert.deepEqual([plans.length, applied], [3, false]);
    assert.equal(JSON.stringify([await users().find().toArray(), await oldTransactions().find().toArray()]), before);
    assert.equal(await Transaction.countDocuments() + await Account.countDocuments(), 0);
  });

  await t.test('an interrupted run is started afresh', async () => {
    await Transaction.create({ userId: a, kind: 'income', amountPaise: 1, accountId: oid(), transactionDate: '2025-01-01', source: 'migration' });
    assert.equal((await migrate({ apply: true })).applied, true);
    assert.equal(await Transaction.countDocuments({ userId: a }), 3);
    assert.equal(await countUnmigratedUsers(), 0);
  });

  await t.test('everything old and new is encrypted, and doing it twice changes nothing', async () => {
    assert.ok(await encryptDatabase() > 0);
    assert.equal(await encryptDatabase(), 0);
    const stored = JSON.stringify([await users().find().toArray(), await oldTransactions().find().toArray(), await mongoose.connection.db.collection('ledger_transactions').find().toArray()]);
    for (const text of ['Rahul', 'Petrol', 'trip', 'example.test', '500.1', '50010', '$2']) assert.ok(!stored.includes(text), text);
  });

  await t.test('balances, dates and text are preserved', async () => {
    const { body } = await request('POST', '/api/auth/login', { email: `${a}@example.test`, password: 'secret1' });
    const { token, user } = body.data;
    assert.deepEqual([user.cashAmount, user.bankAmount], [300.3, 1000]);
    const { transactions } = (await request('GET', '/api/transactions', undefined, token)).body.data;
    assert.deepEqual(transactions.map((x) => [x.date, x.type, x.amount, x.category, x.subcategory, x.senderName, x.notes]), [
      ['2025-12-01', 'expense', 199.8, 'Petrol', 'Bike', '', 'trip'],
      ['2025-12-01', 'expense', 50, 'Other', '', '', ''], // 8 PM UTC on 30 Nov is 1 Dec in India
      ['2025-11-15', 'income', 500.1, '', '', 'Rahul', '']
    ].sort((x, y) => transactions.findIndex((z) => z.amount === x[2]) - transactions.findIndex((z) => z.amount === y[2])));
    const opening = await Account.findOne({ userId: wrong, systemKey: 'cash' });
    assert.equal(opening.openingBalancePaise, 100000); // 200 shown, 800 spent
  });

  await t.test('originals are untouched and a second run does nothing', async () => {
    assert.equal(await LegacyTransaction.countDocuments(), 4);
    const originals = await LegacyTransaction.find().lean();
    const byId = (records) => Object.fromEntries(records.map((r) => [r._id, r]));
    assert.deepEqual(byId(JSON.parse(JSON.stringify(originals))), byId(JSON.parse(before)[1]));
    assert.equal((await migrate({ apply: true })).plans.length, 0);
    assert.equal(await Transaction.countDocuments(), 4);
    assert.ok(await users().findOne({ _id: empty, ledgerVersion: 1 }));
  });
});

test('import records from before encryption are still recognised as duplicates', async () => {
  const u = await newUser();
  const file = 'Date,Narration,Debit,Credit\n03/11/2025,UPI-MADEUP STORE,250.00,\n';
  assert.equal((await u.upload({ file })).status, 201);
  // Put back what the version without encryption stored
  const sha = (text) => crypto.createHash('sha256').update(text).digest('hex');
  const imports = mongoose.connection.db.collection('imports');
  await imports.updateMany({ userId: u.id }, { $set: { fileHash: sha(file), fileName: 'statement.csv' } });
  await encryptDatabase();
  const again = (await u.upload({ file })).body.data.import;
  assert.ok(JSON.stringify((await u.call('GET', `/api/imports/${again._id}`)).body).includes('uploadedAt'));
});

test('one unreadable record stops the whole migration and is reported', async () => {
  const good = await oldUser(10, 0, []);
  const bad = await oldUser(0, 0, [{ type: 'expense', amount: 'lots', paymentType: 'cash', category: 'Other' }]);
  const { applied, blocked, plans } = await migrate({ apply: true });
  assert.deepEqual([applied, blocked], [false, true]);
  assert.match(plans.find((p) => p.userId.equals(bad)).problems[0].reason, /amountPaise/);
  assert.equal(await Account.countDocuments({ userId: { $in: [good, bad] } }), 0);
  assert.equal(await countUnmigratedUsers(), 2);
});
