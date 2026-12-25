/**
 * History page: a question box, one row of filters, and charts that all follow those filters.
 */
(function () {
  if (!requireAuth()) return;
  const { COLORS, html, columnCard, barCard } = Charts;
  const byId = (id) => document.getElementById(id);
  const view = byId('history-view');
  const form = byId('filters');
  const FIELD = 'px-3 py-2 bg-slate-900 border border-slate-600 rounded-lg text-white text-sm';
  const EXAMPLES = ['How much did I spend last November?', 'Who received the most money from me?', 'How much did I save last month?', 'Compare last month with this month', 'All transactions above ₹1,000'];
  const PERIODS = { today: 'Today', yesterday: 'Yesterday', 'this-week': 'This week', 'last-week': 'Last week', 'this-month': 'This month', 'last-month': 'Last month', 'this-year': 'This year', 'last-year': 'Last year', all: 'All time', month: 'Choose a month', year: 'Choose a year', custom: 'Choose dates' };
  const METHODS = { cash: 'Cash', upi: 'UPI', debit_card: 'Debit card', credit_card: 'Credit card', bank_transfer: 'Bank transfer', other: 'Other', unknown: 'Bank, method not known' };
  const filterNames = ['category', 'accountId', 'method'];

  byId('btn-logout').addEventListener('click', function () {
    setToken(null);
    window.location.href = 'login.html';
  });

  async function run(action) {
    byId('history-error').classList.add('hidden');
    try { await action(); } catch (err) {
      byId('history-error').textContent = err.message;
      byId('history-error').classList.remove('hidden');
    }
  }

  // ---------- Questions ----------

  byId('examples').append(...EXAMPLES.map((text) => {
    const chip = html('button', 'px-3 py-1.5 rounded-full text-xs bg-slate-700 hover:bg-slate-600 text-slate-200', text);
    chip.type = 'button';
    chip.addEventListener('click', () => ask(text));
    return chip;
  }));

  function showAnswer(result) {
    const link = (href, text, look) => { const a = html('a', look || 'text-blue-400 underline', text); a.href = href; return a; };
    const parts = [html('p', 'text-slate-100', result.answer)];
    if (result.understood) parts.push(html('p', 'text-xs text-slate-400 mt-1', `Period used: ${result.period}`));
    if (result.details?.length) {
      parts.push(html('dl', 'mt-3 text-sm', result.details.map((d) => html('div', 'flex justify-between gap-4 py-1 border-t border-slate-700',
        [html('dt', 'text-slate-300 break-words min-w-0', d.link ? link(d.link, d.label) : d.label), html('dd', 'whitespace-nowrap tabular-nums', formatMoney(d.amount))]))));
    }
    if (result.rows?.length) {
      parts.push(html('ul', 'mt-3 text-sm', result.rows.map((r) => html('li', 'flex justify-between gap-4 py-1 border-t border-slate-700',
        [html('span', 'text-slate-300 break-words min-w-0', [formatDate(r.date), r.name || KIND_LABELS[r.kind], r.category].filter(Boolean).join(' · ')), html('span', 'whitespace-nowrap tabular-nums', (r.side === 'in' ? '+' : r.side === 'out' ? '−' : '') + formatMoney(r.amount))]))));
      if (result.link) parts.push(html('p', 'mt-2 text-sm', link(result.link, `See ${result.count === 1 ? 'it' : `all ${result.count}`} in Transactions`)));
    }
    byId('answer').replaceChildren(html('div', 'mt-4 p-3 rounded-lg bg-slate-900 border border-slate-600', parts));
  }

  function ask(text) {
    byId('question').value = text;
    run(async () => showAnswer((await apiPost('/api/ask', { question: text })).data));
  }
  byId('ask-form').addEventListener('submit', (e) => { e.preventDefault(); ask(byId('question').value.trim()); });

  // ---------- Filters ----------

  function drawFilters(tree, accounts) {
    const options = (list, first) => (first ? `<option value="">${first}</option>` : '') + Object.entries(list).map(([k, v]) => `<option value="${escapeHtml(k)}">${escapeHtml(v)}</option>`).join('');
    const field = (label, control) => `<label class="text-xs text-slate-400"><span class="block mb-1">${label}</span>${control}</label>`;
    const names = [...tree.expense, ...tree.income, ...(tree.old || [])].map((c) => c.name);
    const now = localToday();
    form.innerHTML = field('Period', `<select name="period" class="${FIELD}">${options(PERIODS)}</select>`)
      + `<span data-for="month" class="hidden">${field('Month', `<input type="month" name="month" value="${now.slice(0, 7)}" max="${now.slice(0, 7)}" class="${FIELD}">`)}</span>`
      + `<span data-for="year" class="hidden">${field('Year', `<input type="number" name="year" min="1970" max="2100" value="${now.slice(0, 4)}" class="${FIELD} w-24">`)}</span>`
      + `<span data-for="custom" class="hidden"><span class="flex gap-2">${field('From', `<input type="date" name="from" value="${now.slice(0, 8)}01" class="${FIELD}">`)}${field('To', `<input type="date" name="to" value="${now}" class="${FIELD}">`)}</span></span>`
      + field('Category', `<select name="category" class="${FIELD} max-w-44">${options(Object.fromEntries([...new Set([...names, 'Needs Review'])].map((n) => [n, n])), 'All')}</select>`)
      + field('Account', `<select name="accountId" class="${FIELD} max-w-44">${options(Object.fromEntries(accounts.map((a) => [a._id, a.name])), 'All')}</select>`)
      + field('Paid by', `<select name="method" class="${FIELD} max-w-44">${options(METHODS, 'All')}</select>`);
    form.elements.period.value = 'this-month';
    // The choices are kept in the address, so Back returns to the same view
    for (const [name, value] of new URLSearchParams(window.location.search)) if (form.elements[name]) form.elements[name].value = value;
    showPeriodFields();
  }

  function query() {
    const get = (name) => form.elements[name].value;
    const q = new URLSearchParams();
    const period = get('period');
    if (period === 'month') { const [y, m] = get('month').split('-'); q.set('year', y); q.set('month', Number(m)); }
    else if (period === 'year') q.set('year', get('year'));
    else if (period === 'custom') { q.set('from', get('from')); q.set('to', get('to')); }
    else q.set('preset', period);
    for (const name of filterNames) if (get(name)) q.set(name, get(name));
    return q;
  }

  const showPeriodFields = () => form.querySelectorAll('[data-for]').forEach((box) => box.classList.toggle('hidden', box.dataset.for !== form.elements.period.value));

  function changed() {
    showPeriodFields();
    window.history.replaceState(null, '', 'history.html?' + new URLSearchParams([...new FormData(form)].filter(([, value]) => value)));
    run(load);
  }
  form.addEventListener('submit', (e) => e.preventDefault());
  form.addEventListener('change', changed);

  // ---------- Report ----------

  function tile(label, amount, before, goodWhenUp, href) {
    const parts = [html('span', 'block text-xs text-slate-400', label), html('span', 'block text-xl font-semibold text-white mt-1 break-words', formatMoney(amount))];
    if (before) {
      const change = Math.round((amount - before.amount) * 100) / 100;
      const good = change > 0 === goodWhenUp;
      parts.push(html('span', `block text-xs mt-1 ${change === 0 ? 'text-slate-400' : good ? 'text-emerald-300' : 'text-amber-200'}`,
        change === 0 ? `Same as ${before.label}` : `${change > 0 ? '▲' : '▼'} ${formatMoney(Math.abs(change))} compared with ${before.label}`));
    }
    const box = html(href ? 'a' : 'div', `block p-4 bg-slate-800/50 border border-slate-700 rounded-xl ${href ? 'hover:border-blue-500/50' : ''}`, parts);
    if (href) box.href = href;
    return box;
  }

  async function load() {
    const used = query();
    view.style.opacity = 0.5;
    try {
      draw((await apiGet('/api/history?' + used)).data, used);
    } finally {
      view.style.opacity = 1;
    }
  }

  function draw(data, used) {
    const { period, totals, previous } = data;
    const kept = Object.fromEntries(filterNames.filter((n) => used.get(n)).map((n) => [n, used.get(n)]));
    const chosen = period.from ? { from: period.from, to: period.to } : { preset: 'all' };
    const link = (extra, when = chosen) => 'transactions.html?' + new URLSearchParams({ ...when, ...kept, ...extra });
    const monthOf = (from) => ({ year: from.slice(0, 4), month: Number(from.slice(5, 7)) });
    const span = (from, unit) => {
      const [y, m] = from.split('-').map(Number);
      return { from, to: unit === 'year' ? `${y}-12-31` : new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10) };
    };
    const before = (key) => previous && { amount: previous[key], label: previous.label };

    if (!data.months.length) {
      view.replaceChildren(html('p', 'text-slate-400 py-8', 'No transactions match. Add one, import a statement, or choose other filters.'));
      return;
    }
    const pair = [{ key: 'income', label: 'Income', color: COLORS.income }, { key: 'spending', label: 'Spending', color: COLORS.spending }];
    const monthRows = data.months.map((m) => ({ ...m, short: new Date(m.from + 'T00:00:00Z').toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC', ...(monthOf(m.from).month === 1 && { year: '2-digit' }) }), href: link({}, span(m.from)) }));
    const monthNote = `${data.months[0].label} to ${data.months.at(-1).label}. Select a month to see its transactions.`;
    const cards = [
      columnCard('Income and spending by month', monthNote, { heading: 'Month', series: pair, rows: monthRows }),
      columnCard('Saved each month', 'Income minus spending. Orange months spent more than came in.', { heading: 'Month', series: [{ key: 'saved', label: 'Saved', color: COLORS.income, negative: COLORS.spending }], rows: monthRows })
    ];
    if (data.days.length) cards.push(columnCard('Spending by day', period.label, { heading: 'Day', series: [pair[1]], rows: data.days.map((d) => ({ ...d, label: formatDate(d.date), short: String(Number(d.date.slice(8))), href: link({ report: 'spending' }, { from: d.date, to: d.date }) })) }));
    if (data.years.length > 1) cards.push(columnCard('Year by year', 'All your years, with the filters above.', { heading: 'Year', series: pair, rows: data.years.map((y) => ({ ...y, short: y.label, href: link({}, span(y.from, 'year')) })) }));

    const bars = (title, note, list, toRow, color) => list.length && cards.push(barCard(title, note, list.map(toRow), color));
    const count = (g) => `${g.count} ${g.count === 1 ? 'transaction' : 'transactions'}`;
    bars('Spending by category', period.label, data.categories, (g) => ({ label: g.key, amount: g.amount, detail: count(g), href: link({ category: g.key, report: 'spending' }) }), COLORS.spending);
    bars('Spending by subcategory', period.label, data.subcategories, (g) => ({ label: `${g.name} (${g.category})`, amount: g.amount, detail: count(g), href: link({ category: g.category, subcategory: g.name, report: 'spending' }) }), COLORS.spending);
    bars('People and shops you paid', period.label, data.paidTo, (g) => ({ label: g.name, amount: g.amount, detail: count(g), href: link({ who: g.key, side: 'out' }) }), COLORS.spending);
    bars('Who paid you', period.label, data.receivedFrom, (g) => ({ label: g.name, amount: g.amount, detail: count(g), href: link({ who: g.key, side: 'in' }) }), COLORS.income);
    bars('Where income came from', period.label, data.incomeSources, (g) => ({ label: g.key, amount: g.amount, detail: count(g), href: link({ category: g.key, report: 'income' }) }), COLORS.income);
    bars('How you paid', period.label, data.methods, (g) => ({ label: METHODS[g.key], amount: g.amount, detail: count(g), href: link({ method: g.key, report: 'spending' }) }), COLORS.spending);
    bars('Balances now', 'What each account holds today, whatever period you choose.', data.accounts, (a) => ({ label: a.type === 'credit_card' && a.balance < 0 ? `${a.name} (you owe)` : a.name, amount: a.balance, href: `transactions.html?preset=all&accountId=${a._id}` }), COLORS.income);

    const tiles = html('div', 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 mb-4', [
      tile('Income', totals.income, before('income'), true, link({ report: 'income' })),
      tile('Spending', totals.spending, before('spending'), false, link({ report: 'spending' })),
      tile('Saved', totals.saved, before('saved'), true),
      tile('Invested', totals.invested, null, true, link({ report: 'investment' }))
    ]);
    const latest = [];
    if (!totals.count && data.latest) {
      const go = html('button', 'text-blue-400 underline', `Go to ${new Date(data.latest + 'T00:00:00Z').toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' })}`);
      go.addEventListener('click', () => { form.elements.period.value = 'month'; form.elements.month.value = data.latest.slice(0, 7); changed(); });
      latest.push(' · Your latest records are earlier. ', go);
    }
    view.replaceChildren(html('p', 'text-sm text-slate-300 mb-3', [`${period.label} · ${totals.count} ${totals.count === 1 ? 'transaction' : 'transactions'}`, ...latest]), tiles, html('div', 'grid grid-cols-1 lg:grid-cols-2 gap-4', cards));
  }

  // ---------- Start ----------

  run(async () => {
    const [tree, accounts] = await Promise.all([Categories.load(), apiGet('/api/accounts')]);
    drawFilters(tree, accounts.data.accounts);
    await load();
  });
})();
