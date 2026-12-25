/**
 * Periods such as "last month" or "15 Nov 2025 to 3 Dec 2025", always as calendar days.
 * { from, before, label } covers from (included) up to before (not included). All time has neither.
 */
const { addDays, daysBetween, readableDate, today: todayNow } = require('./dates');

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const pad = (n) => String(n).padStart(2, '0');
const parts = (date) => date.split('-').map(Number);

const day = (date) => ({ from: date, before: addDays(date, 1), label: readableDate(date), unit: 'day' });
const month = (y, m) => ({ from: `${y}-${pad(m)}-01`, before: m === 12 ? `${y + 1}-01-01` : `${y}-${pad(m + 1)}-01`, label: `${MONTHS[m - 1]} ${y}`, unit: 'month' });
const year = (y) => ({ from: `${y}-01-01`, before: `${y + 1}-01-01`, label: String(y), unit: 'year' });
function range(from, last) {
  const [y, m, d] = parts(from);
  const before = addDays(last, 1);
  // A whole month or year chosen by its dates is that month or year
  if (d === 1 && m === 1 && before === year(y).before) return year(y);
  if (d === 1 && before === month(y, m).before) return month(y, m);
  return { from, before: addDays(last, 1), label: from === last ? readableDate(from) : `${readableDate(from)} to ${readableDate(last)}`, unit: 'range' };
}
const allTime = () => ({ from: null, before: null, label: 'All time', unit: 'all' });

/** Weeks start on Monday. */
function week(date) {
  const start = addDays(date, -((new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7));
  return { ...range(start, addDays(start, 6)), unit: 'week' };
}

/** The same day some months earlier, or the last day of that month when it is shorter. */
function monthsBefore(date, count) {
  const [y, m, d] = parts(date);
  const index = y * 12 + (m - 1) - count;
  const target = month(Math.floor(index / 12), (index % 12) + 1);
  const last = addDays(target.before, -1);
  const same = `${target.from.slice(0, 8)}${pad(d)}`;
  return same < last ? same : last;
}

const PRESETS = {
  today: (t) => day(t),
  yesterday: (t) => day(addDays(t, -1)),
  'this-week': (t) => week(t),
  'last-week': (t) => week(addDays(t, -7)),
  'this-month': (t) => month(...parts(t)),
  'last-month': (t) => month(...parts(monthsBefore(t, 1))),
  'this-year': (t) => year(parts(t)[0]),
  'last-year': (t) => year(parts(t)[0] - 1),
  all: () => allTime()
};

/**
 * What to compare a period with: the one just before it. A period that is still running is
 * compared with the same number of days, so 25 days are never set against a full month.
 */
function previous(period, today = todayNow()) {
  const [y, m] = period.from ? parts(period.from) : [];
  const before = {
    day: () => day(addDays(period.from, -1)),
    week: () => week(addDays(period.from, -7)),
    month: () => (m === 1 ? month(y - 1, 12) : month(y, m - 1)),
    year: () => year(y - 1)
  }[period.unit]?.();
  if (!before) return null;
  if (today < period.from || addDays(today, 1) >= period.before) return before;
  const last = addDays(before.from, daysBetween(period.from, today));
  return last < addDays(before.before, -1) ? { ...range(before.from, last), unit: 'range' } : before;
}

const includes = (period, date) => (!period.from || date >= period.from) && (!period.before || date < period.before);

module.exports = { MONTHS, PRESETS, day, month, year, range, allTime, week, monthsBefore, previous, includes };
