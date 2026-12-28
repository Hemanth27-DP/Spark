const test = require('node:test');
const assert = require('node:assert/strict');
const { useTestApp, newUser } = require('./helpers/testApp');
const { csv } = require('./helpers/files');
const Transaction = require('../models/Transaction');
const ImportRow = require('../models/ImportRow');
const { today } = require('../utils/dates');

useTestApp();

const NOVEMBER = csv(
  'Date,Description,Ref,Withdrawal,Deposit,Balance',
  '05/11/2025,UPI/DR/532112345601/RAHUL K/HDFC/rahul@okhdf,532112345601,500.00,,9500.00',
  '10/11/2025,NEFT-ACME LTD-PAY,ACME25111000001,,2000.00,11500.00',
  '15/11/2025,UPI/DR/532112345602/SWIGGY/YESB/swiggy@ybl,532112345602,850.00,,10650.00'
);
const importAt = (res, path = '') => `/api/imports/${res.body.data.import._id}${path}`;
const byStatus = (res, status) => res.body.data.rows.filter((r) => r.status === status);
const codes = (row) => row.questions.map((q) => q.code.split(':')[0]);
const change = (u, res, row, body) => u.call('PUT', importAt(res, '/rows'), { rowIds: [row._id], ...body });

test('an old statement is saved under its own dates, never under today', async () => {
  const u = await newUser();
  const up = await u.upload({ file: NOVEMBER, name: 'nov.csv' });
  assert.equal(up.status, 201);
  assert.equal((await u.list()).length, 0, 'nothing is saved before approval');

  const saved = await u.call('POST', importAt(up, '/save'));
  assert.equal(saved.body.data.saved, 3);
  const november = await u.dashboard('?month=11&year=2025');
  assert.deepEqual([november.totalIncome, november.totalExpenses], [2000, 1350]);
  const [y, m] = today().split('-');
  const now = await u.dashboard(`?month=${Number(m)}&year=${y}`);
  assert.deepEqual([now.totalIncome, now.totalExpenses], [0, 0]);

  const [tx] = (await u.list()).filter((t) => t.amount === 850);
  assert.deepEqual([tx.date, tx.source, tx.counterparty, tx.originalNarration], ['2025-11-15', 'import', 'SWIGGY', 'UPI/DR/532112345602/SWIGGY/YESB/swiggy@ybl']);
  assert.equal(tx.importedAt.slice(0, 4), String(new Date().getUTCFullYear()));
  assert.equal(november.categorySummary['Needs Review'], 1350, 'no category is invented');
});

test('the same statement twice adds nothing', async () => {
  const u = await newUser();
  const first = await u.upload({ file: NOVEMBER });
  await u.call('POST', importAt(first, '/save'));
  const second = await u.upload({ file: NOVEMBER });
  assert.ok(second.body.data.earlierUpload);
  assert.deepEqual(second.body.data.rows.map(codes), [['duplicate'], ['duplicate'], ['duplicate']]);
  assert.match(second.body.data.rows[0].questions[0].text, /This transaction may already exist/);
  assert.equal((await u.call('POST', importAt(second, '/save'))).body.data.saved, 0);
  assert.equal((await u.list()).length, 3);
});

test('the same statement uploaded twice before saving is still saved once', async () => {
  const u = await newUser();
  const [a, b] = await Promise.all([u.upload({ file: NOVEMBER }), u.upload({ file: NOVEMBER })]);
  await Promise.all([u.call('POST', importAt(a, '/save')), u.call('POST', importAt(b, '/save'))]);
  assert.equal((await u.list()).length, 3);
});

test('pressing save several times at once saves each transaction once', async () => {
  const u = await newUser();
  const up = await u.upload({ file: NOVEMBER });
  const results = await Promise.all(Array.from({ length: 5 }, () => u.call('POST', importAt(up, '/save'))));
  assert.ok(results.every((r) => r.status === 200 || r.status === 409));
  assert.equal((await u.list()).length, 3);
  assert.equal((await u.dashboard()).bankBalance, 650);
});

test('a save that was interrupted half way finishes without a second copy', async () => {
  const u = await newUser();
  const up = await u.upload({ file: NOVEMBER });
  await u.call('POST', importAt(up, '/save'));
  // As if the server stopped after the money was recorded but before the row was marked
  await ImportRow.updateMany({ userId: u.id }, { $set: { status: 'saving' } });
  await u.call('POST', importAt(up, '/save'));
  assert.equal(await Transaction.countDocuments({ userId: u.id }), 3);
  assert.equal(await ImportRow.countDocuments({ userId: u.id, status: 'saved' }), 3);
});

test('a payment typed by hand is found when the statement arrives, and can be kept or skipped', async () => {
  const u = await newUser();
  await u.expense(850, { date: '2025-11-15', paymentType: 'bank' });
  const up = await u.upload({ file: NOVEMBER });
  const [row] = byStatus(up, 'needs_review');
  assert.equal(row.amount, 850);
  assert.match(row.questions[0].text, /date and amount are the same/);
  const kept = await change(u, up, row, { confirm: [row.questions[0].code] });
  assert.equal(byStatus(kept, 'ready').length, 3);
  await change(u, up, row, { skip: true });
  await u.call('POST', importAt(up, '/save'));
  assert.equal((await u.dashboard()).totalExpenses, 1350);
  const history = (await u.call('GET', '/api/imports')).body.data.imports[0];
  assert.deepEqual([history.detected, history.counts.saved, history.counts.skipped, history.counts.needs_review], [3, 2, 1, 0]);
});

test('two different UPI payments of the same amount on one day are not called duplicates', async () => {
  const u = await newUser();
  const day = (ref) => csv('Date,Description,Ref,Debit', `15/11/2025,UPI-TEA,${ref},20`);
  await u.call('POST', importAt(await u.upload({ file: day('532112345601') }), '/save'));
  assert.equal(byStatus(await u.upload({ file: day('532112345602') }), 'ready').length, 1);
});

test('two equal cups of tea in one file are both kept', async () => {
  const u = await newUser();
  const up = await u.upload({ file: csv('Date,Description,Debit', '15/11/2025,Tea,20', '15/11/2025,Tea,20') });
  await u.call('POST', importAt(up, '/save'));
  assert.equal((await u.dashboard()).totalExpenses, 40);
});

test('uncertain rows cannot be saved until they are answered', async () => {
  const u = await newUser();
  const up = await u.upload({ text: 'paid 200 to Kumar\n₹75.00 on 5 Nov 2025' });
  assert.deepEqual(up.body.data.rows.map(codes), [['date'], ['side']]);
  const ids = up.body.data.rows.map((r) => r._id);
  assert.equal((await u.call('POST', importAt(up, '/save'), { rowIds: ids })).body.data.saved, 0);
  // "It is correct" is not an answer to a missing date
  await change(u, up, up.body.data.rows[0], { confirm: ['date'] });
  assert.equal((await u.call('POST', importAt(up, '/save'))).body.data.saved, 0);
  await change(u, up, up.body.data.rows[0], { change: { date: '2025-11-03' } });
  await change(u, up, up.body.data.rows[1], { change: { side: 'in' } });
  assert.equal((await u.call('POST', importAt(up, '/save'))).body.data.saved, 2);
  assert.deepEqual((await u.list()).map((t) => [t.type, t.date]), [['income', '2025-11-05'], ['expense', '2025-11-03']]);
});

test('one answer settles an unclear date order for the whole file', async () => {
  const u = await newUser();
  const up = await u.upload({ file: csv('Date,Details,Debit', '05/11/2025,Tea,20', '06/11/2025,Bus,30') });
  assert.equal(byStatus(up, 'needs_review').length, 2);
  const answered = await u.call('PUT', importAt(up, '/date-order'), { order: 'dmy' });
  assert.deepEqual(answered.body.data.rows.map((r) => [r.date, r.status]), [['2025-11-05', 'ready'], ['2025-11-06', 'ready']]);
  assert.equal(answered.body.data.import.dateQuestion, null);
});

test('a corrected amount and date are what gets saved, and the original stays on record', async () => {
  const u = await newUser();
  const up = await u.upload({ file: NOVEMBER });
  const row = up.body.data.rows[2];
  await change(u, up, row, { change: { amount: 805, date: '2025-11-14', counterparty: 'Swiggy', category: 'Other' } });
  await u.call('POST', importAt(up, '/save'), { rowIds: [row._id] });
  const [tx] = await u.list();
  assert.deepEqual([tx.amount, tx.date, tx.counterparty, tx.category], [805, '2025-11-14', 'Swiggy', 'Other']);
  assert.equal((await ImportRow.findById(row._id).lean()).extracted.amountPaise, 85000);
});

test('ATM cash is asked about, then moves to the wallet without counting as spending', async () => {
  const u = await newUser();
  const up = await u.upload({ file: csv('Date,Details,Debit', '15/11/2025,ATM CASH CHENNAI,2000') });
  const [row] = up.body.data.rows;
  assert.deepEqual([row.kind, row.questions[0].suggestedKind], ['expense', 'transfer']);
  const cash = (await u.accounts()).find((a) => a.name === 'Cash');
  await change(u, up, row, { change: { kind: 'transfer', otherAccountId: cash._id } });
  await u.call('POST', importAt(up, '/save'));
  const d = await u.dashboard();
  assert.deepEqual([d.cashBalance, d.bankBalance, d.totalExpenses], [2000, -2000, 0]);
});

test('a refund lowers spending and links to its original; a card bill is not a second expense', async () => {
  const u = await newUser();
  await u.call('POST', importAt(await u.upload({ file: csv('Date,Details,Debit', '01/11/2025,AMAZON,1000', '15/11/2025,DMART,300') }), '/save'));
  const card = (await u.call('POST', '/api/accounts', { name: 'My card', type: 'credit_card' })).body.data.account;
  const up = await u.upload({ file: csv('Date,Details,Debit,Credit', '20/11/2025,REFUND AMAZON,,1000', '21/11/2025,CREDIT CARD BILL,5000,') });
  const [refund, bill] = up.body.data.rows;
  const originals = (await u.call('GET', importAt(up, `/rows/${refund._id}/originals`))).body.data.transactions;
  assert.equal(originals[0].amount, 1000);
  await change(u, up, refund, { change: { kind: 'refund', linkedTransactionId: originals[0]._id } });
  await change(u, up, bill, { change: { kind: 'credit_card_payment', otherAccountId: card._id } });
  assert.equal((await u.call('POST', importAt(up, '/save'))).body.data.saved, 2);
  const d = await u.dashboard();
  assert.deepEqual([d.totalIncome, d.totalExpenses], [0, 300]);
  assert.equal((await u.accounts()).find((a) => a.name === 'My card').balance, 5000);
});

test('both sides of a transfer between two banks become one transfer', async () => {
  const u = await newUser();
  const second = (await u.call('POST', '/api/accounts', { name: 'Second bank', type: 'savings' })).body.data.account;
  await u.call('POST', importAt(await u.upload({ file: csv('Date,Details,Debit', '15/11/2025,IMPS OUT,5000') }), '/save'));
  const up = await u.upload({ accountId: second._id, file: csv('Date,Details,Credit', '15/11/2025,IMPS IN,5000') });
  const [row] = up.body.data.rows;
  assert.deepEqual(codes(row), ['otherHalf']);
  await u.call('POST', importAt(up, `/rows/${row._id}/join-transfer`));
  const d = await u.dashboard();
  assert.deepEqual([d.totalIncome, d.totalExpenses], [0, 0]);
  assert.deepEqual((await u.accounts()).map((a) => a.balance), [0, -5000, 5000]);
  assert.equal((await u.list()).length, 1);
  // Uploading either statement again finds the transfer
  assert.deepEqual(codes((await u.upload({ accountId: second._id, file: csv('Date,Details,Credit', '15/11/2025,IMPS IN,5000') })).body.data.rows[0]), ['duplicate']);
});

test('old payments need not change the balance typed today, however often it is asked', async () => {
  const u = await newUser();
  await u.call('PUT', '/api/balance', { bankAmount: 20000, password: 'secret1' });
  const up = await u.upload({ file: NOVEMBER });
  const saved = await u.call('POST', importAt(up, '/save'));
  assert.deepEqual([saved.body.data.balance.now, saved.body.data.balance.before], [20650, 20000]);
  for (let i = 0; i < 2; i++) await u.call('POST', importAt(up, '/balance'), { choice: 'before' });
  const d = await u.dashboard();
  assert.deepEqual([d.bankBalance, d.totalExpenses], [20000, 1350]);
});

test('or the balance can follow the one printed on the statement', async () => {
  const u = await newUser();
  const up = await u.upload({ file: NOVEMBER });
  const saved = await u.call('POST', importAt(up, '/save'));
  assert.deepEqual(saved.body.data.balance.statement, { date: '2025-11-15', balance: 10650, shown: 650 });
  const matched = await u.call('POST', importAt(up, '/balance'), { choice: 'statement' });
  assert.equal(matched.body.data.balance.statement, null);
  assert.equal((await u.dashboard()).bankBalance, 10650);
});

test('a deleted import can be imported again', async () => {
  const u = await newUser();
  await u.call('POST', importAt(await u.upload({ file: NOVEMBER }), '/save'));
  for (const t of await u.list()) await u.call('DELETE', `/api/transactions/${t._id}`);
  assert.equal((await u.call('POST', importAt(await u.upload({ file: NOVEMBER }), '/save'))).body.data.saved, 3);
  assert.equal((await u.list()).length, 3);
});

test('discarding removes what was not saved and keeps what was', async () => {
  const u = await newUser();
  const up = await u.upload({ file: NOVEMBER });
  await u.call('POST', importAt(up, '/save'), { rowIds: [up.body.data.rows[0]._id] });
  await u.call('DELETE', importAt(up));
  assert.equal(await ImportRow.countDocuments({ userId: u.id }), 1);
  assert.equal((await u.list()).length, 1);
});

test('nobody can see, change, save or import into somebody else\'s data', async () => {
  const [owner, other] = [await newUser(), await newUser()];
  const up = await owner.upload({ file: NOVEMBER });
  const row = up.body.data.rows[0];
  const attempts = [
    ['GET', importAt(up)], ['PUT', importAt(up, '/rows'), { rowIds: [row._id], change: { amount: 1 } }],
    ['PUT', importAt(up, '/date-order'), { order: 'dmy' }], ['POST', importAt(up, '/save')], ['POST', importAt(up, '/balance'), { choice: 'before' }],
    ['POST', importAt(up, `/rows/${row._id}/join-transfer`)], ['GET', importAt(up, `/rows/${row._id}/originals`)], ['DELETE', importAt(up)]
  ];
  for (const [method, path, body] of attempts) assert.equal((await other.call(method, path, body)).status, 404, `${method} ${path}`);
  assert.equal((await other.upload({ accountId: (await owner.accounts())[1]._id, file: NOVEMBER })).status, 404);
  // Own import, but pointing at the owner's account
  const mine = await other.upload({ file: csv('Date,Details,Debit', '15/11/2025,X,5') });
  assert.equal((await change(other, mine, mine.body.data.rows[0], { change: { kind: 'transfer', otherAccountId: (await owner.accounts())[0]._id } })).status, 404);
  assert.equal((await other.call('GET', '/api/imports')).body.data.imports.length, 1);
  assert.equal((await owner.call('GET', importAt(up))).body.data.rows.length, 3);
});

test('bad uploads and changes are explained, and unknown fields are refused', async () => {
  const u = await newUser();
  assert.equal((await u.upload({})).status, 400);
  assert.equal((await u.upload({ file: 'hello' })).status, 422);
  assert.equal((await u.upload({ file: Buffer.alloc(10 * 1024 * 1024 + 1) })).status, 413);
  const up = await u.upload({ file: NOVEMBER });
  const [row] = up.body.data.rows;
  for (const bad of [{ amount: -5 }, { amount: '1.234' }, { date: '2025-02-30' }, { kind: 'adjustment' }, { kind: 'constructor' }, { userId: 'x' }, { category: { $gt: '' } }, { side: 'up' }]) {
    assert.equal((await change(u, up, row, { change: bad })).status, 400, JSON.stringify(bad));
  }
});

test('deleting the user removes their imports', async () => {
  const u = await newUser();
  await u.upload({ file: NOVEMBER });
  await u.call('DELETE', '/api/profile', { password: 'secret1' });
  assert.equal(await ImportRow.countDocuments({ userId: u.id }), 0);
});

test('an imported transaction on a third account stays there when it is edited', async () => {
  const u = await newUser();
  const card = (await u.call('POST', '/api/accounts', { name: 'Card', type: 'credit_card' })).body.data.account;
  await u.call('POST', importAt(await u.upload({ accountId: card._id, file: csv('Date,Details,Debit', '15/11/2025,DMART,100') }), '/save'));
  const [tx] = await u.list();
  const res = await u.call('PUT', `/api/transactions/${tx._id}`, { type: 'expense', amount: 120, category: 'Other', paymentType: tx.paymentType, date: tx.date, notes: '' });
  assert.equal(res.status, 200);
  assert.deepEqual((await u.accounts()).map((a) => a.balance), [0, 0, -120]);
});

test('a checked payment is listed only after saving, and then without choosing its year', async () => {
  const u = await newUser();
  const { body } = await u.upload({ file: 'Date,Narration,Debit,Credit\n17/11/2024,UPI-MADEUP STORE,250.00,\n' });
  assert.equal(body.data.rows[0].status, 'ready');
  assert.equal((await u.list()).length, 0);
  // What the Transactions page uses to say that something is still waiting
  const waiting = async () => (await u.call('GET', '/api/imports')).body.data.imports[0].counts.ready;
  assert.equal(await waiting(), 1);
  await u.call('POST', `/api/imports/${body.data.import._id}/save`, {});
  assert.equal(await waiting(), 0);
  assert.deepEqual((await u.list()).map((tx) => [tx.date, tx.amount]), [['2024-11-17', 250]]);
});
