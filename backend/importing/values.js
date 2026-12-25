/**
 * Reads amounts and dates the way statements write them.
 * Anything unclear is reported as unclear. Nothing here guesses.
 */
const { isCalendarDate } = require('../utils/dates');

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const pad = (n) => String(n).padStart(2, '0');

const CURRENCY = '(?:₹|rs\\.?|inr)';
const NUMBER = '(?:\\d{1,3}(?:,\\d{2,3})+|\\d+)(?:\\.\\d{1,2})?';
const AMOUNT = new RegExp(`^(\\()?\\s*([+\\-−–])?\\s*${CURRENCY}?\\s*([+\\-−–])?\\s*(${NUMBER})\\s*\\)?\\s*(?:/-)?\\s*\\(?(cr|dr|credit|debit|c|d)?\\.?\\)?$`, 'i');

/**
 * '₹1,250.50 Dr' -> { paise: 125050, side: 'out', negative: false }
 * side comes only from a printed Cr/Dr. Returns null if the text is not exactly one amount.
 */
function parseAmount(text) {
  const match = AMOUNT.exec(String(text ?? '').replace(/\u00a0/g, ' ').trim());
  if (!match) return null;
  const [, bracket, sign1, sign2, digits, marker] = match;
  const [rupees, decimals = ''] = digits.replace(/,/g, '').split('.');
  const paise = Number(rupees) * 100 + Number(decimals.padEnd(2, '0'));
  if (!Number.isSafeInteger(paise)) return null;
  const sign = sign1 || sign2;
  return {
    paise,
    side: marker ? (/^c/i.test(marker) ? 'in' : 'out') : null,
    negative: Boolean(bracket) || Boolean(sign && sign !== '+'),
    signed: Boolean(bracket || sign)
  };
}

const fullYear = (y) => (y.length === 2 ? 2000 + Number(y) : Number(y));
const toDate = (y, m, d) => {
  const date = `${y}-${pad(m)}-${pad(d)}`;
  return isCalendarDate(date) ? date : null;
};

const MONTH_NAME = '(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*';
const YEAR = "'?(\\d{4}|\\d{2})";
const PATTERNS = [
  // 2025-11-15
  { regex: /(?<!\d)(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?!\d)/, read: ([y, m, d]) => ({ date: toDate(y, m, d) }) },
  // 15 Nov 2025, 15-Nov-25, 15th November, 2025
  { regex: new RegExp(`(?<![\\d.])(\\d{1,2})(?:st|nd|rd|th)?[\\s\\-/.,]*${MONTH_NAME}\\.?[\\s\\-/.,]*${YEAR}(?![\\d:.])(?!\\s*(?:am|pm)\\b)`, 'i'),
    read: ([d, name, y]) => ({ date: toDate(fullYear(y), monthNumber(name), d) }) },
  // Nov 15, 2025
  { regex: new RegExp(`\\b${MONTH_NAME}\\.?\\s*(\\d{1,2})(?:st|nd|rd|th)?[\\s,]+${YEAR}(?![\\d:.])(?!\\s*(?:am|pm)\\b)`, 'i'),
    read: ([name, d, y]) => ({ date: toDate(fullYear(y), monthNumber(name), d) }) },
  // 05/11/2025: day first in India, month first in some exports
  { regex: /(?<![\d/.-])(\d{1,2})([-/.])(\d{1,2})\2(\d{4}|\d{2})(?!\d)/, read: readNumeric },
  // 15 Nov or Nov 15, with no year printed
  { regex: new RegExp(`(?<![\\d.])(\\d{1,2})(?:st|nd|rd|th)?\\s*${MONTH_NAME}\\b`, 'i'), read: ([d, name]) => withoutYear(monthNumber(name), d) },
  { regex: new RegExp(`\\b${MONTH_NAME}\\s*(\\d{1,2})(?:st|nd|rd|th)?\\b(?!:)`, 'i'), read: ([name, d]) => withoutYear(monthNumber(name), d) }
];

const monthNumber = (name) => MONTHS.indexOf(name.slice(0, 3).toLowerCase()) + 1;

function withoutYear(month, day) {
  if (!toDate(2024, month, day)) return { date: null };
  return { date: null, missingYear: true, month: Number(month), day: Number(day) };
}

function readNumeric([a, , b, y], order) {
  const year = fullYear(y);
  const dayFirst = toDate(year, b, a);
  const monthFirst = toDate(year, a, b);
  if (dayFirst && monthFirst && dayFirst !== monthFirst) {
    if (order === 'dmy') return { date: dayFirst };
    if (order === 'mdy') return { date: monthFirst };
    return { date: null, dayFirst, monthFirst };
  }
  // Only one reading is a real date, so it also shows which order the file uses
  return { date: dayFirst || monthFirst, ...(dayFirst !== monthFirst && { order: dayFirst ? 'dmy' : 'mdy' }) };
}

/**
 * Finds the first date in a text.
 * -> { date, text, index } when clear
 * -> { date: null, dayFirst, monthFirst } when 05/11 could be either
 * -> { date: null, missingYear, month, day } when no year is printed
 * -> null when there is no date
 */
function findDate(text, order) {
  const source = String(text ?? '');
  for (const { regex, read } of PATTERNS) {
    const match = regex.exec(source);
    if (!match) continue;
    const found = read(match.slice(1), order);
    if (found.date || found.dayFirst || found.missingYear) return { ...found, text: match[0], index: match.index };
  }
  return null;
}

// '7:21 PM' -> '19:21'
function findTime(text) {
  const match = /(?<![\d:])(\d{1,2})[:.](\d{2})(?:[:.]\d{2})?\s*([ap])\.?\s?m\b/i.exec(text ?? '') ||
                /(?<![\d:])([01]?\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?(?![\d:])/.exec(text ?? '');
  if (!match) return null;
  let hour = Number(match[1]);
  if (match[3]) {
    if (hour < 1 || hour > 12) return null;
    hour = (hour % 12) + (match[3].toLowerCase() === 'p' ? 12 : 0);
  }
  return Number(match[2]) < 60 ? `${pad(hour)}:${match[2]}` : null;
}

module.exports = { parseAmount, findDate, findTime, CURRENCY, NUMBER };
