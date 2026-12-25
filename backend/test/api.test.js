const test = require('node:test');
const assert = require('node:assert/strict');
const { useTestApp, baseUrl, request, newUser, PASSWORD } = require('./helpers/testApp');
const Transaction = require('../models/Transaction');

useTestApp();
const idOf = (res) => res.body.data.transaction._id;

test('income and expenses change the right balance and totals', async () => {
  const u = await newUser();
  await u.income(500);
  await u.income(1000, { paymentType: 'bank' });
  await u.expense(200);
  const d = await u.dashboard();
  assert.deepEqual([d.cashBalance, d.bankBalance, d.totalIncome, d.totalExpenses], [300, 1000, 1500, 200]);
});

test('deleting income that was already spent keeps records and balance in step', async () => {
  const u = await newUser();
  const income = await u.income(1000);
  await u.expense(800);
  const res = await u.call('DELETE', `/api/transactions/${idOf(income)}`);
  assert.equal(res.status, 200);
  assert.match(res.body.data.warning, /Cash balance is now below zero/);
  assert.equal((await u.dashboard()).cashBalance, -800);
  assert.equal((await u.list()).length, 1);
  const kept = await Transaction.findById(idOf(income));
  assert.ok(kept.deletedAt, 'hidden, not erased');
  assert.equal(kept.history[0].action, 'deleted');
});

test('lowering income that was already spent keeps records and balance in step', async () => {
  const u = await newUser();
  const income = await u.income(1000);
  await u.expense(800);
  assert.equal((await u.call('PUT', `/api/transactions/${idOf(income)}`, { amount: 100 })).status, 200);
  const d = await u.dashboard();
  assert.deepEqual([d.cashBalance, d.totalIncome], [-700, 100]);
});

test('20 incomes saved at the same moment are all counted', async () => {
  const u = await newUser();
  await Promise.all(Array.from({ length: 20 }, () => u.income(100)));
  assert.equal((await u.dashboard()).cashBalance, 2000);
});

test('an amount sent as text is added, not glued on', async () => {
  const u = await newUser();
  await u.income(500);
  await u.income('100');
  assert.equal((await u.dashboard()).cashBalance, 600);
});

test('0.10 + 0.20 is exactly 0.30', async () => {
  const u = await newUser();
  await u.income(0.1);
  await u.income(0.2);
  const d = await u.dashboard();
  assert.deepEqual([d.cashBalance, d.totalIncome], [0.3, 0.3]);
});

test('an old transaction stays in its own month, and empty months are zero', async () => {
  const u = await newUser();
  await u.income(2000, { date: '2025-11-10' });
  await u.expense(850, { date: '2025-11-30' });
  await u.expense(10, { date: '2025-12-01' });
  const nov = await u.dashboard('?month=11&year=2025');
  assert.deepEqual([nov.totalIncome, nov.totalExpenses, nov.categorySummary.Other], [2000, 850, 850]);
  const empty = await u.dashboard('?month=12&year=2026');
  assert.deepEqual([empty.totalIncome, empty.totalExpenses, empty.cashBalance], [0, 0, 1140]);
  assert.equal((await u.list('?year=2025')).length, 3);
  assert.equal((await u.list('?year=2026')).length, 0);
  assert.equal((await u.list('?month=11&year=2025'))[0].date, '2025-11-30');
});

test('editing can clear notes, repeats safely and records what changed', async () => {
  const u = await newUser();
  const id = idOf(await u.expense(10, { notes: 'hello', subcategory: 'x' }));
  await u.call('PUT', `/api/transactions/${id}`, { notes: '', subcategory: '' });
  const second = await u.call('PUT', `/api/transactions/${id}`, { amount: 12, paymentType: 'bank' });
  assert.equal(second.status, 200);
  assert.deepEqual([second.body.data.transaction.notes, second.body.data.transaction.subcategory], ['', '']);
  assert.deepEqual([second.body.data.cashAmount, second.body.data.bankAmount], [0, -12]);
  const { history } = await Transaction.findById(id);
  assert.deepEqual(history.map((h) => [h.action, h.before.notes, h.before.amountPaise]), [['updated', 'hello', 1000], ['updated', '', 1000]]);
});

test('two edits at the same moment never lose one silently', async () => {
  const u = await newUser();
  const id = idOf(await u.income(100));
  const results = await Promise.all([1, 2, 3, 4, 5].map((n) => u.call('PUT', `/api/transactions/${id}`, { amount: n })));
  const saved = results.filter((r) => r.status === 200).length;
  assert.ok(results.every((r) => r.status === 200 || r.status === 409));
  assert.equal((await Transaction.findById(id)).history.length, saved);
});

test('changing income to an expense needs a category', async () => {
  const u = await newUser();
  const id = idOf(await u.income(10));
  assert.equal((await u.call('PUT', `/api/transactions/${id}`, { type: 'expense' })).status, 400);
  assert.equal((await u.call('PUT', `/api/transactions/${id}`, { type: 'expense', category: 'Petrol' })).status, 200);
  assert.equal((await u.dashboard()).cashBalance, -10);
});

test('setting a balance uses the opening balance first, then a visible adjustment', async () => {
  const u = await newUser();
  assert.equal((await u.call('PUT', '/api/balance', { cashAmount: 100 })).status, 400);
  assert.equal((await u.call('PUT', '/api/balance', { cashAmount: 100, password: 'wrong' })).status, 401);
  await u.call('PUT', '/api/balance', { cashAmount: 5000, bankAmount: 100.5, password: PASSWORD });
  assert.equal((await u.list()).length, 0);
  await u.expense(1000);
  await u.call('PUT', '/api/balance', { cashAmount: 3900, bankAmount: 100.5, password: PASSWORD });
  const d = await u.dashboard();
  assert.deepEqual([d.cashBalance, d.bankBalance, d.totalExpenses, d.totalIncome], [3900, 100.5, 1000, 0]);
  const adjustments = (await u.list()).filter((t) => t.type === 'adjustment');
  assert.deepEqual(adjustments.map((t) => [t.amount, t.direction]), [[100, 'out']]);
});

test('breakdown groups by payment type and subcategory', async () => {
  const u = await newUser();
  await u.expense(30, { category: 'Petrol', subcategory: 'Bike' });
  await u.expense(20, { category: 'Petrol', subcategory: 'Bike' });
  await u.expense(70, { category: 'Petrol', paymentType: 'bank' });
  const { data } = (await u.call('GET', '/api/breakdown/Petrol?year=2026')).body;
  assert.equal(data.total, 120);
  assert.deepEqual(data.byPaymentType.cash, { total: 50, subcategories: [{ name: 'Bike', amount: 50 }] });
  assert.deepEqual(data.byPaymentType.bank, { total: 70, subcategories: [{ name: '(Uncategorized)', amount: 70 }] });
});

test('one user can never see or change another user\'s data', async () => {
  const [a, b] = [await newUser(), await newUser()];
  const id = idOf(await a.income(500));
  for (const [method, body] of [['GET'], ['PUT', { amount: 1 }], ['DELETE']]) {
    assert.equal((await b.call(method, `/api/transactions/${id}`, body)).status, 404);
  }
  assert.equal((await b.list()).length, 0);
  assert.deepEqual([(await b.dashboard()).cashBalance, (await a.dashboard()).cashBalance], [0, 500]);
  assert.equal((await request('GET', '/api/transactions')).status, 401);
});

test('bad input gets a clear 400 or 404 and saves nothing', async () => {
  const u = await newUser();
  for (const extra of [{ date: 'garbage' }, { date: undefined }, { date: '2025-02-30' }, { notes: { $gt: '' } }, { notes: 'x'.repeat(1001) }, { senderName: ' ' }, { paymentType: 'gold' }]) {
    assert.equal((await u.income(5, extra)).status, 400, JSON.stringify(extra));
  }
  assert.equal((await u.income('abc')).status, 400);
  assert.equal((await u.call('GET', '/api/transactions/abc')).status, 404);
  assert.equal((await u.call('POST', '/api/transactions', '{broken')).status, 400);
  assert.equal((await request('POST', '/api/auth/login', { email: { $ne: 1 }, password: 'x' })).status, 400);
  assert.equal((await u.list()).length, 0);
});

test('profile shows computed balances, and deleting an account removes only its data', async () => {
  const [a, b] = [await newUser(), await newUser()];
  await a.income(50);
  await b.income(70);
  const { user } = (await a.call('GET', '/api/profile')).body.data;
  assert.equal(user.cashAmount, 50);
  assert.equal(user.password, undefined);
  assert.equal((await a.call('PUT', '/api/profile', { name: 'New' })).body.data.user.name, 'New');
  assert.equal((await request('POST', '/api/auth/login', { email: a.email, password: PASSWORD })).status, 200);
  assert.equal((await a.call('DELETE', '/api/profile')).status, 200);
  assert.equal(await Transaction.countDocuments({ userId: a.id }), 0);
  assert.equal((await b.dashboard()).cashBalance, 70);
});

test('other websites cannot read answers, and nothing is kept in a cache', async () => {
  const res = await fetch(baseUrl() + '/api/dashboard', { headers: { Origin: 'https://other.example' } });
  assert.equal(res.status, 401);
  assert.equal(res.headers.get('access-control-allow-origin'), null);
  assert.equal(res.headers.get('cache-control'), 'no-store');
});

test('guessing passwords is stopped after 20 wrong tries', async () => {
  const email = 'nobody@example.test';
  const tries = [];
  for (let i = 0; i < 21; i++) tries.push((await request('POST', '/api/auth/login', { email, password: 'wrong' + i })).status);
  assert.deepEqual([tries[0], tries.at(-1)], [401, 429]); // earlier tests may have used a few tries
});
