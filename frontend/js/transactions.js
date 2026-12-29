/**
 * Transactions: a graph and the list below it, both for the same period and filters
 */
(function () {
  const listEl = document.getElementById('transactions-list');
  const errorEl = document.getElementById('list-error');
  const monthSelect = document.getElementById('month-select');
  const yearSelect = document.getElementById('year-select');
  const typeFilter = document.getElementById('type-filter');
  const searchBox = document.getElementById('search');
  const graphEl = document.getElementById('graph');
  const { html, columnCard, monthRows, INCOME_AND_SPENDING } = Charts;
  let allTransactions = [];
  let shown = 200;
  // Filters that arrive in the address from History. Choosing a month or year clears them.
  const FILTERS = ['preset', 'from', 'to', 'category', 'subcategory', 'who', 'accountId', 'method', 'report', 'side', 'min', 'max'];
  const arrived = new URLSearchParams(window.location.search);
  let linked = FILTERS.some((key) => arrived.has(key));

  if (!requireAuth()) return;

  document.getElementById('btn-logout').addEventListener('click', function () {
    setToken(null);
    window.location.href = 'login.html';
  });

  function showError(msg) {
    errorEl.textContent = msg;
    errorEl.classList.remove('hidden');
  }
  function hideError() {
    errorEl.classList.add('hidden');
  }

  function getQuery() {
    const params = linked ? new URLSearchParams(arrived) : new URLSearchParams();
    if (!linked && monthSelect.value) params.set('month', monthSelect.value);
    if (!linked && yearSelect.value) params.set('year', yearSelect.value);
    if (typeFilter.value) params.set('report', typeFilter.value);
    return '?' + params;
  }

  const found = () => {
    const words = searchBox.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return allTransactions;
    return allTransactions.filter((t) => {
      const text = [t.counterparty, t.category, t.subcategory, t.notes, t.accountName, t.toAccountName, t.originalNarration, t.reference, t.amount, formatDate(t.date)].join(' ').toLowerCase();
      return words.every((word) => text.includes(word));
    });
  };

  function filterAndRender() {
    const list = found();
    graphEl.classList.toggle('hidden', Boolean(searchBox.value.trim())); // the graph cannot follow a search, so it steps aside
    if (list.length === 0) {
      const narrowed = linked || monthSelect.value || yearSelect.value || typeFilter.value || searchBox.value;
      listEl.innerHTML = `<div class="p-8 text-center bg-slate-900 border border-slate-700 rounded-xl text-slate-300">${narrowed
        ? 'No transactions match these choices. <a href="transactions.html" class="text-blue-400 underline">Show all transactions</a>'
        : 'No transactions yet. <a href="import.html" class="text-blue-400 underline">Import a statement or screenshot</a>'}</div>`;
      return;
    }
    listEl.innerHTML = `<p class="mb-3 text-sm text-slate-400">${list.length} ${list.length === 1 ? 'transaction' : 'transactions'}. Select one to edit it.</p>${transactionList(list.slice(0, shown), { canDelete: true })}`;
    if (list.length > shown) {
      listEl.insertAdjacentHTML('beforeend', `<button type="button" id="show-more" class="w-full py-2.5 bg-slate-800 hover:bg-slate-700 rounded-lg text-sm">Show more (${list.length - shown} left)</button>`);
      document.getElementById('show-more').addEventListener('click', () => { shown += 200; filterAndRender(); });
    }
  }

  /** Inside one month the graph shows its days, otherwise it shows months. Selecting a column opens its transactions. */
  function drawGraph(data) {
    const { totals, days, months, period } = data;
    if (!totals.count || !(totals.income || totals.spending)) { graphEl.replaceChildren(); return; }
    const kept = Object.fromEntries(new URLSearchParams(getQuery()));
    for (const key of ['month', 'year', 'preset', 'from', 'to']) delete kept[key];
    const open = (from, to) => 'transactions.html?' + new URLSearchParams({ ...kept, from, to });
    const only = typeFilter.value || arrived.get('report');
    const series = INCOME_AND_SPENDING.filter((s) => !only || s.key === only);
    if (!series.length) { graphEl.replaceChildren(); return; }

    const figures = html('div', 'grid grid-cols-3 gap-3 mb-4', (only ? series.map((s) => [s.label, totals[s.key]]) : [['Income', totals.income], ['Spending', totals.spending], ['Saved', totals.saved]])
      .map(([label, amount]) => html('div', 'min-w-0', [html('p', 'text-xs sm:text-sm text-slate-400', label), html('p', 'text-base sm:text-xl font-semibold text-white tabular-nums break-words', formatMoney(amount))])));
    const byDay = days.length && totals.spending && only !== 'income';
    const card = byDay
      ? columnCard('Spending by day', `${period.label}. Select a day to see its transactions.`, { heading: 'Day', series: [INCOME_AND_SPENDING[1]],
        rows: days.map((d) => ({ ...d, label: formatDate(d.date), short: String(Number(d.date.slice(8))), href: open(d.date, d.date) })) })
      : columnCard(series.length > 1 ? 'Income and spending by month' : `${series[0].label} by month`, `${months[0].label} to ${months.at(-1).label}. Select a month to see its transactions.`, { heading: 'Month', series, rows: monthRows(months, open) });
    graphEl.replaceChildren(figures, card);
  }

  const METHOD_NAMES = { cash: 'cash', upi: 'UPI', debit_card: 'debit card', credit_card: 'credit card', bank_transfer: 'bank transfer', other: 'other methods', unknown: 'method not known' };
  function describeFilter(data) {
    const box = document.getElementById('list-filter');
    box.classList.toggle('hidden', !linked);
    if (!linked) return;
    const get = (key) => arrived.get(key);
    const what = [data.period, [get('category'), get('subcategory')].filter(Boolean).join(' › '), get('who') !== null && (data.who || 'No name'), METHOD_NAMES[get('method')],
      { income: 'income', spending: 'spending and refunds', investment: 'investments' }[get('report')], { in: 'money in', out: 'money out' }[get('side')],
      get('min') && 'from ' + formatMoney(get('min')), get('max') && 'up to ' + formatMoney(get('max'))].filter(Boolean).join(' · ');
    box.innerHTML = `Showing: <strong>${escapeHtml(what)}</strong> · ${data.transactions.length} found <a href="transactions.html" class="ml-2 text-blue-400 underline">Clear</a>`;
  }

  listEl.addEventListener('click', (e) => {
    const button = e.target.closest('[data-delete]');
    if (button) openDeleteModal(button.dataset.delete);
  });

  function openDeleteModal(id) {
    const modal = document.getElementById('modal-delete-confirm');
    if (!modal) return;
    modal.dataset.deleteId = id;
    modal.classList.remove('hidden');
    document.body.style.overflow = 'hidden';
  }

  function closeDeleteModal() {
    const modal = document.getElementById('modal-delete-confirm');
    if (!modal) return;
    modal.dataset.deleteId = '';
    modal.classList.add('hidden');
    document.body.style.overflow = '';
  }

  async function deleteTransaction(id) {
    try {
      await apiDelete('/api/transactions/' + id);
      if (typeof showToast === 'function') showToast('success', 'Transaction deleted.');
      closeDeleteModal();
      loadTransactions();
    } catch (err) {
      showError(err.message || 'Delete failed');
      if (typeof showToast === 'function') showToast('error', err.message);
    }
  }

  function confirmDelete() {
    const modal = document.getElementById('modal-delete-confirm');
    const id = modal ? modal.dataset.deleteId : null;
    if (id) deleteTransaction(id);
  }

  if (document.getElementById('modal-delete-confirm-btn')) {
    document.getElementById('modal-delete-confirm-btn').addEventListener('click', confirmDelete);
  }
  if (document.getElementById('modal-delete-cancel')) {
    document.getElementById('modal-delete-cancel').addEventListener('click', closeDeleteModal);
  }
  if (document.getElementById('modal-delete-backdrop')) {
    document.getElementById('modal-delete-backdrop').addEventListener('click', closeDeleteModal);
  }

  async function loadTransactions() {
    hideError();
    listEl.innerHTML = listSkeleton(4);
    const query = getQuery();
    try {
      // The server adds up the graph, by the same rules as Dashboard and History
      const [{ data }, history] = await Promise.all([apiGet('/api/transactions' + query), apiGet('/api/history' + query)]);
      if (query !== getQuery()) return; // another choice was made in the meantime
      allTransactions = data.transactions || [];
      shown = 200;
      drawGraph(history.data);
      describeFilter(data);
      filterAndRender();
    } catch (err) {
      showError(err.message || 'Failed to load transactions');
      listEl.innerHTML = '<p class="text-slate-500">Could not load data.</p>';
    }
  }

  const choosePeriod = () => { linked = false; loadTransactions(); };
  bindPeriod(monthSelect, yearSelect, choosePeriod);
  typeFilter.addEventListener('change', loadTransactions);
  searchBox.addEventListener('input', () => { shown = 200; filterAndRender(); });
  loadTransactions();
  showWaitingImports(document.getElementById('waiting-imports'));
})();
