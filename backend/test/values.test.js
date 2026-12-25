const test = require('node:test');
const assert = require('node:assert/strict');
const { parseRupees, toRupees } = require('../utils/money');
const { isCalendarDate, dateTimeIn, parsePeriod } = require('../utils/dates');

test('rupees become exact paise', () => {
  for (const [input, paise] of [[850.5, 85050], ['100', 10000], [0.1, 10], [0.29, 29], [1.15, 115], ['0.01', 1], [99999999.99, 9999999999]]) {
    assert.equal(parseRupees(input), paise, String(input));
    assert.equal(toRupees(paise), Number(input));
  }
});

test('unclear amounts are refused, never rounded', () => {
  for (const bad of [0, -5, 1.999, 'abc', '', ' ', null, undefined, NaN, '1e5', '1,000', [100], {}, true, 1e21]) {
    assert.throws(() => parseRupees(bad), { name: 'AppError', status: 400 }, String(bad));
  }
  assert.equal(parseRupees(0, 'Cash', { allowZero: true }), 0);
});

test('only real calendar dates are accepted', () => {
  assert.ok(isCalendarDate('2025-11-15'));
  assert.ok(isCalendarDate('2024-02-29'));
  for (const bad of ['2025-02-29', '2025-13-01', '2025-04-31', '15/11/2025', '2025-1-5', '', null, 20251115]) assert.equal(isCalendarDate(bad), false, String(bad));
});

test('a moment is read in the chosen time zone', () => {
  const moment = new Date('2026-12-24T20:30:00Z');
  assert.deepEqual(dateTimeIn(moment), { date: '2026-12-25', time: '02:00' });
  assert.equal(dateTimeIn(moment, 'America/New_York').date, '2026-12-24');
});

test('periods cover a month, a year or all time', () => {
  assert.deepEqual(parsePeriod({ month: '12', year: '2025' }), { from: '2025-12-01', before: '2026-01-01' });
  assert.deepEqual(parsePeriod({ year: '2025' }), { from: '2025-01-01', before: '2026-01-01' });
  assert.equal(parsePeriod({}), null);
  assert.throws(() => parsePeriod({ month: '3' }), { status: 400 });
  assert.throws(() => parsePeriod({ month: '13', year: '2025' }), { status: 400 });
});
