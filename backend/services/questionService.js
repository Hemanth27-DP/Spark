/**
 * Answers typed questions about money, only from the user's own saved records.
 */
const { loadRecords, select, sum, totalsOf, groupBy } = require('./historyService');
const { parseQuestion } = require('./questionParser');
const { getTree } = require('./categoryService');
const { allTime, previous } = require('../utils/periods');
const { NEEDS_REVIEW } = require('../config/categories');
const { formatRupees, toRupees } = require('../utils/money');
const { addDays, today: todayNow } = require('../utils/dates');

const EXAMPLES = ['How much did I spend last November?', 'How much did I spend on food this month?', 'Who received the most money from me?', 'Compare last month with this month', 'All transactions above ₹1,000'];
const METHOD_NAMES = { upi: 'by UPI', cash: 'in cash', debit_card: 'by debit card', credit_card: 'by credit card', bank_transfer: 'by bank transfer' };
const times = (n) => `${n} ${n === 1 ? 'transaction' : 'transactions'}`;
const inPeriod = (period) => (period.from ? { day: `on ${period.label}`, range: `from ${period.label}`, week: `in the week ${period.label}` }[period.unit] || `in ${period.label}` : 'in all your records');
const capital = (text) => text[0].toUpperCase() + text.slice(1);

/** The same filter as a link to the Transactions page. */
function linkFor(period, filters) {
  const query = new URLSearchParams(period.from ? { from: period.from, to: addDays(period.before, -1) } : { preset: 'all' });
  for (const [key, value] of Object.entries(filters)) {
    if (value === undefined || value === null) continue;
    if (key === 'minPaise') query.set('min', toRupees(value)); else if (key === 'maxPaise') query.set('max', toRupees(value)); else query.set(key, value);
  }
  return `transactions.html?${query}`;
}

const showRow = (r) => ({ _id: r._id, date: r.transactionDate, name: r.name, category: r.report ? r.category : '', kind: r.kind, side: r.direction, amount: toRupees(r.amountPaise) });

async function answer(userId, question, today = todayNow()) {
  const [records, tree] = await Promise.all([loadRecords(userId), getTree(userId)]);
  const names = [...tree.expense, ...tree.income].flatMap((c) => [c.name, ...c.subcategories.map((s) => s.name)]);
  const people = [...new Map(records.filter((r) => r.who).map((r) => [r.who, { who: r.who, name: r.name }])).values()];
  const asked = parseQuestion(question, { categories: [...new Set([...names, ...records.map((r) => r.category), NEEDS_REVIEW])], people }, today);

  if (asked.unknown.length) {
    return { understood: false, answer: `I found no person, shop or category called “${asked.unknown.join(' ')}” in your records. Check the spelling, or try one of these.`, examples: EXAMPLES };
  }
  if (!asked.intent || asked.periods.length > 2) return { understood: false, answer: 'I could not work out what to look up. Try one of these.', examples: EXAMPLES };

  const period = asked.periods[0] || allTime();
  const { direction, category, method, limits } = asked;
  const reply = (text, { rows = [], details = [], filters = {}, over = period } = {}) => ({
    understood: true, answer: text, period: over.label, count: rows.length,
    details: details.map(({ amount, ...d }) => ({ ...d, amount: toRupees(amount) })),
    rows: rows.slice(0, 5).map(showRow), link: rows.length ? linkFor(over, filters) : null
  });
  const isCategory = (r) => !category || r.category === category || r.subcategory === category;
  const pick = (over, extra = {}) => select(records, over, { ...limits, ...(method && { method }), ...extra }).filter(isCategory);

  // A category is one filter on the Transactions page, a subcategory is two
  const categoryFilter = () => {
    if (!category) return {};
    const parent = tree.expense.concat(tree.income).find((c) => c.subcategories.some((s) => s.name === category));
    return parent && !tree.expense.concat(tree.income).some((c) => c.name === category) ? { category: parent.name, subcategory: category } : { category };
  };

  if (asked.intent === 'compare') return compare();
  if (asked.intent === 'rankPeople') {
    const [field, words] = direction === 'in' ? ['received', 'sent you the most'] : ['paid', 'received the most money from you'];
    const ranked = groupBy(pick(period), (r) => r.who || null, field, (r) => ({ name: r.name }));
    if (!ranked.length) return reply(`No named person or shop found ${inPeriod(period)}.`);
    const nameless = sum(pick(period).filter((r) => !r.who), field);
    return reply(`${ranked[0].name} ${words} ${inPeriod(period)}: ${formatRupees(ranked[0].amount)}.${nameless ? ` ${formatRupees(nameless)} more has no name on it.` : ''}`,
      { details: ranked.slice(0, 5).map((g) => ({ label: g.name, amount: g.amount, link: linkFor(period, { who: g.key }) })), rows: pick(period, { who: ranked[0].key }), filters: { who: ranked[0].key } });
  }
  if (asked.intent === 'rankCategories') {
    const income = direction === 'in';
    const ranked = groupBy(pick(period), (r) => r.category, income ? 'income' : 'spending');
    if (!ranked.length) return reply(`No ${income ? 'income' : 'spending'} found ${inPeriod(period)}.`);
    const filters = { category: ranked[0].key, report: income ? 'income' : 'spending' };
    const named = ranked.find((g) => g.key !== NEEDS_REVIEW);
    const text = ranked[0].key === NEEDS_REVIEW
      ? `Most of it has no category yet: ${formatRupees(ranked[0].amount)} ${inPeriod(period)}.${named ? ` Of what you named, ${named.key} is highest with ${formatRupees(named.amount)}.` : ''}`
      : `${ranked[0].key} was the highest ${inPeriod(period)}: ${formatRupees(ranked[0].amount)}.`;
    return reply(text, { details: ranked.slice(0, 5).map((g) => ({ label: g.key, amount: g.amount, link: linkFor(period, { ...filters, category: g.key }) })), rows: pick(period, filters), filters });
  }
  if (asked.intent === 'largest') {
    const rows = pick(period, { report: direction === 'in' ? 'income' : 'spending' }).filter((r) => r.paid || r.received).sort((a, b) => b.amountPaise - a.amountPaise).slice(0, 5);
    if (!rows.length) return reply(`Nothing found ${inPeriod(period)}.`);
    return { ...reply(`The largest ${inPeriod(period)} was ${formatRupees(rows[0].amountPaise)}${rows[0].name ? ` to ${rows[0].name}` : ''}, category ${rows[0].category}.`, { rows }), link: null };
  }
  if (asked.intent === 'saved') {
    const t = totalsOf(pick(period));
    return reply(`${t.saved < 0 ? `You spent ${formatRupees(-t.saved)} more than you received` : `You saved ${formatRupees(t.saved)}`} ${inPeriod(period)}: income minus spending.`,
      { details: [{ label: 'Income', amount: t.income }, { label: 'Spending', amount: t.spending }, ...(t.invested ? [{ label: 'Invested (part of what you saved)', amount: t.invested }] : [])], rows: pick(period) });
  }
  if (asked.intent === 'totals') {
    const rows = pick(period).filter((r) => r.report && (!direction || r.report === (direction === 'in' ? 'income' : 'spending')));
    const t = totalsOf(rows);
    const text = direction === 'in' ? `You received ${formatRupees(t.income)} ${inPeriod(period)}.` : direction === 'out' ? `You spent ${formatRupees(t.spending)} ${inPeriod(period)}.`
      : `${capital(inPeriod(period))}, you received ${formatRupees(t.income)} and spent ${formatRupees(t.spending)}.`;
    return reply(text, { rows, filters: direction ? { report: direction === 'in' ? 'income' : 'spending' } : {}, details: direction ? [] : [{ label: 'Income', amount: t.income }, { label: 'Spending', amount: t.spending }] });
  }
  return match();

  function match() {
    if (asked.people.length > 1) return severalPeople();
    const who = asked.people[0];
    const filters = { ...(who && { who: who.who }), ...categoryFilter(), ...(method && { method }), ...limits };
    let rows = pick(period, who && { who: who.who });
    const about = [who && (direction === 'in' ? `from ${who.name}` : `to ${who.name}`), category && `on ${category}`, method && METHOD_NAMES[method]].filter(Boolean).join(' ');
    const onlyLimits = !who && !category && !method;
    const size = [limits.minPaise !== undefined && `${limits.minPaise % 100 === 1 ? `above ${formatRupees(limits.minPaise - 1)}` : `of ${formatRupees(limits.minPaise)} or more`}`,
      limits.maxPaise !== undefined && `${limits.maxPaise % 100 === 99 ? `below ${formatRupees(limits.maxPaise + 1)}` : `up to ${formatRupees(limits.maxPaise)}`}`].filter(Boolean).join(' and ');
    if (onlyLimits) {
      if (direction) { rows = rows.filter((r) => r.report === (direction === 'in' ? 'income' : 'spending')); filters.report = direction === 'in' ? 'income' : 'spending'; }
      return reply(`${times(rows.length)}${size ? ` ${size}` : ''} ${inPeriod(period)}.`, { rows, filters, details: [{ label: 'Money in', amount: sum(rows, 'received') + sum(rows, 'refunded') }, { label: 'Money out', amount: sum(rows, 'paid') }] });
    }
    if (!rows.length) return reply(`Nothing found ${about}${size ? ` ${size}` : ''} ${inPeriod(period)}.`);
    const [paid, received, refunded] = ['paid', 'received', 'refunded'].map((f) => sum(rows, f));
    const side = direction || (paid ? (received && who ? null : 'out') : 'in');
    const text = [];
    if (side !== 'in') text.push(`You paid ${formatRupees(paid)} ${category && !who ? `on ${category}${method ? ` ${METHOD_NAMES[method]}` : ''}` : about.replace(/^from/, 'to')}${size ? `, counting only amounts ${size},` : ''} ${inPeriod(period)}.`);
    if (side !== 'out') text.push(who ? `${who.name} sent you ${formatRupees(received)}${side ? ` ${inPeriod(period)}` : ''}.` : `You received ${formatRupees(received)} ${about.replace(/^on/, 'as')} ${inPeriod(period)}.`);
    if (refunded) text.push(`${formatRupees(refunded)} came back as refunds.`);
    if (category && side !== 'in') {
      const unnamed = sum(select(records, period, { category: NEEDS_REVIEW }), 'spending');
      if (unnamed && category !== NEEDS_REVIEW) text.push(`${formatRupees(unnamed)} of your spending in this period has no category yet, so the real figure may be higher.`);
    }
    return reply(text.join(' '), { rows, filters, details: who ? [{ label: 'You paid', amount: paid }, { label: 'They sent you', amount: received }] : [] });
  }

  /** Names that merely look alike are never added together. */
  function severalPeople() {
    const field = direction === 'in' ? 'received' : 'paid';
    const list = asked.people.map((p) => ({ ...p, rows: pick(period, { who: p.who }) })).filter((p) => p.rows.length);
    if (!list.length) return reply(`Nothing found for that name ${inPeriod(period)}.`);
    return reply(`${list.length} different names match, so they are shown separately ${inPeriod(period)}. If two are the same person, join them on the People & Rules page.`,
      { details: list.map((p) => ({ label: `${direction === 'in' ? 'Received from' : 'Paid to'} ${p.name}`, amount: sum(p.rows, field), link: linkFor(period, { who: p.who }) })) });
  }

  function compare() {
    const [a, b] = asked.periods.length === 2 ? asked.periods : [previous(period, today), period];
    if (!a || !period.from) return { understood: false, answer: 'Tell me which two periods to compare.', examples: ['Compare November 2025 with November 2026', 'Compare last month with this month'] };
    if (asked.people.length > 1) return severalPeople();
    const who = asked.people[0];
    const [first, second] = a.from <= b.from ? [a, b] : [b, a];
    const field = direction === 'in' ? 'income' : 'spending';
    const of = (p) => { const rows = pick(p, who && { who: who.who }); return who || category ? { [field]: sum(rows, field), income: 0, spending: 0, ...{ [field]: sum(rows, field) } } : totalsOf(rows); };
    const [x, y] = [of(first), of(second)];
    const change = y[field] - x[field];
    const percent = x[field] > 0 ? ` (${Math.abs(Math.round((change / x[field]) * 100))}%)` : '';
    const what = `${direction === 'in' ? 'received' : 'spent'}`;
    const subject = [who && `${direction === 'in' ? 'from' : 'on'} ${who.name}`, category && `on ${category}`].filter(Boolean).join(' ');
    const text = change === 0 ? `You ${what} the same${subject && ` ${subject}`} in both: ${formatRupees(x[field])}.`
      : `You ${what} ${formatRupees(Math.abs(change))} ${change > 0 ? 'more' : 'less'}${percent}${subject && ` ${subject}`} in ${second.label} than in ${first.label}.`;
    const filters = { ...(who && { who: who.who }), ...categoryFilter(), ...(method && { method }) };
    const lines = (p, t) => [{ label: `${p.label}: ${what}`, amount: t[field], link: linkFor(p, { ...filters, report: field }) },
      ...(!direction && !who && !category ? [{ label: `${p.label}: received`, amount: t.income, link: linkFor(p, { ...filters, report: 'income' }) }] : [])];
    return { ...reply(text, { details: [...lines(first, x), ...lines(second, y)] }), period: `${first.label} and ${second.label}` };
  }
}

module.exports = { answer, EXAMPLES };
