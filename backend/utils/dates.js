/**
 * A transaction happens on a calendar day, so it is stored as text: '2025-11-15'.
 * Unlike a timestamp, that text means the same day in every time zone,
 * and it sorts and compares correctly as plain text.
 */
const { AppError } = require('./errors');

const DEFAULT_TIME_ZONE = 'Asia/Kolkata';
const pad = (n) => String(n).padStart(2, '0');

function isCalendarDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  if (y < 1970 || y > 2100) return false;
  // Rejects dates that do not exist, such as 30 February
  const check = new Date(Date.UTC(y, m - 1, d));
  return check.getUTCMonth() === m - 1 && check.getUTCDate() === d;
}

function parseCalendarDate(value) {
  if (!isCalendarDate(value)) throw new AppError(400, 'A valid date is required, in the form YYYY-MM-DD');
  return value;
}

// Splits a moment into the calendar date and clock time seen in a time zone
function dateTimeIn(moment, timeZone = DEFAULT_TIME_ZONE) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone, hourCycle: 'h23',
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit'
  }).formatToParts(moment);
  const get = (type) => parts.find((p) => p.type === type).value;
  return { date: `${get('year')}-${get('month')}-${get('day')}`, time: `${get('hour')}:${get('minute')}` };
}

const today = (timeZone) => dateTimeIn(new Date(), timeZone).date;

const toUtc = (date) => Date.parse(`${date}T00:00:00Z`);
const addDays = (date, days) => new Date(toUtc(date) + days * 86_400_000).toISOString().slice(0, 10);
const daysBetween = (a, b) => Math.abs(toUtc(a) - toUtc(b)) / 86_400_000;

// '2025-11-15' -> '15 Nov 2025'
const readableDate = (date) => new Date(toUtc(date)).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

/**
 * Turns ?month=11&year=2025 into { from: '2025-11-01', before: '2025-12-01' }.
 * Year alone covers the whole year; neither means all time (null).
 */
function parsePeriod({ month, year } = {}) {
  const given = (v) => v != null && v !== '';
  if (!given(month) && !given(year)) return null;
  if (!given(year)) throw new AppError(400, 'Choose a year together with the month');

  const y = Number(year);
  if (!Number.isInteger(y) || y < 1970 || y > 2100) throw new AppError(400, 'Invalid year');
  if (!given(month)) return { from: `${y}-01-01`, before: `${y + 1}-01-01` };

  const m = Number(month);
  if (!Number.isInteger(m) || m < 1 || m > 12) throw new AppError(400, 'Invalid month');
  return { from: `${y}-${pad(m)}-01`, before: m === 12 ? `${y + 1}-01-01` : `${y}-${pad(m + 1)}-01` };
}

module.exports = { DEFAULT_TIME_ZONE, isCalendarDate, parseCalendarDate, dateTimeIn, today, addDays, daysBetween, readableDate, parsePeriod };
