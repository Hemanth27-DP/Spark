const test = require('node:test');
const assert = require('node:assert/strict');
const { useTestApp, newUser } = require('./helpers/testApp');
const { answer } = require('../services/questionService');
const { getHistory } = require('../services/historyService');
const { parseQuestion } = require('../services/questionParser');
const { PRESETS, month, year, range, previous } = require('../utils/periods');
const { today, addDays } = require('../utils/dates');

useTestApp();
const TODAY = '2026-12-25'; // a Friday
const reads = (question, people = [], categories = ['Food & Dining', 'Food Delivery', 'Transportation', 'Shopping']) => parseQuestion(question, { people, categories }, TODAY);
const periodOf = (question) => reads(question).periods.map((p) => p.label).join(' | ');

/** Two Novembers, two people whose names look alike, a refund, a transfer and an investment. */
async function withRecords() {
  const u = await newUser();
  const add = async (type, amount, date, extra = {}) => {
    const res = await u.call('POST', '/api/transactions', { kind: type, amount, date, category: '', paymentType: 'bank', ...extra });
    assert.equal(res.status, 201, res.body.message);
    return res.body.data.transaction;
  };
  const FOOD = { category: 'Food & Dining', subcategory: 'Food Delivery', counterparty: 'Swiggy' };
  await add('expense', 850.5, '2025-11-15', { ...FOOD, paymentMethod: 'upi' });
  await add('expense', 2000, '2025-11-30', { category: 'Shopping', counterparty: 'Rahul K' });
  await add('expense', 300, '2025-12-01', { category: 'Transportation', counterparty: 'Metro' });
  await add('income', 5000, '2025-11-01', { category: 'Salary', counterparty: 'Acme' });
  await add('expense', 400, '2026-11-10', { ...FOOD });
  await add('refund', 100, '2026-11-12', { ...FOOD });
  await add('expense', 1000, '2026-11-20', { category: 'Shopping', counterparty: 'Rahul Sharma', paymentType: 'cash' });
  await add('income', 700, '2026-11-21', { counterparty: 'Rahul K' });
  await add('investment', 5000, '2026-10-05', { counterparty: 'Index fund' });
  await add('income', 9000, '2026-10-01', { category: 'Salary', counterparty: 'Acme' });
  const accounts = await u.accounts();
  const Transaction = require('../models/Transaction');
  // Only an import can leave spending without a category
  const rahul = (await Transaction.find({ userId: u.id })).find((tx) => tx.counterparty === 'Rahul Sharma');
  await Transaction.updateOne({ _id: rahul._id }, { $set: { category: '' } });
  const [cash, bank] = [accounts.find((a) => a.type === 'cash'), accounts.find((a) => a.type !== 'cash')];
  await add('transfer', 3000, '2026-11-05', { accountId: bank._id, toAccountId: cash._id });
  const userId = u.id;
  return { u, userId, ask: (q) => answer(userId, q, TODAY), report: (period, filters = {}) => getHistory(userId, period, filters, TODAY) };
}

test('periods: weeks start on Monday, months and years follow the calendar', () => {
  const show = (name, t = TODAY) => { const p = PRESETS[name](t); return [p.from, p.before]; };
  assert.deepEqual(show('this-week'), ['2026-12-21', '2026-12-28']);
  assert.deepEqual(show('last-week', '2026-12-20'), ['2026-12-07', '2026-12-14']);
  assert.deepEqual(show('last-month', '2026-03-31'), ['2026-02-01', '2026-03-01']);
  assert.deepEqual(show('last-month', '2026-01-10'), ['2025-12-01', '2026-01-01']);
  assert.deepEqual(show('last-year'), ['2025-01-01', '2026-01-01']);
});

test('a running period is compared with the same number of days', () => {
  assert.equal(previous(month(2026, 12), TODAY).label, '1 Nov 2026 to 25 Nov 2026');
  assert.equal(previous(month(2026, 11), TODAY).label, 'October 2026');
  assert.equal(previous(month(2026, 3), '2026-03-31').label, 'February 2026');
  assert.equal(previous(range('2026-01-05', '2026-02-05'), TODAY), null);
});

test('questions: the period is read the way people say it', () => {
  const cases = {
    'spent last november': 'November 2026', 'spent last december': 'December 2025', 'spent in december': 'December 2026',
    'who much i spend on last year november': 'November 2025', 'spent november last year': 'November 2025', 'spent in Nov 2025': 'November 2025',
    'spent on 15 November 2025': '15 Nov 2025', 'spent on 15/11/2025': '15 Nov 2025', 'spent in 2025': '2025', 'spent this month': 'December 2026',
    'spent from october to december 2025': '1 Oct 2025 to 31 Dec 2025', 'spent between 1 nov 2025 and 15 nov 2025': '1 Nov 2025 to 15 Nov 2025',
    'spent in the last 7 days': '19 Dec 2026 to 25 Dec 2026', 'spent yesterday': '24 Dec 2026', 'may I see what I spent in may': 'May 2026'
  };
  for (const [question, label] of Object.entries(cases)) assert.equal(periodOf(question), label, question);
});

test('questions: a word that is not known is reported, not ignored', () => {
  assert.deepEqual(reads('How much did I spend on Zomato last month?').unknown, ['zomato']);
  assert.equal(reads('How much did I spend on food delivery?').category, 'Food Delivery');
  assert.deepEqual(reads('all transactions above ₹1,000').limits, { minPaise: 100001 });
  assert.deepEqual(reads('transactions between 500 and 2k').limits, { minPaise: 50000, maxPaise: 200000 });
});

test('the sample questions are answered from saved records', async () => {
  const { ask } = await withRecords();
  const says = async (question, pattern, period) => {
    const result = await ask(question);
    assert.equal(result.understood, true, question);
    assert.match(result.answer, pattern, question);
    if (period) assert.equal(result.period, period, question);
    return result;
  };
  await says('How much did I spend last November?', /You spent ₹1,300 in November 2026/, 'November 2026');
  await says('How much did I spend in November 2025?', /₹2,850\.50 in November 2025/);
  await says('How much money did I receive last year November?', /You received ₹5,000 in November 2025/);
  await says('How much did I spend on transportation last year?', /You paid ₹300 on Transportation in 2025/);
  await says('Show payments made to Swiggy in 2025', /You paid ₹850\.50 to Swiggy in 2025/);
  await says('How much did I pay Swiggy last month?', /₹400 .*₹100 came back as refunds/);
  await says('How much did I save in October?', /You saved ₹9,000 in October 2026/);
  await says('Which person received the most money from me?', /^Index fund received the most/);
  await says('What was my total income and expense in 2025?', /In 2025, you received ₹5,000 and spent ₹3,150\.50/);
  await says('What did I spend the most money on last month?', /Most of it has no category yet: ₹1,000 .* Food & Dining is highest with ₹300/);
  await says('Compare November 2025 with November 2026', /₹1,550\.50 less \(54%\) in November 2026 than in November 2025/);
  const above = await says('Show all transactions above ₹1,000', /^5 transactions above ₹1,000 in all your records/, 'All time');
  assert.equal(above.count, 5);
});

test('people with similar names are shown separately, never added up', async () => {
  const { ask } = await withRecords();
  const spent = await ask('How much did I spend on Rahul?');
  assert.match(spent.answer, /2 different names match/);
  assert.deepEqual(spent.details.map((d) => [d.label, d.amount]).sort(), [['Paid to Rahul K', 2000], ['Paid to Rahul Sharma', 1000]]);
  assert.match((await ask('How much money did Rahul K send me?')).answer, /Rahul K sent you ₹700/);
});

test('questions that are not understood give examples instead of a number', async () => {
  const { ask } = await withRecords();
  for (const question of ['How much did I spend on Zomato?', 'hello', 'what is the weather']) {
    const result = await ask(question);
    assert.equal(result.understood, false, question);
    assert.ok(result.examples.length);
  }
});

test('the report: transfers never count, refunds lower spending, investments are kept apart', async () => {
  const { report } = await withRecords();
  const november = await report(month(2026, 11));
  assert.deepEqual([november.totals.income, november.totals.spending, november.totals.saved], [70000, 130000, -60000]);
  assert.deepEqual(november.categories.map((c) => [c.key, c.amount]), [['Needs Review', 100000], ['Food & Dining', 30000]]);
  assert.deepEqual(november.methods.map((m) => [m.key, m.amount]), [['cash', 100000], ['unknown', 30000]]);
  assert.equal(november.days.length, 30);
  assert.equal(november.previous.label, 'October 2026');
  const all = await report(year(2026));
  assert.equal(all.totals.invested, 500000);
  assert.deepEqual(all.years.map((y) => [y.label, y.spending]), [['2025', 315050], ['2026', 130000]]);
});

test('a chart and the transactions it opens always agree', async () => {
  const { u } = await withRecords();
  const get = async (path) => (await u.call('GET', path)).body.data;
  const report = await get('/api/history?from=2025-11-01&to=2026-11-30');
  for (const c of report.categories) {
    const { transactions } = await get(`/api/transactions?${new URLSearchParams({ from: '2025-11-01', to: '2026-11-30', category: c.key, report: 'spending' })}`);
    const total = transactions.reduce((t, x) => t + Math.round((x.direction === 'in' ? -x.amount : x.amount) * 100), 0) / 100;
    assert.equal(total, c.amount, c.key);
    assert.equal(transactions.length, c.count);
  }
  const rahul = report.paidTo.find((p) => p.name === 'Rahul K');
  const list = await get(`/api/transactions?${new URLSearchParams({ preset: 'all', who: rahul.key, side: 'out' })}`);
  assert.deepEqual([list.transactions.length, list.who], [1, 'Rahul K']);
});

test('a payment just before midnight belongs to its own day and month', async () => {
  const u = await newUser();
  await u.expense(10, { date: '2025-11-30', time: '23:59' });
  await u.expense(20, { date: '2025-12-01', time: '00:01' });
  const spent = async (q) => (await u.call('GET', `/api/history?${q}`)).body.data.totals.spending;
  assert.deepEqual([await spent('month=11&year=2025'), await spent('month=12&year=2025')], [10, 20]);
});

test('filters are checked, and presets follow today', async () => {
  const u = await newUser();
  await u.expense(5, { date: today() });
  await u.expense(7, { date: addDays(today(), -1) });
  const spent = async (q) => (await u.call('GET', `/api/history?${q}`)).body.data.totals.spending;
  assert.deepEqual([await spent('preset=today'), await spent('preset=yesterday'), await spent('preset=all')], [5, 7, 12]);
  for (const bad of ['preset=never', 'from=2025-13-01&to=2025-12-01', 'from=2025-12-02&to=2025-12-01', 'month=5', 'method=gold', 'min=abc']) {
    assert.equal((await u.call('GET', `/api/history?${bad}`)).status, 400, bad);
  }
});

test('history and questions never include another user', async () => {
  const { u } = await withRecords();
  const other = await newUser();
  assert.equal((await other.call('GET', '/api/history?preset=all')).body.data.totals.count, 0);
  const mine = await u.call('POST', '/api/ask', { question: 'How much did I pay Swiggy in 2025?' });
  assert.match(mine.body.data.answer, /850\.50/);
  const theirs = await other.call('POST', '/api/ask', { question: 'How much did I pay Swiggy in 2025?' });
  assert.equal(theirs.body.data.understood, false);
});

test('all time ends at the newest record, so an old statement shows its own months', async () => {
  const u = await newUser();
  for (const [kind, amount, date] of [['expense', 250, '2023-04-05'], ['income', 9000, '2023-06-17']]) {
    const res = await u.call('POST', '/api/transactions', { kind, amount, date, category: kind === 'income' ? 'Salary' : 'Shopping', counterparty: 'Acme', paymentType: 'bank' });
    assert.equal(res.status, 201, res.body.message);
  }
  const { months } = await getHistory(u.id, { from: null, before: null, label: 'All time' }, {}, TODAY);
  assert.equal(months.length, 3);
  assert.deepEqual([months[0].spending, months[1].spending, months[2].income], [25000, 0, 900000]); // paise
});
