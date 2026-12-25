/**
 * Reads transactions from ordinary text: pasted messages, bank SMS, or a PDF without a table.
 * Every line that contains money becomes one transaction.
 */
const { parseAmount, findDate, findTime, CURRENCY, NUMBER } = require('./values');
const { finishRow, readDate, findDateOrder, FAILED } = require('./statement');

const MONEY = new RegExp(`(?:${CURRENCY}\\s*(${NUMBER}))|(?<![\\d,.])((?:\\d{1,3}(?:,\\d{2,3})+|\\d+)\\.\\d{2})(?![\\d])|(?<![\\d,.])(\\d{1,3}(?:,\\d{2,3})+)(?![\\d.])`, 'gi');
const PLAIN_NUMBER = /(?<![\w,./:-])(\d{1,7})(?![\w,/:-]|\.\d)/g;
const NOT_THE_AMOUNT = /(bal(ance)?|limit|avl|available|cashback|due)\W*(is|:|of)?\W*$/i;
const OUT = /\b(debited|debit|dr|paid|sent|spent|withdrawn|withdrawal|purchase|bought|gave|transferred to|payment (of|to))\b/i;
const IN = /\b(credited|credit|cr|received|deposited|deposit|refund(ed)?|got|salary|cashback)\b/i;

function findAmounts(line) {
  const amounts = [...line.matchAll(MONEY)]
    .filter((m) => !NOT_THE_AMOUNT.test(line.slice(0, m.index)))
    .map((m) => parseAmount(m[1] || m[2] || m[3])?.paise);
  if (amounts.length) return amounts;
  // 'paid 850 to Rahul': accept a bare number only when the words say it is money
  if (!OUT.test(line) && !IN.test(line)) return [];
  const date = findDate(line);
  const rest = date ? line.replace(date.text, ' ') : line;
  return [...rest.matchAll(PLAIN_NUMBER)].map((m) => parseAmount(m[1])?.paise);
}

function findDirection(line) {
  const out = line.search(OUT);
  const into = line.search(IN);
  if (out < 0 && into < 0) return null;
  // 'Rs 850 debited; RAHUL credited' is money out: the first word is about your account
  return into < 0 || (out >= 0 && out < into) ? 'out' : 'in';
}

function readPlainText(text, { dateOrder } = {}) {
  const lines = String(text).split(/\r?\n/).map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
  const { order, question } = findDateOrder(lines, { chosen: dateOrder });
  const transactions = [];
  const notUnderstood = [];

  for (const line of lines) {
    const amounts = findAmounts(line).filter(Boolean);
    if (!amounts.length) {
      if (notUnderstood.length < 50) notUnderstood.push(line.slice(0, 200));
      continue;
    }
    const different = [...new Set(amounts)];
    transactions.push(finishRow({
      ...readDate(line, order),
      ...(!findDate(line) && { dateText: '' }),
      transactionTime: findTime(line),
      // Two different amounts on one line: the user has to say which is right
      amountPaise: different.length === 1 ? different[0] : null,
      amountText: line.slice(0, 60),
      direction: findDirection(line),
      balancePaise: null, counterparty: '', upiId: '', reference: '',
      failed: FAILED.test(line)
    }, line));
  }
  return { transactions, notUnderstood, dateOrder: order || null, dateQuestion: question || null, newestFirst: null, foundTable: false };
}

module.exports = { readPlainText };
