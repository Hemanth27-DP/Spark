/**
 * Reads the filters shared by History and the transaction list from the address (?preset=last-month&category=...).
 */
const { PRESETS, month, year, range, allTime } = require('../utils/periods');
const { parseCalendarDate, parsePeriod, today } = require('../utils/dates');
const { parseRupees } = require('../utils/money');
const { readText } = require('./transactionValidator');
const { AppError } = require('../utils/errors');

const METHODS = ['cash', 'upi', 'debit_card', 'credit_card', 'bank_transfer', 'other', 'unknown'];
const given = (v) => v != null && v !== '';

function parseHistoryPeriod(query) {
  if (given(query.preset)) {
    if (!Object.hasOwn(PRESETS, query.preset)) throw new AppError(400, 'Unknown period');
    return PRESETS[query.preset](today());
  }
  if (given(query.from) || given(query.to)) {
    const from = parseCalendarDate(query.from);
    const to = parseCalendarDate(query.to);
    if (from > to) throw new AppError(400, 'The first date must be before the last one');
    return range(from, to);
  }
  if (!parsePeriod(query)) return allTime();
  return given(query.month) ? month(Number(query.year), Number(query.month)) : year(Number(query.year));
}

function parseFilters(query) {
  const filters = {};
  for (const [key, max] of [['category', 100], ['subcategory', 100], ['who', 260], ['accountId', 24]]) {
    if (query[key] !== undefined) filters[key] = readText(query[key], 'Filter', max);
  }
  if (given(query.method)) {
    if (!METHODS.includes(query.method)) throw new AppError(400, 'Unknown payment method');
    filters.method = query.method;
  }
  if (given(query.report)) {
    if (!['income', 'spending', 'investment'].includes(query.report)) throw new AppError(400, 'Unknown filter');
    filters.report = query.report;
  }
  if (given(query.side)) {
    if (!['in', 'out'].includes(query.side)) throw new AppError(400, 'Unknown filter');
    filters.side = query.side;
  }
  if (given(query.min)) filters.minPaise = parseRupees(query.min, 'Smallest amount', { allowZero: true });
  if (given(query.max)) filters.maxPaise = parseRupees(query.max, 'Largest amount');
  return filters;
}

module.exports = { parseHistoryPeriod, parseFilters };
