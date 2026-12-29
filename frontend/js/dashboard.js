/**
 * Dashboard: what you have, one month at a glance, a graph of the months and the latest transactions
 */
(function () {
  const errorEl = document.getElementById('dashboard-error');
  const balanceSetupEl = document.getElementById('balance-setup');
  const btnSetBalance = document.getElementById('btn-set-balance');
  const userEmailEl = document.getElementById('user-email');
  const btnLogout = document.getElementById('btn-logout');

  if (!requireAuth()) return;

  function showError(msg) {
    errorEl.textContent = msg;
    errorEl.classList.remove('hidden');
  }
  function hideError() {
    errorEl.classList.add('hidden');
  }

  const { html, columnCard, barCard, monthRows, INCOME_AND_SPENDING, COLORS } = Charts;
  const thisMonth = localToday().slice(0, 7);
  let shownMonth = thisMonth;
  const monthName = (month) => new Date(month + '-01T00:00:00Z').toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  function moveMonth(month, by) {
    const [y, m] = month.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1 + by, 1)).toISOString().slice(0, 7);
  }
  const getMonth = async (month) => (await apiGet(`/api/history?year=${month.slice(0, 4)}&month=${Number(month.slice(5))}`)).data;

  function drawBalances(accounts) {
    const total = accounts.reduce((sum, a) => sum + Math.round(a.balance * 100), 0) / 100;
    const owes = accounts.some((a) => a.type === 'credit_card' && a.balance < 0);
    document.getElementById('balances').innerHTML = `<div class="p-5 sm:p-6 bg-slate-900 border border-slate-700 rounded-2xl">
      <p class="text-sm text-slate-400">You have${owes ? ', after what you owe on cards' : ''}</p>
      <p class="text-4xl font-bold text-white tabular-nums mt-1 break-words">${formatMoney(total)}</p>
      <div class="flex flex-wrap gap-x-8 gap-y-3 mt-5">${accounts.map((a) => `<a href="transactions.html?preset=all&accountId=${a._id}" class="group">
        <span class="block text-sm text-slate-400 group-hover:text-white break-words">${escapeHtml(a.name)}</span>
        <span class="block font-semibold text-slate-100 tabular-nums">${a.type === 'credit_card' && a.balance < 0 ? 'You owe ' + formatMoney(-a.balance) : formatMoney(a.balance)}</span></a>`).join('')}</div></div>`;
  }

  /** "₹500 less than October 2026": the arrow shows the direction, the words say it. */
  function change(now, before, label) {
    const difference = Math.round((now - before) * 100) / 100;
    return difference === 0 ? `Same as ${label}` : `${difference > 0 ? '▲' : '▼'} ${formatMoney(Math.abs(difference))} ${difference > 0 ? 'more' : 'less'} than ${label}`;
  }

  function drawMonth(data) {
    const { totals, previous, period } = data;
    const opens = (extra) => 'transactions.html?' + new URLSearchParams({ from: period.from, to: period.to, ...extra });
    document.getElementById('month-name').textContent = monthName(shownMonth);
    document.getElementById('month-after').disabled = shownMonth >= thisMonth;
    const tile = (label, key, look, href) => `<${href ? `a href="${escapeHtml(href)}"` : 'div'} class="block p-4 bg-slate-900 border border-slate-700 rounded-xl ${href ? 'hover:border-slate-500' : ''}">
      <span class="block text-sm text-slate-400">${label}</span><span class="block text-2xl font-semibold tabular-nums mt-0.5 break-words ${look}">${formatMoney(totals[key])}</span>
      ${previous && previous.count ? `<span class="block text-xs text-slate-400 mt-1">${escapeHtml(change(totals[key], previous[key], previous.label))}</span>` : ''}</${href ? 'a' : 'div'}>`;
    document.getElementById('month-totals').innerHTML = tile('Income', 'income', 'text-emerald-400', opens({ report: 'income' })) + tile('Spending', 'spending', 'text-white', opens({ report: 'spending' })) + tile('Saved', 'saved', totals.saved < 0 ? 'text-amber-300' : 'text-white');

    const graph = document.getElementById('month-graph');
    const categories = document.getElementById('month-categories');
    const hasRecords = data.months.some((m) => m.count);
    graph.replaceChildren(...(hasRecords ? [columnCard('Income and spending', 'Month by month. Select a month to see its transactions.', { heading: 'Month', series: INCOME_AND_SPENDING, rows: monthRows(data.months, (from, to) => 'transactions.html?' + new URLSearchParams({ from, to })) })] : []));
    categories.replaceChildren(...(data.categories.length ? [barCard('Where it went', monthName(shownMonth), data.categories.map((g) => ({ label: g.key, amount: g.amount, href: opens({ category: g.key, report: 'spending' }) })), COLORS.spending)]
      : hasRecords ? [Charts.card('Where it went', monthName(shownMonth), [html('p', 'text-sm text-slate-400', 'No spending in this month.')])] : []));
  }

  async function showMonth(month) {
    hideError();
    try {
      const data = await getMonth(month);
      shownMonth = month;
      drawMonth(data);
    } catch (err) {
      showError(err.message || 'Could not load this month');
    }
  }

  async function loadDashboard() {
    hideError();
    document.getElementById('balances').innerHTML = cardSkeleton();
    try {
      let data = await getMonth(shownMonth);
      drawBalances(data.accounts);
      balanceSetupEl.classList.toggle('hidden', Boolean(data.latest) || data.accounts.some((a) => a.balance !== 0));
      // After importing an old statement this month can be empty, so open the newest month that is not
      if (!data.totals.count && data.latest && data.latest.slice(0, 7) < shownMonth) {
        shownMonth = data.latest.slice(0, 7);
        data = await getMonth(shownMonth);
      }
      drawMonth(data);
      await loadLatest(data.latest);
    } catch (err) {
      showError(err.message || 'Failed to load dashboard');
    }
  }

  async function loadLatest(newest) {
    const box = document.getElementById('latest');
    if (!newest) {
      box.innerHTML = `<div class="p-8 text-center bg-slate-900 border border-slate-700 rounded-xl"><p class="font-medium text-white">Nothing here yet</p>
        <p class="text-sm text-slate-400 mt-1 mb-4">Upload a bank statement or a payment screenshot, and Spark fills this page for you.</p>
        <a href="import.html" class="inline-block px-4 py-2.5 bg-blue-600 hover:bg-blue-500 rounded-lg text-sm font-medium text-white">Import a file</a></div>`;
      return;
    }
    const from = moveMonth(newest.slice(0, 7), -1) + '-01';
    const { data } = await apiGet(`/api/transactions?from=${from}&to=${newest}`);
    box.innerHTML = `<div class="flex items-baseline justify-between mb-3"><h3 class="font-semibold text-white">Latest transactions</h3><a href="transactions.html" class="text-sm text-blue-400 hover:underline">See all</a></div>${transactionList(data.transactions.slice(0, 6))}`;
  }

  document.getElementById('month-before').addEventListener('click', () => showMonth(moveMonth(shownMonth, -1)));
  document.getElementById('month-after').addEventListener('click', () => showMonth(moveMonth(shownMonth, 1)));

  async function setBalance() {
    const cash = parseFloat(document.getElementById('init-cash').value) || 0;
    const bank = parseFloat(document.getElementById('init-bank').value) || 0;
    const password = document.getElementById('init-password').value;
    if (cash < 0 || bank < 0) {
      showError('Amounts cannot be negative.');
      return;
    }
    if (!password) {
      showError('Enter your password to set the balance.');
      return;
    }
    hideError();
    try {
      await apiPut('/api/balance', { cashAmount: cash, bankAmount: bank, password });
      document.getElementById('init-password').value = '';
      balanceSetupEl.classList.add('hidden');
      if (typeof showToast === 'function') showToast('success', 'Balance updated.');
      loadDashboard();
    } catch (err) {
      showError(err.message || 'Failed to set balance');
      if (typeof showToast === 'function') showToast('error', err.message);
    }
  }

  function loadUser() {
    apiGet('/api/auth/me').then(({ data }) => {
      if (data.user && data.user.email) userEmailEl.textContent = data.user.email;
    }).catch(() => {});
  }

  if (btnSetBalance) btnSetBalance.addEventListener('click', setBalance);
  if (btnLogout) {
    btnLogout.addEventListener('click', function () {
      setToken(null);
      window.location.href = 'login.html';
    });
  }

  const byId = (id) => document.getElementById(id);

  async function openAddModal() {
    byId('modal-add-form').reset();
    byId('modal-date').value = localToday();
    byId('modal-add-form-message').classList.add('hidden');
    try {
      const [accounts] = await Promise.all([apiGet('/api/accounts'), Categories.load()]);
      byId('modal-account').innerHTML = accounts.data.accounts.map((a) => `<option value="${a._id}">${escapeHtml(a.name)}</option>`).join('');
    } catch (err) {
      showToast('error', err.message);
      return;
    }
    toggleModalAddFields();
    openModal('modal-add-transaction');
  }
  function closeAddModal() {
    closeModal('modal-add-transaction');
  }
  function toggleModalAddFields() {
    const type = byId('modal-type').value;
    const isExpense = type === 'expense';
    byId('modal-counterparty-label').textContent = isExpense ? 'Paid to (optional)' : 'Sender Name *';
    byId('modal-counterparty').required = !isExpense;
    byId('modal-category-label').textContent = isExpense ? 'Category *' : 'Category (optional)';
    byId('modal-category').required = isExpense;
    byId('modal-category').innerHTML = Categories.options(type, '', 'Select category');
    fillModalSubcategories();
  }
  const fillModalSubcategories = () => Categories.fillSubcategories(byId('modal-subcategory-list'), byId('modal-type').value, byId('modal-category').value);
  byId('modal-category').addEventListener('change', fillModalSubcategories);

  const btnOpenAdd = document.getElementById('btn-open-add-modal');
  if (btnOpenAdd) btnOpenAdd.addEventListener('click', openAddModal);
  const modalClose = document.getElementById('modal-add-close');
  if (modalClose) modalClose.addEventListener('click', closeAddModal);
  const modalBackdrop = document.getElementById('modal-add-backdrop');
  if (modalBackdrop) modalBackdrop.addEventListener('click', closeAddModal);
  const modalType = document.getElementById('modal-type');
  if (modalType) modalType.addEventListener('change', toggleModalAddFields);

  const modalForm = document.getElementById('modal-add-form');
  if (modalForm) {
    modalForm.addEventListener('submit', async function (e) {
      e.preventDefault();
      const body = { type: byId('modal-type').value };
      for (const [name, id] of Object.entries({ amount: 'modal-amount', counterparty: 'modal-counterparty', category: 'modal-category', subcategory: 'modal-subcategory', accountId: 'modal-account', date: 'modal-date', notes: 'modal-notes' })) {
        body[name] = byId(id).value.trim();
      }
      setLoading('modal-btn-submit', true);
      try {
        const { data } = await apiPost('/api/transactions', body);
        showToast('success', body.type === 'income' ? 'Income added.' : 'Expense added.');
        if (data.warning) showToast('info', data.warning);
        closeAddModal();
        loadDashboard();
      } catch (err) {
        showToast('error', err.message || 'Failed to add transaction.');
      } finally {
        setLoading('modal-btn-submit', false);
      }
    });
  }

  loadUser();
  loadDashboard();
  showWaitingImports(document.getElementById('waiting-imports'));

  // Open add modal if redirected from add-transaction page
  const params = new URLSearchParams(window.location.search);
  if (params.get('add') === '1') {
    history.replaceState({}, '', 'index.html');
    setTimeout(function () { openAddModal(); }, 300);
  }
})();
