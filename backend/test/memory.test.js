const test = require('node:test');
const assert = require('node:assert/strict');
const { useTestApp, newUser } = require('./helpers/testApp');
const { csv } = require('./helpers/files');
const { today, addDays } = require('../utils/dates');

useTestApp();

const HEAD = 'Date,Narration,Ref,Withdrawal,Deposit';
const pay = (date, name, upi, ref, out = '100', into = '') => `${date},UPI-${name}-${upi}-HDFC0000001-${ref}-PAY,${ref},${out},${into}`;
const statement = (...rows) => csv(HEAD, ...rows);
const at = (up, path = '') => `/api/imports/${up.body.data.import._id}${path}`;
const put = (u, up, rows, body) => u.call('PUT', at(up, '/rows'), { rowIds: rows.map((r) => r._id), ...body });
const save = (u, up) => u.call('POST', at(up, '/save'), {});
const memory = async (u) => (await u.call('GET', '/api/memory')).body.data;
const codes = (row) => row.questions.map((q) => q.code.split(':')[0]);
const FOOD = { counterparty: 'Asha', category: 'Food & Dining', subcategory: 'Groceries' };

/** One import in which the user names ASHA V and asks for it to be remembered. */
async function knowsAsha() {
  const u = await newUser();
  const up = await u.upload({ file: statement(pay('15/11/2024', 'ASHA V', 'asha.v@okaxis', '426284705201')) });
  await put(u, up, up.body.data.rows, { change: FOOD, remember: true });
  assert.equal((await save(u, up)).body.data.saved, 1);
  return u;
}

test('a remembered UPI ID is suggested next time, with the bank text kept beside it', async () => {
  const u = await knowsAsha();
  const up = await u.upload({ file: statement(pay('16/12/2024', 'ASHA V', 'asha.v@okaxis', '426284705202')) });
  const [row] = up.body.data.rows;
  assert.deepEqual([row.counterparty, row.category, row.subcategory, row.remembered, row.status], ['Asha', 'Food & Dining', 'Groceries', 'person', 'ready']);
  assert.match(row.narration, /^UPI-ASHA V-/);
  assert.equal((await u.list()).length, 1, 'a suggestion is not saved by itself');
  await save(u, up);
  assert.equal((await memory(u)).people[0].count, 2);
});

test('nothing is remembered unless the user asked', async () => {
  const u = await newUser();
  const up = await u.upload({ file: statement(pay('15/11/2024', 'ASHA V', 'asha.v@okaxis', '426284705201')) });
  await put(u, up, up.body.data.rows, { change: FOOD });
  await save(u, up);
  assert.deepEqual((await memory(u)).people, []);
});

test('nothing is remembered from an import that was never saved', async () => {
  const u = await newUser();
  const up = await u.upload({ file: statement(pay('15/11/2024', 'ASHA V', 'asha.v@okaxis', '426284705201')) });
  await put(u, up, up.body.data.rows, { change: FOOD, remember: true });
  assert.deepEqual((await memory(u)).people, []);
});

test('the same name with a new UPI ID is asked about, never joined by itself', async () => {
  const u = await knowsAsha();
  const up = await u.upload({ file: statement(pay('16/12/2024', 'ASHA V', 'asha77@oksbi', '426284705203')) });
  const [row] = up.body.data.rows;
  assert.deepEqual([codes(row), row.category], [['samePerson'], '']);
  assert.match(row.questions[0].text, /You already know Asha \(asha\.v@okaxis\)/);

  const same = await put(u, up, [row], { personId: row.personMatch.personId, remember: true });
  assert.deepEqual([same.body.data.rows[0].counterparty, same.body.data.rows[0].category, same.body.data.rows[0].status], ['Asha', 'Food & Dining', 'ready']);
  await save(u, up);
  const { people } = await memory(u);
  assert.equal(people.length, 1);
  assert.ok(people[0].keys.includes('upi:asha.v@okaxis') && people[0].keys.includes('upi:asha77@oksbi'));
});

test('someone else with the same name stays a separate person', async () => {
  const u = await knowsAsha();
  const up = await u.upload({ file: statement(pay('16/12/2024', 'ASHA V', 'asha77@oksbi', '426284705203')) });
  const [row] = up.body.data.rows;
  await put(u, up, [row], { confirm: [row.questions[0].code], change: { counterparty: 'Asha (office)', category: 'Shopping' }, remember: true });
  await save(u, up);
  assert.deepEqual((await memory(u)).people.map((p) => [p.name, p.count]), [['Asha', 1], ['Asha (office)', 1]]);

  const later = await u.upload({ file: statement(pay('17/12/2024', 'ASHA V', 'asha77@oksbi', '426284705204'), pay('18/12/2024', 'ASHA V', 'asha.v@okaxis', '426284705205')) });
  assert.deepEqual(later.body.data.rows.map((r) => r.counterparty), ['Asha (office)', 'Asha']);

  // Without a UPI ID the name fits both, so it is asked, one person at a time
  const bare = await u.upload({ file: statement('19/12/2024,IMPS-426284705209-ASHA V-HDFC-XX11,R1000009,100,') });
  const [open] = bare.body.data.rows;
  assert.deepEqual([open.counterparty, codes(open), open.remembered], ['ASHA V', ['samePerson'], null]);
  const next = await put(u, bare, [open], { confirm: [open.questions[0].code] });
  assert.deepEqual(codes(next.body.data.rows[0]), ['samePerson']);
  assert.notEqual(next.body.data.rows[0].questions[0].code, open.questions[0].code);
});

test('two UPI IDs with one name in the same file: the second is held back with a question', async () => {
  const u = await newUser();
  const up = await u.upload({ file: statement(pay('15/11/2024', 'RAVI M', 'ravi1@ybl', '426284705201'), pay('16/11/2024', 'RAVI M', 'ravi2@ybl', '426284705202')) });
  await put(u, up, up.body.data.rows, { change: { category: 'Shopping' }, remember: true });
  const { saved, held, rows } = (await save(u, up)).body.data;
  assert.deepEqual([saved, held], [1, 1]);
  assert.deepEqual(codes(rows.find((r) => r.status === 'needs_review')), ['samePerson']);
  assert.equal((await memory(u)).people.length, 1);
});

test('one-time edits do not change what is remembered; asking to remember does', async () => {
  const u = await knowsAsha();
  const once = await u.upload({ file: statement(pay('16/12/2024', 'ASHA V', 'asha.v@okaxis', '426284705202')) });
  await put(u, once, once.body.data.rows, { change: { category: 'Shopping' }, remember: false });
  await save(u, once);
  assert.equal((await memory(u)).people[0].expenseCategory, 'Food & Dining');

  const again = await u.upload({ file: statement(pay('17/12/2024', 'ASHA V', 'asha.v@okaxis', '426284705206')) });
  await put(u, again, again.body.data.rows, { change: { category: 'Shopping' }, remember: true });
  await save(u, again);
  assert.equal((await memory(u)).people[0].expenseCategory, 'Shopping');
});

test('usual categories for paying someone and being paid by them are separate', async () => {
  const u = await knowsAsha();
  const up = await u.upload({ file: statement(pay('16/12/2024', 'ASHA V', 'asha.v@okaxis', '426284705202', '', '500')) });
  assert.deepEqual([up.body.data.rows[0].counterparty, up.body.data.rows[0].category], ['Asha', '']);
});

test('people can be corrected, joined and forgotten, and transactions stay', async () => {
  const u = await knowsAsha();
  const up = await u.upload({ file: statement(pay('16/12/2024', 'KIRAN', 'kiran@ybl', '426284705207')) });
  await put(u, up, up.body.data.rows, { change: { category: 'Shopping' }, remember: true });
  await save(u, up);
  const [asha, kiran] = (await memory(u)).people;
  assert.equal((await u.call('PUT', `/api/memory/people/${asha._id}`, { name: 'Asha Varma', expenseCategory: 'Not a category' })).status, 400);
  assert.equal((await u.call('PUT', `/api/memory/people/${asha._id}`, { name: 'Asha Varma' })).status, 200);
  assert.equal((await u.call('POST', `/api/memory/people/${asha._id}/join`, { otherId: kiran._id })).status, 200);
  const joined = (await memory(u)).people;
  assert.deepEqual([joined.length, joined[0].name, joined[0].count], [1, 'Asha Varma', 2]);
  await u.call('DELETE', `/api/memory/people/${asha._id}`);
  assert.deepEqual([(await memory(u)).people.length, (await u.list()).length], [0, 2]);
});

test('a rule fills in new imports only, and only on its own side', async () => {
  const u = await newUser();
  assert.equal((await u.call('POST', '/api/memory/rules', { contains: 'AIRTEL', side: 'out', counterparty: 'Airtel', category: 'Housing & Utilities' })).status, 201);
  assert.equal((await u.call('POST', '/api/memory/rules', { contains: 'airtel', side: 'out', counterparty: 'X' })).status, 409);
  const up = await u.upload({ file: statement('15/11/2024,ACH D AIRTEL POSTPAID 991,R1000001,499,', '16/11/2024,ACH C AIRTEL CASH 992,R1000002,,20') });
  assert.deepEqual(up.body.data.rows.map((r) => [r.remembered, r.category]), [['rule', 'Housing & Utilities'], [null, '']]);
});

test('regular payments are found from saved records', async () => {
  const u = await newUser();
  for (const back of [92, 61, 31, 1]) await u.expense(499, { date: addDays(today(), -back), counterparty: 'Netfilms' });
  await u.expense(300, { date: addDays(today(), -5), counterparty: 'One-off' });
  const { regular } = await memory(u);
  assert.deepEqual(regular.map((r) => [r.name, r.every, r.usual, r.count]), [['Netfilms', 'monthly', 499, 4]]);
});

test('one user can never see or use another user\'s memory', async () => {
  const a = await knowsAsha();
  const b = await newUser();
  const [asha] = (await memory(a)).people;
  assert.deepEqual((await memory(b)).people, []);
  assert.equal((await b.call('PUT', `/api/memory/people/${asha._id}`, { name: 'x' })).status, 404);
  assert.equal((await b.call('DELETE', `/api/memory/people/${asha._id}`)).status, 404);
  const up = await b.upload({ file: statement(pay('16/12/2024', 'ASHA V', 'asha.v@okaxis', '426284705202')) });
  assert.deepEqual([up.body.data.rows[0].counterparty, up.body.data.rows[0].category], ['ASHA V', '']);
  assert.equal((await put(b, up, up.body.data.rows, { personId: asha._id })).status, 404);
});
