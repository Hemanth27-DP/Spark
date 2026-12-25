const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { extract } = require('../importing');
const { imageSize } = require('../importing/readers/image');
const { toLines } = require('../importing/readers/pdf');
const { readScreenshot } = require('../importing/screenshot');

const fixture = (name) => fs.readFileSync(path.join(__dirname, 'fixtures', name));
const brief = (t) => [t.transactionDate, t.direction, t.amountPaise, t.counterparty];

test('receipt: amount, original date and time, person, UPI ID and reference', async () => {
  const { source, transactions: [t, ...rest] } = await extract({ bytes: fixture('receipt-paid.png') });
  assert.equal(source, 'image');
  assert.equal(rest.length, 0);
  assert.deepEqual(brief(t), ['2025-11-15', 'out', 85000, 'Rahul Kumar']);
  assert.deepEqual([t.transactionTime, t.upiId, t.reference, t.fromPicture], ['19:21', 'rahul.k@okaxis', '532112345678', true]);
});

test('receipt with the amount shown twice is one payment', async () => {
  const { transactions } = await extract({ bytes: fixture('receipt-shop.png') });
  assert.deepEqual(transactions.map(brief), [['2025-11-15', 'out', 125000, 'Sri Murugan Stores']]);
});

test('dark mode, money received', async () => {
  const { transactions: [t] } = await extract({ bytes: fixture('receipt-dark.png') });
  assert.deepEqual(brief(t), ['2025-11-05', 'in', 785000, 'Priya S']);
});

test('history with several payments: ₹ is never read as a digit, and the year comes from the month heading', async () => {
  const { transactions } = await extract({ bytes: fixture('history-list.png') });
  assert.deepEqual(transactions.map(brief).filter((t) => t[3]), [
    ['2025-11-15', 'out', 85000, 'Rahul Kumar'], ['2025-11-14', 'out', 32050, 'Swiggy'], ['2025-11-12', 'in', 200000, 'Priya S'],
    ['2025-11-10', 'out', 27000, 'Uber India'], ['2025-10-28', 'out', 50000, 'Arun']
  ]);
  assert.equal(transactions.find((t) => t.amountPaise === 9900).failed, true);
});

test('a photographed statement is read as a table and checked against its balance', async () => {
  const { transactions } = await extract({ bytes: fixture('statement-photo.png') });
  assert.deepEqual(transactions.map((t) => [t.transactionDate, t.amountPaise]), [['2025-11-01', 85000], ['2025-11-05', 2500000]]);
  assert.equal(transactions[1].balanceCheck, 'matches');
});

// Words as the recogniser returns them, without running it
const words = (...rows) => toLines(rows.flatMap(([y, ...cells]) => cells.map(([x, text, extra]) => ({ text, x0: x, x1: x + text.length * 8, y, h: 14, ...extra }))));

test('an amount without a readable ₹ is asked about, not trusted', () => {
  const { transactions: [t] } = readScreenshot(words([500, [10, 'Paid to Rahul']], [450, [10, '72,500']], [400, [10, '15 Nov 2025']]));
  assert.deepEqual([t.amountPaise, t.transactionDate, t.direction], [null, '2025-11-15', 'out']);
});

test('a picture without a year, or saying Yesterday, leaves the date open', () => {
  const pay = (when) => readScreenshot(words([500, [10, 'Paid to Rahul']], [450, [10, 'R850', { rupee: true, amount: '850' }]], [400, [10, when]])).transactions[0];
  assert.deepEqual([pay('15 Nov, 7:21 pm').transactionDate, pay('15 Nov, 7:21 pm').dateWithoutYear], [null, { month: 11, day: 15 }]);
  assert.deepEqual([pay('Yesterday').transactionDate, pay('Yesterday').dateText], [null, 'Yesterday']);
});

test('huge or unsupported pictures are refused before they are opened', async () => {
  const png = Buffer.from('\x89PNG\r\n\x1a\n\0\0\0\rIHDR\0\0\x75\x30\0\0\x75\x30\x08\x06\0\0\0', 'latin1');
  assert.deepEqual(imageSize(png), [30000, 30000]);
  await assert.rejects(extract({ bytes: png }), { code: 'IMAGE_TOO_LARGE', status: 413 });
  await assert.rejects(extract({ bytes: Buffer.from('GIF89a' + '\0'.repeat(40), 'latin1') }), { code: 'IMAGE_TYPE', status: 415 });
  await assert.rejects(extract({ bytes: Buffer.concat([Buffer.from('\x89PNG\r\n\x1a\n\0\0\0\rIHDR\0\0\0\x10\0\0\0\x10', 'latin1'), Buffer.alloc(20)]) }), { code: 'UNREADABLE' });
});

test('a list that says "Paid from" means money out, and a moved or missing pm never becomes a morning time', () => {
  const pay = (y, name, amount, ...rest) => [[y, [10, name], [400, `₹${amount}`, { rupee: true, amount }]], ...rest];
  const { transactions } = readScreenshot(words(
    ...pay(900, 'ASHA V', '20', [860, [10, '23 Dec 2025, 8:40 pm'], [300, 'Paid from']]),
    ...pay(700, 'KIRAN M', '22', [660, [10, '23 Dec 2025, 8:37'], [300, 'Paid from']], [650, [220, 'pm']]),
    ...pay(500, 'LAKE STORES', '30', [460, [10, '22 Dec 2025, 7:16'], [300, 'Paid from']])
  ));
  assert.deepEqual(transactions.map((t) => [t.counterparty, t.direction, t.transactionTime]),
    [['ASHA V', 'out', '20:40'], ['KIRAN M', 'out', '20:37'], ['LAKE STORES', 'out', null]]);
});
