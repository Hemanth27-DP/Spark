/**
 * Where the money went, for any period, always by the date it happened.
 *
 * One person's records are few enough to add up here in one pass. Every figure on the History
 * page and every answer to a question comes from the same loadRecords(), so they always agree.
 */
const Person = require('../models/Person');
const Account = require('../models/Account');
const { NEEDS_REVIEW } = require('../config/categories');
const { readTransactions } = require('./ledger');
const { listAccounts } = require('./accountService');
const { month, year, previous, includes } = require('../utils/periods');
const { addDays, today: todayNow } = require('../utils/dates');

const FIELDS = 'kind direction amountPaise accountId toAccountId category subcategory counterparty personId paymentMethod';

/**
 * What one transaction adds to each total. Refunds and reversals undo the total they belong to.
 * Transfers, card bills and balance corrections add nothing: the money did not come or go.
 */
function effect({ kind, direction, amountPaise: paise }) {
  switch (kind) {
    case 'expense': case 'loan_payment': return { report: 'spending', spending: paise, paid: paise };
    case 'investment': return { report: 'investment', invested: paise, paid: paise };
    case 'income': case 'interest': return { report: 'income', income: paise, received: paise };
    case 'refund': return { report: 'spending', spending: -paise, refunded: paise };
    case 'reversal': return direction === 'in'
      ? { report: 'spending', spending: -paise, refunded: paise }
      : { report: 'income', income: -paise, received: -paise };
    default: return { report: null };
  }
}

/** A person is known by their entry in People & Rules, or else by the exact name on the record. */
function whoIs(tx, people) {
  const person = tx.personId && people.get(String(tx.personId));
  if (person) return { who: `id:${person._id}`, name: person.name };
  const name = (tx.counterparty || '').trim();
  return name ? { who: `name:${name.toLowerCase()}`, name } : { who: '', name: '' };
}

async function loadRecords(userId) {
  const [transactions, people, accounts] = await Promise.all([
    readTransactions(userId, { fields: FIELDS }),
    Person.find({ userId }).select('name').lean(),
    Account.find({ userId }).select('type').lean()
  ]);
  const byId = new Map(people.map((p) => [String(p._id), p]));
  const cash = new Set(accounts.filter((a) => a.type === 'cash').map((a) => String(a._id)));
  const cards = new Set(accounts.filter((a) => a.type === 'credit_card').map((a) => String(a._id)));
  return transactions.map((tx) => ({
    ...tx, ...whoIs(tx, byId),
    category: tx.category || NEEDS_REVIEW,
    method: tx.paymentMethod || (cash.has(String(tx.accountId)) ? 'cash' : cards.has(String(tx.accountId)) ? 'credit_card' : 'unknown'),
    paid: 0, received: 0, refunded: 0, spending: 0, income: 0, invested: 0, ...effect(tx)
  }));
}

function select(records, period, f = {}) {
  return records.filter((r) => includes(period, r.transactionDate) &&
    (f.category === undefined || r.category === f.category) &&
    (f.subcategory === undefined || (r.subcategory || '') === f.subcategory) &&
    (f.who === undefined || r.who === f.who) &&
    (!f.method || (r.report && r.method === f.method)) &&
    (!f.accountId || [r.accountId, r.toAccountId].some((id) => String(id) === f.accountId)) &&
    (!f.report || r.report === f.report) &&
    (!f.side || r.direction === f.side) &&
    (f.minPaise === undefined || r.amountPaise >= f.minPaise) &&
    (f.maxPaise === undefined || r.amountPaise <= f.maxPaise));
}

const sum = (records, field) => records.reduce((total, r) => total + r[field], 0);
const totalsOf = (records) => {
  const [income, spending, invested] = ['income', 'spending', 'invested'].map((f) => sum(records, f));
  return { income, spending, invested, saved: income - spending, count: records.length };
};

/** Adds up one field per group, largest first. Groups that add up to zero are left out. */
function groupBy(records, keyOf, field, extra = () => ({})) {
  const groups = new Map();
  for (const r of records) {
    const key = keyOf(r);
    if (key == null || !r[field]) continue;
    const group = groups.get(key) || { key, amount: 0, count: 0, ...extra(r) };
    group.amount += r[field];
    group.count += 1;
    groups.set(key, group);
  }
  return [...groups.values()].filter((g) => g.amount).sort((a, b) => b.amount - a.amount);
}

function eachMonth(from, before) {
  const list = [];
  let [y, m] = from.split('-').map(Number);
  for (let p = month(y, m); p.from < before; p = month(y, m)) {
    list.push(p);
    m === 12 ? (y++, m = 1) : m++;
  }
  return list;
}

/** Up to 24 months of the period itself, or the 12 months that end with a short period. */
function monthsToShow(records, period, today) {
  const oldest = records.at(-1)?.transactionDate;
  if (!oldest) return [];
  // All time ends with the newest record: otherwise an old statement would show 24 empty months
  const end = !period.from ? addDays(records[0].transactionDate, 1) : period.before <= today ? period.before : addDays(today, 1);
  const months = eachMonth(period.from && period.from > oldest ? period.from : oldest, end);
  if (period.from === null || months.length > 24) return months.slice(-24);
  if (months.length >= 3) return months;
  const [y, m] = addDays(end, -1).split('-').map(Number);
  const start = y * 12 + (m - 1) - 11;
  const yearAgo = month(Math.floor(start / 12), (start % 12) + 1).from;
  return eachMonth(yearAgo > oldest ? yearAgo : oldest, end); // no empty months from before the first record
}

function dailySpending(records, period, today) {
  if (!period.from) return [];
  const end = period.before < addDays(today, 1) ? period.before : addDays(today, 1);
  const days = [];
  for (let d = period.from; d < end && days.length <= 31; d = addDays(d, 1)) days.push(d);
  if (days.length < 2 || days.length > 31) return [];
  const byDay = new Map(days.map((d) => [d, 0]));
  for (const r of records) byDay.set(r.transactionDate, (byDay.get(r.transactionDate) || 0) + r.spending);
  return days.map((d) => ({ date: d, spending: byDay.get(d) }));
}

async function getHistory(userId, period, filters, today = todayNow()) {
  const [records, accounts] = await Promise.all([loadRecords(userId), listAccounts(userId)]);
  const matching = select(records, { from: null, before: null }, filters); // every period, for the trends
  const chosen = select(matching, period);
  const earlier = previous(period, today);
  const line = (p) => ({ from: p.from, label: p.label, ...totalsOf(select(matching, p)) });
  const years = [...new Set(matching.filter((r) => r.report).map((r) => Number(r.transactionDate.slice(0, 4))))].sort();
  const names = (r) => ({ name: r.name });

  return {
    period,
    latest: matching[0]?.transactionDate || null, // where to look when the chosen period is empty
    totals: totalsOf(chosen),
    previous: earlier && { label: earlier.label, ...totalsOf(select(matching, earlier)) },
    months: monthsToShow(matching, period, today).map(line),
    years: years.map((y) => line(year(y))),
    days: dailySpending(chosen, period, today),
    categories: groupBy(chosen, (r) => r.category, 'spending'),
    subcategories: groupBy(chosen, (r) => (r.subcategory ? `${r.category}|${r.subcategory}` : null), 'spending', (r) => ({ category: r.category, name: r.subcategory })),
    incomeSources: groupBy(chosen, (r) => r.category, 'income'),
    paidTo: groupBy(chosen, (r) => r.who || null, 'paid', names),
    receivedFrom: groupBy(chosen, (r) => r.who || null, 'received', names),
    methods: groupBy(chosen, (r) => r.method, 'spending'),
    accounts: accounts.map((a) => ({ _id: a._id, name: a.name, type: a.type, balance: a.balancePaise }))
  };
}

module.exports = { loadRecords, select, sum, totalsOf, groupBy, getHistory };
