/**
 * Works out what each column of a statement means from its heading.
 * Banks use different words for the same thing, so this matches meaning, not a bank.
 */
const clean = (text) => String(text ?? '').toLowerCase().replace(/[^a-z0-9/&]+/g, ' ').trim();

// Checked from top to bottom; the first match wins
const MEANINGS = [
  ['type', /^(type|dr ?\/ ?cr|cr ?\/ ?dr|dr cr|cr dr|debit ?\/ ?credit|credit ?\/ ?debit|d ?\/ ?c|(transaction|txn|tran) type|transaction mode|nature)$/],
  ['valueDate', /\bvalue (date|dt)\b/],
  ['time', /^(transaction |txn )?time$/],
  ['date', /\b(date|dated)\b|^(txn|tran|transaction) dt$/],
  ['balance', /\bbalance\b|\bbal\b/],
  ['reference', /\b(ref|reference|utr|rrn|chq|cheque|instrument)\b|\b(transaction|txn|tran|order|upi) ?(id|no|number)\b/],
  ['debit', /\b(withdrawals?|withdrawn|debits?|debited|dr|paid out|money out|spent|outflow)\b/],
  ['credit', /\b(deposits?|deposited|credits?|credited|cr|paid in|money in|inflow|received amount)\b/],
  ['amount', /\b(amount|amt)\b/],
  ['upiId', /\b(upi|vpa)\b/],
  ['status', /\bstatus\b/],
  ['sender', /^(from|sender|sender name|received from|paid by)$/],
  ['receiver', /^(to|receiver|receiver name|recipient|payee|paid to|beneficiary|beneficiary name|merchant|merchant name)$/],
  ['name', /^(name|party|party name|person|counterparty|to ?\/ ?from|from ?\/ ?to)$/],
  ['narration', /\b(narration|description|particulars?|details?|remarks?|note|notes|activity|transactions?)\b/]
];

function meaningOf(heading) {
  const text = clean(heading);
  if (!text || text.length > 45) return null;
  const found = MEANINGS.find(([, pattern]) => pattern.test(text));
  return found ? found[0] : null;
}

/**
 * ['Date', 'Narration', 'Withdrawal Amt.'] -> { date: 0, narration: 1, debit: 2 }
 * Returns null unless the row can really head a list of transactions:
 * it needs a date and at least one money column.
 */
function readHeading(cells) {
  const map = {};
  cells.forEach((cell, index) => {
    const meaning = /\d{2}/.test(cell || '') ? null : meaningOf(cell);
    if (meaning && !(meaning in map)) map[meaning] = index;
  });
  if (!('date' in map) && 'valueDate' in map) { map.date = map.valueDate; delete map.valueDate; }
  const hasMoney = 'debit' in map || 'credit' in map || 'amount' in map;
  return 'date' in map && hasMoney ? map : null;
}

module.exports = { readHeading, meaningOf };
