/**
 * Turns a table (rows of cells, from any file type) into transactions.
 *
 * Input  grids: [{ rows: [[{ text, value?, date? }]] }]
 * Output { transactions, notUnderstood, dateOrder, dateQuestion, foundTable }
 */
const { parseAmount, findDate, findTime } = require('./values');
const { readHeading } = require('./columns');
const { readNarration, suggestKind } = require('./narration');

const SUMMARY_LINE = /\b(total|opening balance|closing balance|brought forward|carried forward|b\/f|c\/f|grand total|sub ?total|page total|statement summary)\b/i;
const CARD_STATEMENT = /\b(minimum amount due|total amount due|credit limit|card statement|credit card statement)\b/i;
const OUT_WORDS = /^\W*(paid|sent|debit(ed)?|dr|withdraw(al|n)?|spent|payment to|transfer(red)? to|money sent|out|outgoing|expense)\b/i;
const IN_WORDS = /^\W*(received|credit(ed)?|cr|deposit(ed)?|refund(ed)?|cashback|money received|in|incoming|income)\b/i;
const FAILED = /\b(failed|failure|declined|rejected|cancelled|canceled|unsuccessful|pending|processing)\b/i;

const directionFromWords = (text) => (OUT_WORDS.test(text) ? 'out' : IN_WORDS.test(text) ? 'in' : null);

function amountOf(cell) {
  if (!cell) return null;
  if (typeof cell.value === 'number') {
    const paise = Math.round(Math.abs(cell.value) * 100);
    // More than 2 decimals is not a rupee amount we can store without changing it
    if (!Number.isSafeInteger(paise) || Math.abs(Math.abs(cell.value) * 100 - paise) > 0.001) return null;
    return { paise, side: null, negative: cell.value < 0, signed: cell.value < 0 };
  }
  return parseAmount(cell.text);
}

/** Collects the raw rows below each heading, joining wrapped descriptions. */
function readRows(grids) {
  const entries = [];
  const notUnderstood = [];
  let foundTable = false;

  for (const { rows } of grids) {
    let map = null;
    let last = null;
    for (const row of rows) {
      const texts = row.map((cell) => (cell?.text ?? '').trim());
      if (!texts.some(Boolean)) { last = null; continue; } // a gap ends the description
      const heading = readHeading(texts);
      if (heading) { map = heading; foundTable = true; last = null; continue; }
      if (!map) continue;

      const cell = (name) => (name in map ? row[map[name]] : undefined);
      const text = (name) => (name in map ? texts[map[name]] || '' : '');
      const line = texts.filter(Boolean).join(' ');
      const hasDate = Boolean(cell('date')?.date || findDate(text('date')));
      const money = ['debit', 'credit', 'amount'].map((name) => amountOf(cell(name))).filter((a) => a && a.paise > 0);

      if (SUMMARY_LINE.test(line) && (!hasDate || !money.length)) { last = null; continue; }
      if (!hasDate && !money.length) {
        // The rest of a wrapped description
        const extra = text('narration') || text('name') || text('receiver');
        const time = findTime(text('date'));
        if (last && (extra || time)) {
          if (extra) last.narration.push(extra);
          if (time && !last.time) last.time = time;
          if (text('reference')) last.reference += text('reference');
        }
        continue;
      }
      const hasMoneyText = text('debit') || text('credit') || text('amount');
      if ((!money.length && (!hasDate || !hasMoneyText)) || (!hasDate && money.length > 1)) {
        if (notUnderstood.length < 50) notUnderstood.push(line.slice(0, 200));
        last = null;
        continue;
      }
      last = {
        date: cell('date')?.date || text('date'),
        exactDate: Boolean(cell('date')?.date),
        time: findTime(text('time')) || findTime(text('date')),
        debit: amountOf(cell('debit')), credit: amountOf(cell('credit')), amount: amountOf(cell('amount')),
        moneyText: [text('debit'), text('credit'), text('amount')].filter(Boolean).join(' '),
        type: text('type'), status: text('status'), balance: amountOf(cell('balance')),
        narration: [text('narration')].filter(Boolean), reference: text('reference'), upiId: text('upiId'),
        name: text('name'), sender: text('sender'), receiver: text('receiver')
      };
      entries.push(last);
    }
  }
  return { entries, notUnderstood, foundTable };
}

/**
 * 05/11 alone cannot say whether the day or the month comes first, but another
 * date in the same file often can (15/11 has to be 15 November).
 */
function findDateOrder(texts, { chosen, otherText = [] } = {}) {
  if (chosen) return { order: chosen };
  let unclear = null;
  const seen = new Set();
  for (const text of otherText) {
    for (const [date] of text.matchAll(/(?<!\d)\d{1,2}([-/.])\d{1,2}\1\d{2,4}(?!\d)/g)) seen.add(findDate(date)?.order);
  }
  for (const text of texts) {
    const found = findDate(text);
    seen.add(found?.order);
    if (found?.dayFirst) unclear = unclear || { text: found.text, dayFirst: found.dayFirst, monthFirst: found.monthFirst };
  }
  seen.delete(undefined);
  if (seen.size === 1) return { order: [...seen][0] };
  return { order: undefined, question: unclear };
}

function readMoney(entry, { signedFile, cardFile }) {
  const debit = entry.debit?.paise ? entry.debit : null;
  const credit = entry.credit?.paise ? entry.credit : null;
  if (debit && credit) return { amountPaise: null, direction: null };
  if (debit || credit) {
    const amount = debit || credit;
    return { amountPaise: amount.paise, direction: debit ? 'out' : 'in', unsure: amount.negative };
  }
  const amount = entry.amount?.paise ? entry.amount : null;
  if (!amount) return { amountPaise: null, direction: null };
  let direction = amount.side || directionFromWords(entry.type) || directionFromWords(entry.narration[0] || '');
  if (!direction && (amount.signed || signedFile)) direction = amount.negative ? 'out' : 'in';
  if (!direction && cardFile) direction = 'out';
  return { amountPaise: amount.paise, direction };
}

const signedBalance = (balance) => (balance ? (balance.negative || balance.side === 'out' ? -balance.paise : balance.paise) : null);

/**
 * A running balance is proof: balance before + in - out = balance after.
 * It confirms amounts, settles unknown directions, and exposes misread or missing rows.
 */
function checkBalances(rows) {
  const movement = (row) => (row.amountPaise == null || !row.direction ? null : row.direction === 'in' ? row.amountPaise : -row.amountPaise);
  const links = (newestFirst) => rows.map((row, i) => {
    const before = rows[newestFirst ? i + 1 : i - 1];
    return before && before.balancePaise != null && row.balancePaise != null ? row.balancePaise - before.balancePaise : null;
  });
  const score = (changes) => changes.filter((change, i) => change != null && Math.abs(change) === rows[i].amountPaise).length;

  const oldest = links(false);
  const newest = links(true);
  const newestFirst = score(newest) > score(oldest);
  const changes = newestFirst ? newest : oldest;
  const comparable = changes.filter((change) => change != null).length;
  const reliable = comparable > 0 && score(changes) / comparable >= 0.6;
  if (!reliable) return { newestFirst: null };

  rows.forEach((row, i) => {
    const change = changes[i];
    if (change == null || row.amountPaise == null) return;
    if (Math.abs(change) !== row.amountPaise) { row.balanceCheck = 'mismatch'; return; }
    const proven = change > 0 ? 'in' : 'out';
    if (row.direction && !row.unsure && movement(row) !== change) { row.balanceCheck = 'mismatch'; return; }
    row.direction = proven;
    row.unsure = false;
    row.balanceCheck = 'matches';
  });
  return { newestFirst };
}

function finishRow(row, narrationText) {
  const details = readNarration(narrationText);
  return {
    ...row,
    direction: row.unsure ? null : row.direction,
    narration: narrationText.slice(0, 2000),
    counterparty: (row.counterparty || details.name).slice(0, 200),
    upiId: row.upiId || details.upiId,
    reference: (row.reference || details.reference).slice(0, 100),
    paymentMethod: row.paymentMethod || details.paymentMethod,
    suggestion: suggestKind(narrationText, row.unsure ? null : row.direction),
    unsure: undefined
  };
}

function readDate(text, order) {
  const found = findDate(text, order);
  if (!found) return { transactionDate: null, dateText: String(text || '').trim().slice(0, 60) };
  return {
    transactionDate: found.date,
    dateText: found.text.slice(0, 60),
    ...(found.dayFirst && { dateOptions: [found.dayFirst, found.monthFirst] }),
    ...(found.missingYear && { dateWithoutYear: { month: found.month, day: found.day } })
  };
}

/** A line that holds only the statement's own totals, as in '41973.88 40575.40 6657.52'. */
function totalsLine(rows) {
  const total = (side) => rows.reduce((sum, row) => sum + (row.direction === side ? row.amountPaise || 0 : 0), 0);
  const totals = [total('out'), total('in')];
  return (line) => {
    const numbers = line.split(' ').map((part) => parseAmount(part)?.paise);
    return numbers.length >= 2 && numbers.every((n) => n != null) && totals.every((n) => numbers.includes(n));
  };
}

function readStatement(grids, { dateOrder } = {}) {
  const { entries, notUnderstood, foundTable } = readRows(grids);
  const lines = grids.flatMap((g) => g.rows).map((row) => row.map((cell) => cell?.text || '').join(' '));
  const allText = lines.slice(0, 80).join('\n');
  const { order, question } = findDateOrder(entries.filter((e) => !e.exactDate).map((e) => e.date), { chosen: dateOrder, otherText: lines });
  const context = { signedFile: entries.some((e) => e.amount?.signed), cardFile: CARD_STATEMENT.test(allText) };

  const rows = entries.map((entry) => {
    const { amountPaise, direction, unsure } = readMoney(entry, context);
    // Banks fill an unused reference with zeros
    const reference = /[1-9a-z]/i.test(entry.reference) ? entry.reference.replace(/\s+/g, ' ').trim() : '';
    const upi = /@/.test(entry.upiId) ? entry.upiId.toLowerCase() : '';
    return {
      ...(entry.exactDate ? { transactionDate: entry.date, dateText: entry.date } : readDate(entry.date, order)),
      transactionTime: entry.time || null,
      amountPaise, amountText: entry.moneyText.slice(0, 60), direction, unsure,
      balancePaise: signedBalance(entry.balance),
      counterparty: entry.name || (direction === 'in' ? entry.sender : entry.receiver) || '',
      upiId: upi,
      reference,
      failed: FAILED.test(entry.status),
      narrationParts: entry.narration
    };
  });
  const { newestFirst } = checkBalances(rows);
  const isTotals = totalsLine(rows);

  return {
    foundTable,
    notUnderstood: notUnderstood.filter((line) => !isTotals(line)),
    dateOrder: order || null,
    dateQuestion: question || null,
    newestFirst: newestFirst ?? null,
    transactions: rows.map(({ narrationParts, ...row }) => finishRow(row, narrationParts.join(' ').replace(/\s+/g, ' ').trim()))
  };
}

module.exports = { readStatement, finishRow, readDate, findDateOrder, directionFromWords, FAILED };
