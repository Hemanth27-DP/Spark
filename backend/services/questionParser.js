/**
 * Turns a typed question into a period, a subject and what is being asked, with plain rules.
 * Nothing is sent to an AI service. A word that is not understood is reported, never ignored,
 * because ignoring it would give a confident answer to a different question.
 */
const { MONTHS, day, month, year, range, allTime, monthsBefore, PRESETS } = require('../utils/periods');
const { addDays, isCalendarDate } = require('../utils/dates');

const MONTH = 'january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sept|sep|oct|nov|dec';
const DAY = '\\d{1,2}(?:st|nd|rd|th)?';
const POINT = `(?:(?:${DAY})\\s+(?:of\\s+)?(?:${MONTH})(?:,?\\s+20\\d\\d)?|(?:${MONTH})\\s+(?:${DAY})(?!\\d)(?:,?\\s+20\\d\\d)?|(?:${MONTH})(?:,?\\s+20\\d\\d)?|20\\d\\d-\\d\\d-\\d\\d|\\d{1,2}[/-]\\d{1,2}[/-]20\\d\\d|20\\d\\d)`;
const monthNumber = (name) => MONTHS.findIndex((m) => m.toLowerCase().startsWith(name.slice(0, 3))) + 1;
const pad = (n) => String(n).padStart(2, '0');

/** Reads '15 nov 2025', 'november', '2025'. A missing year means the most recent one that is not in the future. */
function readPoint(text, today, { skipCurrent = false, defaultYear } = {}) {
  const [thisYear, thisMonth] = today.split('-').map(Number);
  const iso = /^20\d\d-\d\d-\d\d$/.test(text) ? text : /^(\d{1,2})[/-](\d{1,2})[/-](20\d\d)$/.exec(text)?.slice(1).reverse().map((n, i) => (i ? pad(n) : n)).join('-');
  if (iso) return isCalendarDate(iso) ? { ...day(iso), hasYear: true } : null;
  if (/^20\d\d$/.test(text)) return { ...year(Number(text)), hasYear: true };
  const m = monthNumber(new RegExp(`(${MONTH})`).exec(text)[1]);
  const givenYear = Number(/20\d\d/.exec(text)?.[0]) || defaultYear;
  const d = Number(/(?<!\d)(\d{1,2})(?:st|nd|rd|th)?(?!\d)/.exec(text)?.[1]) || null;
  if (d) {
    const date = (y) => `${y}-${pad(m)}-${pad(d)}`;
    const y = givenYear || (date(thisYear) <= today ? thisYear : thisYear - 1);
    return isCalendarDate(date(y)) ? { ...day(date(y)), hasYear: Boolean(givenYear) } : null;
  }
  const y = givenYear || (m < thisMonth || (m === thisMonth && !skipCurrent) ? thisYear : thisYear - 1);
  return { ...month(y, m), hasYear: Boolean(givenYear) };
}

/** Finds every period in the text and removes it. 'last november' in December 2026 is November 2026. */
function takePeriods(input, today) {
  const found = [];
  let text = input;
  const take = (pattern, read) => {
    text = text.replace(new RegExp(pattern, 'g'), (match, ...groups) => {
      const period = read(...groups);
      if (!period) return match;
      found.push({ period, index: groups.find((g) => typeof g === 'number') });
      return ' '.repeat(match.length); // same length, so the order of the periods is kept
    });
  };
  const thisYear = Number(today.slice(0, 4));

  take(`\\b(?:from|between)\\s+(${POINT})\\s+(?:to|and|till|until|-)\\s+(${POINT})\\b`, (a, b) => {
    const end = readPoint(b, today);
    if (!end) return null;
    const endYear = Number(end.from.slice(0, 4));
    let start = readPoint(a, today, { defaultYear: endYear });
    if (start && start.from > end.from) start = readPoint(a, today, { defaultYear: endYear - 1 });
    return start && start.from <= end.from ? range(start.from, addDays(end.before, -1)) : null;
  });
  take(`\\blast years?(?:'s| 's)?\\s+(${MONTH})\\b(?! 20)`, (m) => month(thisYear - 1, monthNumber(m)));
  take(`\\b(${MONTH})\\s+(?:of\\s+|in\\s+)?last year\\b`, (m) => month(thisYear - 1, monthNumber(m)));
  take(`\\b(${MONTH})\\s+(?:of\\s+|in\\s+)?this year\\b`, (m) => month(thisYear, monthNumber(m)));
  take(`\\b(?:last|previous|past)\\s+(${POINT})\\b`, (p) => readPoint(p, today, { skipCurrent: true }));
  // 'may' is also an ordinary word, so on its own it needs 'in', 'on' or 'this' before it
  take(`\\b(?:in|on|during|for|this|of|since)\\s+(${POINT})\\b`, (p) => readPoint(p, today));
  take(`\\b(?!may\\b(?!\\s+(?:20\\d\\d|\\d)))(${POINT})\\b`, (p) => readPoint(p, today));
  take('\\b(?:last|past|previous)\\s+(\\d{1,3})\\s+(day|week|month|year)s?\\b', (n, unit) => {
    const count = Number(n);
    if (!count) return null;
    const from = unit === 'day' ? addDays(today, 1 - count) : unit === 'week' ? addDays(today, 1 - 7 * count) : addDays(monthsBefore(today, unit === 'year' ? count * 12 : count), 1);
    return range(from, today);
  });
  take('\\bday before yesterday\\b', () => day(addDays(today, -2)));
  take('\\b(today|yesterday)\\b', (w) => PRESETS[w](today));
  take('\\b(this|current|last|previous)\\s+(week|month|year)\\b', (which, unit) => PRESETS[`${/this|current/.test(which) ? 'this' : 'last'}-${unit}`](today));
  take('\\b(all time|ever|overall|in total|so far|till now|until now)\\b', () => allTime());
  const periods = found.sort((a, b) => a.index - b.index).map((f) => f.period);
  // 'so far this month' means this month
  const dated = periods.filter((p) => p.from);
  return { periods: dated.length ? dated : periods.slice(0, 1), text };
}

const NUMBER = '(?:₹|rs\\.?|inr)?\\s*(\\d[\\d,]*(?:\\.\\d{1,2})?)\\s*(k|thousand|lakhs?|lacs?)?(?:\\s*(?:rupees|rs|/-))?';
const toPaise = (digits, unit) => Math.round(Number(digits.replace(/,/g, '')) * (/^(k|t)/.test(unit || '') ? 1000 : unit ? 100000 : 1) * 100);

function takeAmounts(input) {
  const limits = {};
  const text = input
    .replace(new RegExp(`\\bbetween\\s+${NUMBER}\\s+and\\s+${NUMBER}(?=\\W|$)`), (m, a, ua, b, ub) => { limits.minPaise = toPaise(a, ua); limits.maxPaise = toPaise(b, ub); return ' '; })
    .replace(new RegExp(`(\\b(?:above|over|more than|greater than|exceeding|bigger than)|>)\\s*${NUMBER}(?=\\W|$)`), (m, w, a, u) => { limits.minPaise = toPaise(a, u) + 1; return ' '; })
    .replace(new RegExp(`(\\b(?:at least|minimum|from)|>=)\\s*${NUMBER}(?=\\W|$)`), (m, w, a, u) => { limits.minPaise = toPaise(a, u); return ' '; })
    .replace(new RegExp(`(\\b(?:below|under|less than|smaller than)|<)\\s*${NUMBER}(?=\\W|$)`), (m, w, a, u) => { limits.maxPaise = toPaise(a, u) - 1; return ' '; });
  return { limits, text };
}

// Everyday words for the built-in names
const ALSO_CALLED = {
  food: 'Food & Dining', dining: 'Food & Dining', transport: 'Transportation', petrol: 'Fuel', diesel: 'Fuel', taxis: 'Taxi', cab: 'Taxi', cabs: 'Taxi',
  clothes: 'Clothing', dress: 'Clothing', health: 'Healthcare', medical: 'Healthcare', medicine: 'Medicines', movie: 'Movies', grocery: 'Groceries',
  restaurants: 'Restaurant', utilities: 'Housing & Utilities', housing: 'Housing & Utilities', fees: 'College Fees', gifts: 'Gifts Received', interest: 'Interest Received'
};
const METHOD_WORDS = { upi: 'upi', cash: 'cash', 'debit card': 'debit_card', 'credit card': 'credit_card', 'bank transfer': 'bank_transfer' };

const IGNORED = new Set(`how much many did do does i me my mine myself we us our you spend spent spending spends pay paid pays paying payment payments expense expenses
  money cash total totals amount amounts rupees rupee rs inr have has had the a an in on at to for from of by with and or is was were are be been it that this these those there what whats
  which who whom whose person people someone shop shops store merchant merchants send sent sends receive received receives receiving get got gets give gave gives given earn earned income
  incomes save saved saves saving savings most highest biggest largest top maximum max more least all any every each show list see find tell give display transaction transactions record records entry entries
  compare compared comparison vs versus against difference between than made make makes done during month months year years week weeks day days date so far till until now please can could would will
  category categories thing things where go went goes come came back net out both only just about using via through mode purchase purchases purchased buy bought cost costs history summary report
  total's details detail breakdown overall altogether may not`.split(/\s+/));

const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const plain = (text) => text.toLowerCase().replace(/\bwho much\b/g, 'how much').replace(/&/g, ' and ').replace(/[’`]/g, "'").replace(/[^\p{L}\p{N}₹.,'<>=/@-]+/gu, ' ').replace(/[.,](?!\d)/g, ' ').replace(/\s+/g, ' ').trim();
const wordsOf = (text) => plain(text).split(/[^\p{L}\p{N}]+/u).filter(Boolean);

/**
 * names: { categories: ['Shopping', ...], people: [{ who, name }] }
 */
function parseQuestion(question, names, today) {
  const original = plain(question);
  const { periods, text: afterPeriods } = takePeriods(original, today);
  const { limits, text: afterAmounts } = takeAmounts(afterPeriods);
  let rest = ` ${afterAmounts.replace(/'s\b/g, '').replace(/\s+/g, ' ')} `;
  const has = (pattern) => pattern.test(original);

  let method = null;
  for (const [words, code] of Object.entries(METHOD_WORDS)) {
    if (!method && new RegExp(`\\b(?:by|using|via|through|in|with|from)\\s+(?:my\\s+)?${words}\\b|\\b${words}\\s+(?:payments?|spending|transactions?|expenses?)\\b`).test(rest)) {
      method = code;
      rest = rest.replace(new RegExp(`\\b${words}\\b`), ' ');
    }
  }

  // The longest category name wins, so 'food delivery' is not read as 'food'
  let category = null;
  const known = [...names.categories.map((name) => [plain(name), name]), ...Object.entries(ALSO_CALLED).filter(([, name]) => names.categories.includes(name))]
    .sort((a, b) => b[0].length - a[0].length);
  const exactPerson = names.people.find((p) => rest.includes(` ${plain(p.name)} `));
  if (!exactPerson) {
    for (const [words, name] of known) {
      if (IGNORED.has(words)) continue;
      const pattern = new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(words)}(?![\\p{L}\\p{N}])`, 'u');
      if (pattern.test(rest)) { category = name; rest = rest.replace(pattern, ' '); break; }
    }
  }

  const left = wordsOf(rest).filter((word) => !IGNORED.has(word));
  let people = [];
  if (left.length) {
    people = names.people.filter((p) => { const parts = wordsOf(p.name); return left.every((word) => parts.includes(word)); });
    const exact = people.filter((p) => plain(p.name) === left.join(' '));
    if (exact.length) people = exact;
  }
  const unknown = people.length ? [] : left;

  const toMe = has(/\b(sen[dt]|gave|give|given|paid|pays?|transferred|returned) (?:it |money )?(?:to )?me\b/);
  const wantsIn = toMe || has(/\b(receiv\w*|earn\w*|incomes?|got|get)\b/);
  const wantsOut = !toMe && has(/\b(spen[dt]\w*|pay|paid|pays|payments?|expenses?|cost|gave|give|sen[dt]|bought|buy|purchased?|purchases)\b/);
  const most = has(/\b(most|highest|biggest|largest|top|maximum|max)\b/);
  const asksWho = has(/\b(who|whom)\b|\b(person|people|shops?|merchants?|store)\b/);

  let intent;
  if (periods.length > 1 || has(/\bcompare|\bversus\b|\bvs\b/)) intent = 'compare';
  else if (asksWho && !people.length && !category) intent = 'rankPeople';
  else if (most && has(/\b(biggest|largest|highest)\s+(single\s+)?(expense|purchase|payment|transaction)s?\b/)) intent = 'largest';
  else if (most && !people.length && !category) intent = 'rankCategories';
  else if (has(/\bsav(e|ed|es|ing|ings)\b/) && !people.length && !category) intent = 'saved';
  else if (people.length || category || method || limits.minPaise !== undefined || limits.maxPaise !== undefined || has(/\btransactions\b|\blist\b/)) intent = 'match';
  else if (wantsIn || wantsOut || periods.length) intent = 'totals';
  else intent = null;

  // 'Which person received the most money from me' is about money going out
  const direction = intent === 'rankPeople'
    ? (toMe || has(/\bi (receive|received|get|got)\b/) ? 'in' : 'out')
    : wantsIn && wantsOut && !has(/\bincomes?\b|\breceiv\w*\b.*\band\b|\band\b.*\breceiv/) ? (has(/\bi (receive|received|get|got|earn\w*)\b/) ? 'in' : 'out')
      : wantsIn && wantsOut ? null : wantsIn ? 'in' : wantsOut ? 'out' : null;

  return { intent, direction, periods, limits, method, category, people, unknown };
}

module.exports = { parseQuestion };
