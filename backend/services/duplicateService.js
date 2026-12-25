/**
 * Finds saved transactions that an imported row may repeat, and the other half of
 * transfers between the user's own accounts. It only points them out: the user decides.
 */
const { readTransactions } = require('./ledger');
const { addDays, daysBetween } = require('../utils/dates');

const NEARBY_DAYS = 3;

// Banks pad the same reference differently: 0000532112345678 and 532112345678
function normalReference(value) {
  const text = String(value || '').toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^0+/, '');
  return text.length >= 6 ? text : '';
}
const isUpiReference = (ref) => /^\d{12}$/.test(ref);

/** Did this transaction put money into the account, or take it out? */
function sideFor(tx, accountId) {
  if (tx.direction !== 'move') return tx.direction;
  if (tx.accountId.equals(accountId)) return 'out';
  return tx.toAccountId.equals(accountId) ? 'in' : null;
}

function compare(row, tx, accountId) {
  const { fields } = row;
  const touches = tx.accountId.equals(accountId) || tx.toAccountId?.equals(accountId);
  if (sideFor(tx, accountId) !== fields.side) return null;
  if (tx.fingerprint && tx.fingerprint === row.fingerprint) return { score: 3, why: 'the same line was imported before' };

  const [a, b] = [normalReference(fields.reference), normalReference(tx.reference)];
  if (a && a === b) return { score: 3, why: 'it has the same reference number' };
  if (isUpiReference(a) && isUpiReference(b)) return null; // two different payments

  const days = daysBetween(fields.transactionDate, tx.transactionDate);
  const balance = row.extracted.balancePaise;
  if (touches && balance != null && tx.balanceAfterPaise != null) {
    // Two lines of the same account with different running balances are two payments
    return balance === tx.balanceAfterPaise && days === 0 ? { score: 3, why: 'the date, amount and balance are the same' } : null;
  }
  if (days === 0) return { score: 2, why: 'the date and amount are the same' };
  return days === 1 ? { score: 1, why: 'the amount is the same and the date is one day apart' } : null;
}

function isOtherHalf(row, tx, accountId, transferAccounts) {
  if (tx.direction === 'move' || tx.accountId.equals(accountId) || !transferAccounts.has(String(tx.accountId))) return false;
  if (!['income', 'expense'].includes(tx.kind) || tx.direction === row.fields.side) return false;
  const [a, b] = [normalReference(row.fields.reference), normalReference(tx.reference)];
  if (a && a === b) return true;
  return !(isUpiReference(a) && isUpiReference(b)) && daysBetween(row.fields.transactionDate, tx.transactionDate) <= 2;
}

/**
 * Returns a Map of row id -> match. Each saved transaction matches one row at most,
 * so two equal cups of tea on one day are not both blamed on one saved cup.
 */
async function findMatches(userId, account, accounts, rows) {
  const matches = new Map();
  const usable = rows.filter((r) => r.fields.amountPaise && r.fields.transactionDate && r.fields.side);
  if (!usable.length) return matches;

  const dates = usable.map((r) => r.fields.transactionDate).sort();
  const [first, last] = [addDays(dates[0], -NEARBY_DAYS), addDays(dates.at(-1), NEARBY_DAYS)];
  const own = new Set(usable.map((r) => String(r._id)));
  const saved = await readTransactions(userId, {
    fields: 'kind direction amountPaise accountId toAccountId reference fingerprint balanceAfterPaise counterparty',
    where: (tx) => tx.kind !== 'adjustment' && tx.transactionDate >= first && tx.transactionDate <= last && !own.has(String(tx._id))
  });

  const byAmount = new Map();
  for (const tx of saved) byAmount.set(tx.amountPaise, [...(byAmount.get(tx.amountPaise) || []), tx]);
  const names = new Map(accounts.map((a) => [String(a._id), a.name]));

  const pairs = usable.flatMap((row) => (byAmount.get(row.fields.amountPaise) || [])
    .map((tx) => ({ row, tx, found: compare(row, tx, account._id) })).filter((p) => p.found));
  pairs.sort((a, b) => b.found.score - a.found.score);
  const used = new Set();
  const take = ({ row, tx }, match) => {
    if (matches.has(String(row._id)) || used.has(String(tx._id))) return;
    used.add(String(tx._id));
    matches.set(String(row._id), { transactionId: String(tx._id), date: tx.transactionDate, name: tx.counterparty, ...match });
  };
  for (const pair of pairs) take(pair, { type: 'duplicate', why: pair.found.why });

  for (const row of usable) {
    for (const tx of byAmount.get(row.fields.amountPaise) || []) {
      if (isOtherHalf(row, tx, account._id, names)) take({ row, tx }, { type: 'otherHalf', accountName: names.get(String(tx.accountId)) });
    }
  }
  return matches;
}

/** The same line twice in one file, for example when a page is repeated. */
function findRepeats(rows) {
  const seen = new Map();
  const repeats = new Map();
  for (const row of rows) {
    const { extracted: e, fields } = row;
    const reference = normalReference(fields.reference);
    if (!fields.amountPaise || (e.balancePaise == null && !reference)) continue;
    const key = [e.dateText, fields.side, fields.amountPaise, e.balancePaise, reference].join('|');
    if (seen.has(key)) repeats.set(String(row._id), { type: 'duplicate', rowNumber: seen.get(key), why: `it appears twice in this file, also as number ${seen.get(key)}` });
    else seen.set(key, row.rowNumber);
  }
  return repeats;
}

module.exports = { findMatches, findRepeats };
