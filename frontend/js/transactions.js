/**
 * Transactions list with month/year filter, type filter, edit, delete, confirmation modal
 */
(function () {
  const listEl = document.getElementById('transactions-list');
  const errorEl = document.getElementById('list-error');
  const monthSelect = document.getElementById('month-select');
  const yearSelect = document.getElementById('year-select');
  const typeFilter = document.getElementById('type-filter');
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
    if (linked) return '?' + arrived;
    const month = monthSelect.value;
    const year = yearSelect.value;
    const params = new URLSearchParams();
    if (month) params.set('month', month);
    if (year) params.set('year', year);
    return params.toString() ? '?' + params.toString() : '';
  }

  function filterAndRender() {
    const type = typeFilter ? typeFilter.value : '';
    let filtered = allTransactions;
    if (type) filtered = allTransactions.filter(t => t.type === type);
    if (filtered.length === 0) {
      const narrowed = linked || monthSelect.value || yearSelect.value || type;
      listEl.innerHTML = narrowed
        ? '<p class="text-slate-400 py-8 text-center">No transactions match these choices. <a href="transactions.html" class="text-blue-400 underline">Show all transactions</a></p>'
        : '<p class="text-slate-400 py-8 text-center">No transactions yet. <a href="import.html" class="text-blue-400 underline">Import a statement or screenshot</a></p>';
      return;
    }
    renderList(filtered.slice(0, shown));
    if (filtered.length > shown) {
      listEl.insertAdjacentHTML('beforeend', `<button type="button" id="show-more" class="w-full py-2 bg-slate-800 hover:bg-slate-700 rounded-lg text-sm">Show more (${filtered.length - shown} left)</button>`);
      document.getElementById('show-more').addEventListener('click', () => { shown += 200; filterAndRender(); });
    }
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

  const editIcon = '<svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" /></svg>';
  const trashIcon = '<svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>';

  function renderList(transactions) {
    listEl.innerHTML = transactions.map(t => {
      const isExpense = t.direction === 'out';
      const isAdjustment = t.type === 'adjustment';
      const isMove = t.direction === 'move';
      const amountClass = isMove ? 'text-slate-300' : isExpense ? 'text-red-400' : 'text-green-400';
      const sign = isMove ? '' : isExpense ? '−' : '+';
      const category = (t.category || 'Needs Review') + (t.subcategory ? ' · ' + t.subcategory : '');
      const title = isMove ? t.accountName + ' → ' + t.toAccountName
        : t.type === 'expense' ? category
        : t.type === 'income' ? (t.senderName ? 'From: ' + t.senderName : 'Income') + (t.category ? ' · ' + t.category : '')
        : KIND_LABELS[t.type];
      const details = [formatDate(t.date), t.accountName, t.type !== 'income' && t.counterparty, isMove && KIND_LABELS[t.type], t.source === 'import' && 'imported'].filter(Boolean).join(' · ');
      return `<div class="flex items-center justify-between p-4 bg-slate-800/50 border border-slate-700 rounded-xl hover:border-slate-600 transition-all duration-200 group" data-id="${t._id}">
        <div class="flex-1 min-w-0">
          <div class="font-medium text-slate-200">${escapeHtml(title)}</div>
          <div class="text-sm text-slate-400">${escapeHtml(details)}</div>
          ${t.notes ? `<div class="text-xs text-slate-500 mt-1 truncate">${escapeHtml(t.notes)}</div>` : ''}
        </div>
        <div class="flex items-center gap-2">
          <span class="${amountClass} font-semibold">${sign}${formatMoney(t.amount)}</span>
          ${isAdjustment ? '' : `<a href="edit-transaction.html?id=${t._id}" class="p-2 rounded-lg text-slate-400 hover:text-blue-400 hover:bg-slate-700 transition" title="Edit">${editIcon}</a>`}
          <button type="button" class="delete-btn p-2 rounded-lg text-slate-400 hover:text-red-400 hover:bg-slate-700 transition" data-id="${t._id}" title="Delete">${trashIcon}</button>
        </div>
      </div>`;
    }).join('');

    listEl.querySelectorAll('.delete-btn').forEach(btn => {
      btn.addEventListener('click', function (e) {
        e.preventDefault();
        const id = this.getAttribute('data-id');
        openDeleteModal(id);
      });
    });
  }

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
    if (typeof cardSkeleton === 'function') {
      listEl.innerHTML = Array(3).fill('<div class="flex items-center gap-4 p-4 bg-slate-800/50 border border-slate-700 rounded-xl animate-pulse"><div class="h-4 bg-slate-700 rounded flex-1"></div><div class="h-4 bg-slate-600 rounded w-16"></div></div>').join('');
    } else {
      listEl.innerHTML = '<p class="text-slate-500">Loading…</p>';
    }
    try {
      const { data } = await apiGet('/api/transactions' + getQuery());
      allTransactions = data.transactions || [];
      shown = 200;
      describeFilter(data);
      filterAndRender();
    } catch (err) {
      showError(err.message || 'Failed to load transactions');
      listEl.innerHTML = '<p class="text-slate-500">Could not load data.</p>';
    }
  }

  /** Imported payments that were checked but not saved are not in this list, so say where they are. */
  async function showWaiting() {
    const { data } = await apiGet('/api/imports').catch(() => ({ data: { imports: [] } }));
    const waiting = data.imports.filter((i) => !i.discarded && i.counts.needs_review + i.counts.ready + i.counts.saving);
    const count = waiting.reduce((sum, i) => sum + i.counts.needs_review + i.counts.ready + i.counts.saving, 0);
    const box = document.getElementById('waiting-imports');
    box.classList.toggle('hidden', !count);
    if (!count) return;
    box.innerHTML = `<strong>${count} imported ${count === 1 ? 'transaction is' : 'transactions are'} not saved yet,</strong> so ${count === 1 ? 'it is' : 'they are'} not in this list. Finish: `
      + waiting.map((i) => `<a href="import.html?id=${i._id}" class="text-blue-300 underline break-words">${escapeHtml(i.fileName)}</a>`).join(', ');
  }

  const choosePeriod = () => { linked = false; loadTransactions(); };
  bindPeriod(monthSelect, yearSelect, choosePeriod);
  if (typeFilter) typeFilter.addEventListener('change', filterAndRender);
  loadTransactions();
  showWaiting();
})();
