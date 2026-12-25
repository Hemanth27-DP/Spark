/**
 * Understands payment screenshots: one payment (a receipt) or a list (transaction history).
 * Works from what the words mean and where they are, not from one app's layout.
 */
const { parseAmount, findDate, findTime } = require('./values');
const { FAILED } = require('./statement');
const { suggestKind } = require('./narration');

const TO = /^(paid to|sent to|to|money sent to|payment to|transferred to|you paid|receiver|banking name)\b\s*:?\s*/i;
const FROM = /^(received from|from|money received from|payment from|sender|paid by)\b\s*:?\s*/i;
const OUT = /^(paid to|sent to|to\b|money sent|payment to|transferred to|you paid|paid successfully|payment successful|debited)/i;
const IN = /^(received from|from\b|money received|you received|payment from|received|credited|refund|cashback)/i;
const LABEL = /^(paid|sent|received|debited|credited|to|from|transfer details|payment details|transaction|upi|utr|completed|successful|pending|failed|processing|today|yesterday|history|view|share|bank|google pay|phonepe|paytm|message|note|added|download|repeat|split|help|payment|via|in\b|cashback|filters?|search|all|balance)\b/i;
const MONTH_HEADING = /^\W*(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sept?|oct|nov|dec)\.?,?\s*(20\d{2})?\W*$/i;
const RELATIVE_DAY = /\b(today|yesterday|\d+ (minutes?|hours?|days?) ago)\b/i;
const UPI_ID = /([a-z0-9][a-z0-9._-]+)\s?[@©]\s?([a-z][a-z0-9]{1,})\b/i;

const textOf = (line) => line.cells.map((c) => (c.amount ? `₹${c.amount}` : c.text)).join(' ');
const paiseOf = (cell) => (cell.amount ? parseAmount(cell.amount)?.paise ?? null : null);
const hasName = (text) => (text.match(/\p{L}/gu) || []).length >= 2;
const cleanName = (text) => text.replace(/^[^\p{L}\d]+|[^\p{L}\d.)]+$/gu, '').replace(/\s+/g, ' ').slice(0, 200);

/**
 * Amounts are only trusted with a ₹, Rs or INR in front. Without one, the first digit
 * may really be a misread ₹, so the user is asked.
 */
function markAmounts(lines) {
  for (const line of lines) {
    line.cells.forEach((cell, i) => {
      if (cell.rupee) return;
      const previous = line.cells[i - 1]?.text || '';
      const written = /^[+\-−–]?\s*(?:rs\.?|inr)\s*([\d,]+(?:\.\d{1,2})?)$/i.exec(cell.text)?.[1] ||
        (/(^|\s)(rs\.?|inr)$/i.test(previous) && /^[\d,]+(\.\d{1,2})?$/.test(cell.text) ? cell.text : null);
      if (written) Object.assign(cell, { rupee: true, amount: written, sign: /^\+/.test(cell.text) ? 'in' : /^[-−–]/.test(cell.text) ? 'out' : null });
      else if (/^\W{0,3}\d{1,3}(,\d{2,3})+(\.\d{1,2})?$|^\W{0,3}\d+\.\d{2}$/.test(cell.text)) Object.assign(cell, { rupee: true, amount: null, sign: /^\W?\+/.test(cell.text) ? 'in' : null });
    });
  }
}

function dateFields(text, order, heading) {
  const found = findDate(text, order);
  if (!found) return { transactionDate: null, dateText: (RELATIVE_DAY.exec(text) || [''])[0] };
  // '15 November' below a printed 'November 2025' heading: the picture itself shows the year
  if (found.missingYear && heading?.year && heading.month === found.month) {
    const pad = (n) => String(n).padStart(2, '0');
    return { transactionDate: `${heading.year}-${pad(found.month)}-${pad(found.day)}`, dateText: `${found.text} ${heading.year}` };
  }
  return {
    transactionDate: found.date, dateText: found.text,
    ...(found.dayFirst && { dateOptions: [found.dayFirst, found.monthFirst] }),
    ...(found.missingYear && { dateWithoutYear: { month: found.month, day: found.day } })
  };
}

const HALF_OF_DAY = /(?:^|[\s\d])([ap])\.?\s?m\b/i;

/**
 * Pictures can lose or move the 'pm' of '8:37 pm', and 08:37 would then be a wrong time that
 * looks right. The nearby words are searched for it, and without it the time stays empty.
 */
function pictureTime(dated, words, all) {
  const time = findTime(dated);
  if (!time || /\d[:.]\d{2}\s*[ap]\.?\s?m\b/i.test(dated)) return time || null;
  const half = HALF_OF_DAY.exec(words.replace(dated, `${dated} `))?.[1];
  const hour = Number(time.slice(0, 2));
  if (half && hour >= 1 && hour <= 12) return findTime(`${hour}:${time.slice(3)} ${half}m`);
  return HALF_OF_DAY.test(all) ? null : time;
}

function build(fields, words) {
  const narration = words.replace(/\s+/g, ' ').trim().slice(0, 2000);
  return {
    transactionTime: null, balancePaise: null, reference: '', upiId: '', counterparty: '', paymentMethod: 'upi', failed: false,
    ...fields, narration, fromPicture: true, suggestion: suggestKind(narration, fields.direction)
  };
}

function findReference(lines) {
  const texts = lines.map(textOf);
  for (const text of texts) {
    const upi = /(?<!\d)(\d{12})(?!\d)/.exec(text.replace(/[A-Za-z]\d+/g, ' '));
    if (upi && !/^\W*\+?91/.test(text)) return upi[1];
  }
  return texts.map((t) => /\b(T\d{15,}|[A-Z]{4}[A-Z0-9]?\d{10,})\b/.exec(t)?.[1]).find(Boolean) || '';
}

/** The other person's UPI ID is the one written under their name, not the user's own. */
function findUpiId(lines, side) {
  const wanted = side === 'in' ? FROM : TO;
  const other = side === 'in' ? TO : FROM;
  let owner = null;
  for (const line of lines) {
    for (const cell of line.cells) {
      if (wanted.test(cell.text)) owner = 'them';
      else if (other.test(cell.text) || /^(debited from|credited to)/i.test(cell.text)) owner = 'me';
      const id = UPI_ID.exec(cell.text);
      if (id && owner === 'them') return `${id[1]}@${id[2]}`.toLowerCase();
    }
  }
  return '';
}

function readReceipt(lines, order) {
  const money = lines.flatMap((l) => l.cells).filter((c) => c.rupee);
  // The payment itself is the largest text; fees, balances and cashback are smaller
  const main = money.reduce((a, b) => (b.h > a.h * 1.15 ? b : a));
  const labels = lines.flatMap((l, row) => l.cells.map((c) => ({ text: c.text, row, cell: c })));
  const first = labels.find((l) => OUT.test(l.text) || IN.test(l.text));
  const side = main.sign || (!first ? null : OUT.test(first.text) ? 'out' : 'in');

  let counterparty = '';
  const label = labels.find((l) => (side === 'in' ? FROM : TO).test(l.text) && side);
  if (label) {
    const rest = label.text.replace(side === 'in' ? FROM : TO, '');
    const next = lines.slice(label.row, label.row + 4).flatMap((l) => l.cells)
      .find((c) => c !== label.cell && !c.rupee && c.y <= label.cell.y + 1 && hasName(c.text) && !LABEL.test(c.text) && !UPI_ID.test(c.text));
    counterparty = hasName(rest) ? rest : next?.text || '';
  }
  const all = lines.map(textOf).join('\n');
  const dated = lines.map(textOf).find((t) => findDate(t)) || all;
  return build({
    ...dateFields(dated, order),
    transactionTime: pictureTime(dated, all, all),
    amountPaise: paiseOf(main), amountText: main.text,
    direction: side,
    counterparty: cleanName(counterparty), upiId: findUpiId(lines, side), reference: findReference(lines),
    failed: FAILED.test(all) && !/\b(successful|completed|success)\b/i.test(all)
  }, all);
}

/** Splits a list into one block per amount, cutting at the widest gap between two amounts. */
function splitBlocks(lines) {
  const anchors = lines.map((l, i) => (l.cells.some((c) => c.rupee) ? i : -1)).filter((i) => i >= 0);
  const gapAfter = (i) => lines[i].y - (lines[i + 1].y + lines[i + 1].h);
  const cuts = [];
  for (let a = 0; a + 1 < anchors.length; a++) {
    let widest = anchors[a];
    for (let i = anchors[a]; i < anchors[a + 1]; i++) if (gapAfter(i) > gapAfter(widest)) widest = i;
    cuts.push(widest + 1);
  }
  return [0, ...cuts].map((start, i) => lines.slice(start, cuts[i] ?? lines.length));
}

function readList(lines, order) {
  const all = lines.map(textOf).join('\n');
  const transactions = [];
  let heading = null;
  let section = [];
  const finish = () => {
    if (section.some((l) => l.cells.some((c) => c.rupee))) {
      for (const block of splitBlocks(section)) transactions.push(readListItem(block, order, heading, all));
    }
    section = [];
  };
  for (const line of lines) {
    const month = line.cells.map((c) => MONTH_HEADING.exec(c.text)).find(Boolean);
    if (month && !findDate(textOf(line))?.date) {
      finish();
      const number = findDate(`1 ${month[1]}`)?.month;
      heading = { month: number, year: month[2] ? Number(month[2]) : null };
      continue; // a total next to a month heading is not a payment
    }
    section.push(line);
  }
  finish();
  // Where received money is marked with +, everything unmarked was paid
  const marked = transactions.some((t) => t.signShown === 'in');
  return transactions.map(({ signShown, ...t }) => (t.direction || !marked ? t : { ...t, direction: 'out' }));
}

function readListItem(block, order, heading, all) {
  const cells = block.flatMap((l) => l.cells);
  const money = cells.find((c) => c.rupee);
  const words = block.map(textOf).join(' · ');
  const label = cells.find((c) => OUT.test(c.text) || IN.test(c.text));
  // 'Paid from <bank>' is how some apps mark money that went out
  const side = money.sign || (/\bpaid from\b/i.test(words) ? 'out' : !label ? null : OUT.test(label.text) ? 'out' : 'in');
  const inline = cells.map((c) => c.text.replace(side === 'in' ? FROM : TO, '')).find((t, i) => t !== cells[i].text && hasName(t));
  const name = inline || cells.find((c) => !c.rupee && hasName(c.text) && !LABEL.test(c.text) && !findDate(c.text) && !FAILED.test(c.text))?.text || '';
  const dated = block.map(textOf).find((t) => findDate(t)) || words;
  return build({
    ...dateFields(dated, order, heading),
    transactionTime: pictureTime(dated, words, all),
    amountPaise: paiseOf(money), amountText: money.text,
    direction: side, signShown: money.sign,
    counterparty: cleanName(name), upiId: (UPI_ID.exec(words) || []).slice(1).join('@').toLowerCase(),
    reference: findReference(block), failed: FAILED.test(words)
  }, words);
}

function readScreenshot(lines, { dateOrder } = {}) {
  markAmounts(lines);
  const money = lines.flatMap((l) => l.cells).filter((c) => c.rupee);
  if (!money.length) return { transactions: [], foundAmount: false };
  const amounts = new Set(money.map((c) => c.amount || c.text));
  const all = lines.map(textOf).join('\n');
  const receipt = amounts.size === 1 || /\b(transaction id|utr|upi ref|reference (no|id|number)|order id|debited from)\b/i.test(all) && money.length <= 4 && (all.match(/\b(paid to|received from)\b/gi) || []).length <= 1;
  return { transactions: receipt ? [readReceipt(lines, dateOrder)] : readList(lines, dateOrder), foundAmount: true };
}

module.exports = { readScreenshot };
