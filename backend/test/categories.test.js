const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { useTestApp, newUser } = require('./helpers/testApp');
const { csv } = require('./helpers/files');
const Transaction = require('../models/Transaction');

useTestApp();
const importAt = (res, rest = '') => `/api/imports/${res.body.data.import._id}${rest}`;
const names = (list) => list.map((c) => c.name);

test('a screenshot of an old payment is confirmed, named, and saved under its own month', async () => {
  const u = await newUser();
  const up = await u.upload({ file: fs.readFileSync(path.join(__dirname, 'fixtures/receipt-paid.png')), name: 'pay.png' });
  const [row] = up.body.data.rows;
  assert.equal(row.questions[0].text, 'Is ₹850 to Rahul Kumar on 15 Nov 2025 right? Compare it with your picture.');
  assert.equal((await u.call('POST', importAt(up, '/save'))).body.data.saved, 0, 'not saved before the user confirms');
  await u.call('PUT', importAt(up, '/rows'), { rowIds: [row._id], confirm: ['picture'], change: { counterparty: 'Rahul', category: 'Food & Dining', subcategory: 'Restaurant' } });
  assert.equal((await u.call('POST', importAt(up, '/save'))).body.data.saved, 1);
  const november = await u.dashboard('?month=11&year=2025');
  assert.deepEqual([november.totalExpenses, november.categorySummary], [850, { 'Food & Dining': 850 }]);
});

test('the bank statement for the same payment is recognised by its reference', async () => {
  const u = await newUser();
  const shot = await u.upload({ file: fs.readFileSync(path.join(__dirname, 'fixtures/receipt-paid.png')), name: 'pay.png' });
  await u.call('PUT', importAt(shot, '/rows'), { rowIds: [shot.body.data.rows[0]._id], confirm: ['picture'] });
  await u.call('POST', importAt(shot, '/save'));
  // The bank posts it two days later
  const bank = await u.upload({ file: csv('Date,Details,Ref,Debit,Balance', '17/11/2025,UPI-RAHUL KUMAR,000532112345678,850,100') });
  assert.match(bank.body.data.rows[0].questions[0].text, /same reference number/);
});

test('built-in lists plus your own names, private to you', async () => {
  const [u, other] = [await newUser(), await newUser()];
  assert.equal((await u.call('POST', '/api/categories', { type: 'expense', name: 'Pets' })).status, 201);
  assert.equal((await u.call('POST', '/api/categories', { type: 'expense', parent: 'Pets', name: 'Vet' })).status, 201);
  assert.equal((await u.call('POST', '/api/categories', { type: 'expense', name: 'PETS' })).status, 409);
  assert.equal((await u.call('POST', '/api/categories', { type: 'expense', name: 'needs review' })).status, 409);
  assert.equal((await u.call('POST', '/api/categories', { type: 'expense', parent: 'Nope', name: 'x' })).status, 404);
  const mine = (await u.call('GET', '/api/categories')).body.data;
  assert.deepEqual(names(mine.expense.at(-1).subcategories), ['Vet']);
  assert.ok(names(mine.income).includes('Salary'));
  assert.equal(names((await other.call('GET', '/api/categories')).body.data.expense).includes('Pets'), false);
  assert.equal((await other.expense(5, { category: 'Pets' })).status, 400);
  assert.equal((await other.call('DELETE', `/api/categories/${mine.expense.at(-1)._id}`)).status, 404);
});

test('a category in use cannot be removed until its transactions are moved', async () => {
  const u = await newUser();
  const { category } = (await u.call('POST', '/api/categories', { type: 'expense', name: 'Pets' })).body.data;
  await u.expense(5, { category: 'Pets' });
  assert.equal((await u.call('DELETE', `/api/categories/${category._id}`)).status, 409);
  const moved = await u.call('POST', '/api/categories/move', { type: 'expense', from: { category: 'Pets' }, to: { category: 'Shopping' } });
  assert.equal(moved.body.data.moved, 1);
  assert.equal((await u.call('DELETE', `/api/categories/${category._id}`)).status, 200);
});

test('old names stay on old records, and moving them keeps amounts, dates and history', async () => {
  const u = await newUser();
  await u.expense(120, { category: 'Petrol', subcategory: 'Bike', date: '2025-11-15' });
  assert.deepEqual((await u.call('GET', '/api/categories')).body.data.old, [{ name: 'Petrol', count: 1 }]);
  await u.call('POST', '/api/categories/move', { type: 'expense', from: { category: 'Petrol' }, to: { category: 'Transportation', subcategory: 'Fuel' } });
  const [tx] = await u.list();
  assert.deepEqual([tx.category, tx.subcategory, tx.amount, tx.date], ['Transportation', 'Fuel', 120, '2025-11-15']);
  assert.equal((await Transaction.findById(tx._id)).history[0].before.category, 'Petrol');
  assert.deepEqual((await u.call('GET', '/api/categories')).body.data.old, []);
});

test('income has its own list, and a wrong pairing is refused or cleared', async () => {
  const u = await newUser();
  assert.equal((await u.income(100, { category: 'Salary' })).status, 201);
  assert.equal((await u.income(100, { category: 'Shopping' })).status, 400);
  assert.equal((await u.expense(100, { category: 'Salary' })).status, 400);
  const up = await u.upload({ file: csv('Date,Details,Debit', '15/11/2025,DMART,100') });
  const [row] = up.body.data.rows;
  const put = (body) => u.call('PUT', importAt(up, '/rows'), { rowIds: [row._id], ...body });
  assert.equal((await put({ change: { category: 'Shopping' } })).body.data.rows[0].category, 'Shopping');
  assert.equal((await put({ change: { side: 'in' } })).body.data.rows[0].category, '');
  assert.equal((await put({ change: { category: 'Shopping' } })).status, 400);
});
