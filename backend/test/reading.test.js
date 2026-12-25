const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { parseAmount, findDate, findTime } = require('../importing/values');
const { readHeading } = require('../importing/columns');
const { readNarration, suggestKind } = require('../importing/narration');
const { readImport } = require('../importing/readImport');
const { extract } = require('../importing');
const { makePdf, makeExcel, excelDate, csv } = require('./helpers/files');

const read = (content, options) => readImport({ bytes: Buffer.from(content), ...options });
const brief = ({ transactions }) => transactions.map((t) => [t.transactionDate, t.direction, t.amountPaise]);

test('amounts: Indian commas, symbols, Cr/Dr and brackets', () => {
  const cases = { '₹1,25,000.50': 12500050, 'Rs. 850/-': 85000, '1,000.00 Cr': 100000, '(250.00)': 25000, '- ₹850': 85000, '5': 500 };
  for (const [text, paise] of Object.entries(cases)) assert.equal(parseAmount(text)?.paise, paise, text);
  assert.equal(parseAmount('500 Dr').side, 'out');
  assert.equal(parseAmount('(250.00)').negative, true);
});

test('amounts that are not clear are refused, not guessed', () => {
  for (const text of ['1.234,56', '12.345', 'abc', '', '1,2,3', '12 34']) assert.equal(parseAmount(text), null, text);
});

test('dates in many styles', () => {
  for (const text of ['2025-11-15', '15/11/2025', '15-11-25', '11/15/2025', '15 Nov 2025', '15-Nov-25', '15NOV25', 'Nov 15, 2025', '15th November, 2025, 7:21 PM', 'Sat, 15 Nov 2025']) {
    assert.equal(findDate(text)?.date, '2025-11-15', text);
  }
  assert.equal(findDate('31/02/2025'), null);
});

test('a date that could be two days is not chosen, and a missing year is not invented', () => {
  assert.deepEqual([findDate('05/11/2025').date, findDate('05/11/2025').dayFirst, findDate('05/11/2025').monthFirst], [null, '2025-11-05', '2025-05-11']);
  const noYear = findDate('15 Nov, 7:21 pm');
  assert.deepEqual([noYear.date, noYear.missingYear, noYear.day, noYear.month], [null, true, 15, 11]);
  assert.equal(findTime('15 Nov, 7:21 pm'), '19:21');
});

test('column headings are recognised by meaning', () => {
  assert.deepEqual(readHeading(['Date', 'Narration', 'Chq./Ref.No.', 'Value Dt', 'Withdrawal Amt.', 'Deposit Amt.', 'Closing Balance']),
    { date: 0, narration: 1, reference: 2, valueDate: 3, debit: 4, credit: 5, balance: 6 });
  assert.deepEqual(readHeading(['Txn Date', 'Particulars', 'Debit', 'Credit', 'Balance']), { date: 0, narration: 1, debit: 2, credit: 3, balance: 4 });
  assert.deepEqual(readHeading(['S.No', 'Transaction Date', 'Remarks', 'Amount (INR)', 'Dr/Cr']), { date: 1, narration: 2, amount: 3, type: 4 });
  assert.equal(readHeading(['Name', 'Address']), null);
});

test('names, UPI IDs and references come only from the description', () => {
  const upi = readNarration('UPI-RAHUL KUMAR-RAHUL.K@OKAXIS-HDFC0001234-532112345678-DINNER');
  assert.deepEqual([upi.name, upi.upiId, upi.reference, upi.paymentMethod], ['RAHUL KUMAR', 'rahul.k@okaxis', '532112345678', 'upi']);
  assert.equal(readNarration('NEFT CR-CITI0000001-ACME PVT LTD-SALARY').name, 'ACME PVT LTD');
  assert.equal(readNarration('Rs 90 debited on 15-Nov-25; RAHUL credited').name, 'RAHUL');
  const unknown = readNarration('UPI/9876543210@ybl/532112345678');
  assert.deepEqual([unknown.name, unknown.upiId], ['', '9876543210@ybl']);
});

test('special payments are only suggested', () => {
  assert.equal(suggestKind('ATW-416021XXXX-CHENNAI', 'out').kind, 'transfer');
  assert.equal(suggestKind('UPI REFUND AMAZON', 'in').kind, 'refund');
  assert.equal(suggestKind('CREDIT CARD PAYMENT', 'out').kind, 'credit_card_payment');
  assert.equal(suggestKind('SWIGGY', 'out'), null);
});

test('PDF: columns, wrapped descriptions, page headers and a two-line heading', async () => {
  const heading = [[30, 760, 'Date'], [90, 760, 'Particulars'], [330, 760, 'Withdrawal'], [340, 750, 'Amt.'], [420, 760, 'Deposit Amt.'], [510, 760, 'Balance']];
  const pdf = makePdf([
    [[30, 800, 'SAMPLE BANK'], ...heading,
      [30, 730, '05/11/2025'], [90, 730, 'UPI-RAHUL K-rahul@okaxis-'], [340, 730, '850.00'], [512, 730, '9,150.00'], [90, 720, '532112345678-DINNER'],
      [30, 60, 'Page 1. Computer generated']],
    [[30, 800, 'SAMPLE BANK'], ...heading,
      [30, 730, '15/11/2025'], [90, 730, 'NEFT-ACME LTD-SALARY'], [430, 730, '25,000.00'], [508, 730, '34,150.00'],
      [90, 700, 'Closing Balance'], [508, 700, '34,150.00']]
  ]);
  const found = await read(pdf);
  assert.equal(found.source, 'pdf');
  assert.deepEqual(brief(found), [['2025-11-05', 'out', 85000], ['2025-11-15', 'in', 2500000]]);
  assert.equal(found.transactions[0].narration, 'UPI-RAHUL K-rahul@okaxis- 532112345678-DINNER');
  assert.equal(found.transactions[1].balanceCheck, 'matches');
});

test('PDF from a payment app: one amount column with DEBIT and CREDIT', async () => {
  const pdf = makePdf([[
    [40, 760, 'Date'], [130, 760, 'Transaction Details'], [400, 760, 'Type'], [480, 760, 'Amount'],
    [40, 730, 'Nov 15, 2025'], [130, 730, 'Paid to Rahul Kumar'], [400, 730, 'DEBIT'], [480, 730, 'Rs.850'],
    [40, 720, '07:21 pm'], [130, 720, 'UTR No. 532112345678'],
    [40, 690, 'Nov 14, 2025'], [130, 690, 'Received from Priya S'], [400, 690, 'CREDIT'], [480, 690, 'Rs.1,200']
  ]]);
  const found = await read(pdf);
  assert.deepEqual(brief(found), [['2025-11-15', 'out', 85000], ['2025-11-14', 'in', 120000]]);
  const [first, second] = found.transactions;
  assert.deepEqual([first.counterparty, first.transactionTime, first.reference, second.counterparty], ['Rahul Kumar', '19:21', '532112345678', 'Priya S']);
});

test('locked PDF: asks for the password, refuses a wrong one, opens with the right one', async () => {
  const bytes = fs.readFileSync(path.join(__dirname, 'fixtures/locked-statement.pdf'));
  await assert.rejects(extract({ bytes }), { code: 'PASSWORD_NEEDED', status: 422 });
  await assert.rejects(extract({ bytes, password: 'wrong' }), { code: 'WRONG_PASSWORD' });
  assert.equal((await extract({ bytes, password: 'secret123' })).transactions.length, 4);
});

for (const type of ['xlsx', 'biff8']) {
  test(`Excel ${type}: real date cells, number cells and long references`, async () => {
    const found = await read(makeExcel([
      ['Sample Bank'], [],
      ['Txn Date', 'Description', 'Ref No.', 'Debit', 'Credit', 'Balance'],
      [excelDate('2025-11-05'), 'UPI/RAHUL/rahul@ybl', 532112345678, 850.5, null, 9149.5],
      [excelDate('2025-11-06'), 'ACME', '', null, 120, 9269.5],
      [null, 'Total', '', 850.5, 120, null]
    ], type));
    assert.deepEqual(brief(found), [['2025-11-05', 'out', 85050], ['2025-11-06', 'in', 12000]]);
    assert.equal(found.transactions[0].reference, '532112345678');
  });
}

test('a web page saved as .xls', async () => {
  const found = await read('<html><table><tr><th>Date</th><th>Remarks</th><th>Withdrawal</th><th>Deposit</th></tr><tr><td>05/11/2025</td><td>A</td><td>90.00</td><td>0.00</td></tr><tr><td>25/11/2025</td><td>B</td><td>0.00</td><td>10.00</td></tr></table></html>');
  assert.deepEqual(brief(found), [['2025-11-05', 'out', 9000], ['2025-11-25', 'in', 1000]]);
});

test('CSV: signed amounts, and 05/11 read as day first because 13/11 is in the same file', async () => {
  const found = await read(csv('My account', 'Date,Details,Amount', '13/11/2025,Swiggy,-320.50', '05/11/2025,Priya,"1,200"'));
  assert.deepEqual(brief(found), [['2025-11-13', 'out', 32050], ['2025-11-05', 'in', 120000]]);
});

test('CSV where every date is unclear asks once instead of choosing', async () => {
  const found = await read(csv('Date,Details,Debit', '05/11/2025,Tea,20', '06/11/2025,Tea,20'));
  assert.deepEqual(found.dateQuestion, { text: '05/11/2025', dayFirst: '2025-11-05', monthFirst: '2025-05-11' });
  assert.deepEqual(found.transactions.map((t) => t.transactionDate), [null, null]);
});

test('the running balance settles in or out, and exposes a wrong amount', async () => {
  const found = await read(csv('Date,Details,Amount,Balance', '15/11/2025,A,100,900', '16/11/2025,B,50,950', '17/11/2025,C,30,920', '18/11/2025,D,77,900'));
  assert.deepEqual(found.transactions.map((t) => t.direction), [null, 'in', 'out', null]);
  assert.deepEqual(found.transactions.map((t) => t.balanceCheck), [undefined, 'matches', 'matches', 'mismatch']);
});

test('newest-first statements are checked in the right order', async () => {
  const found = await read(csv('Date,Details,Amount,Balance', '17/11/2025,C,30,920', '16/11/2025,B,50,950', '15/11/2025,A,100,900'));
  assert.equal(found.newestFirst, true);
  assert.deepEqual(found.transactions.map((t) => t.direction), ['out', 'in', null]);
});

test('bank SMS and typed notes', async () => {
  const found = await readImport({ text: 'Rs.850.00 debited from A/c XX1234 on 15-11-25 to VPA rahul@okaxis UPI Ref 532112345678. Avl bal Rs.10,000.00\npaid 200 to Kumar on 5 Nov 2025\nhello' });
  assert.deepEqual(brief(found), [['2025-11-15', 'out', 85000], ['2025-11-05', 'out', 20000]]);
  assert.equal(found.transactions[1].counterparty, 'Kumar');
  assert.deepEqual(found.notUnderstood, ['hello']);
});

test('a line without a date stays without a date', async () => {
  const found = await readImport({ text: 'paid 200 to Kumar' });
  assert.equal(found.transactions[0].transactionDate, null);
});

test('files are recognised by content, and damaged or unknown ones are refused clearly', async () => {
  await assert.rejects(extract({ bytes: Buffer.from('%PDF-1.4 broken') }), { code: 'UNREADABLE', status: 422 });
  await assert.rejects(extract({ bytes: Buffer.from([0x4d, 0x5a, 0, 0, 1, 2]) }), { code: 'UNSUPPORTED', status: 415 });
  await assert.rejects(extract({ bytes: Buffer.concat([Buffer.from('PK\x03\x04', 'latin1'), Buffer.alloc(50)]) }), { code: 'UNREADABLE' });
});

test('a zip made to fill the memory is refused before it is unpacked', async () => {
  const entry = Buffer.alloc(46);
  entry.write('PK\x01\x02', 0, 'latin1');
  entry.writeUInt32LE(0xfffffff0, 24);
  await assert.rejects(extract({ bytes: Buffer.concat([Buffer.from('PK\x03\x04', 'latin1'), Buffer.alloc(26), entry]) }), { code: 'TOO_LONG', status: 413 });
});

test('a bank layout with star rows, zero references and unlabelled totals at the end', async () => {
  const found = await read(csv(
    'Date,Narration,Chq./Ref.No.,Value Dt,Withdrawal Amt.,Deposit Amt.,Closing Balance', '********,****,****,********,****,****,****',
    '05/04/24,,000000000000000,05/04/24,,1000,9000', '18/09/24,UPI-ASHA V-ASHA.V@OKAXIS-HDFC0000001-426284705285-TEA,0000426284705285,18/09/24,10.50,,8989.50',
    '01/10/24,INTEREST PAID TILL 30-SEP-2024,000000000000000,30/09/24,,61,9050.50', '********,****,****,********,****,****,****',
    ',,,,Debits,Credits,Closing Bal', ',,,,10.50,1061.00,9050.50'));
  assert.deepEqual(brief(found), [['2024-04-05', 'in', 100000], ['2024-09-18', 'out', 1050], ['2024-10-01', 'in', 6100]]);
  assert.deepEqual(found.transactions.map((t) => [t.counterparty, t.reference]), [['', ''], ['ASHA V', '0000426284705285'], ['', '']]);
  assert.equal(found.transactions[2].suggestion.kind, 'interest');
  assert.deepEqual(found.notUnderstood, []);
});
