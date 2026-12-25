/**
 * Dashboard – balances, monthly filter, total income/expense, category summary
 */
(function () {
  const cashEl = document.getElementById('cash-balance');
  const bankEl = document.getElementById('bank-balance');
  const totalExpEl = document.getElementById('total-expenses');
  const totalIncEl = document.getElementById('total-income');
  const categoryCardsEl = document.getElementById('category-cards');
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

  async function loadDashboard() {
    hideError();
    const loadingEl = document.getElementById('dashboard-loading');
    if (loadingEl) loadingEl.classList.remove('hidden');
    if (categoryCardsEl && typeof cardSkeleton === 'function') {
      categoryCardsEl.innerHTML = Array(5).fill(cardSkeleton()).join('');
    }
    const query = '';
    try {
      const { data } = await apiGet('/api/dashboard' + query);
      if (loadingEl) loadingEl.classList.add('hidden');
      cashEl.textContent = formatMoney(data.cashBalance);
      bankEl.textContent = formatMoney(data.bankBalance);
      totalExpEl.textContent = formatMoney(data.totalExpenses);
      totalIncEl.textContent = formatMoney(data.totalIncome);

      const summary = data.categorySummary || {};
      const spent = Object.entries(summary).filter(([, total]) => total !== 0).sort((a, b) => b[1] - a[1]);
      categoryCardsEl.innerHTML = spent.map(([cat, total]) => {
        return `<a href="breakdown.html?category=${encodeURIComponent(cat)}" class="block p-4 bg-slate-800/50 border border-slate-700 rounded-xl hover:border-blue-500/50 transition-all duration-300 group">
          <div class="font-medium text-slate-200 group-hover:text-white transition-colors">${escapeHtml(cat)}</div>
          <div class="text-blue-400 font-semibold mt-1">${formatMoney(total)}</div>
        </a>`;
      }).join('') || '<p class="text-slate-500 col-span-full">No spending yet. Add a transaction or import a statement.</p>';

      const totalBalance = data.cashBalance + data.bankBalance;
      if (totalBalance === 0 && data.totalExpenses === 0 && data.totalIncome === 0) {
        balanceSetupEl.classList.remove('hidden');
      } else {
        balanceSetupEl.classList.add('hidden');
      }
    } catch (err) {
      if (loadingEl) loadingEl.classList.add('hidden');
      showError(err.message || 'Failed to load dashboard');
      if (typeof showToast === 'function') showToast('error', err.message || 'Failed to load dashboard');
      categoryCardsEl.innerHTML = '<p class="text-slate-500 col-span-full">Could not load data.</p>';
    }
  }

  // Cash and Bank have their own cards. Accounts added later are listed below them.
  async function loadOtherAccounts() {
    const box = document.getElementById('other-accounts');
    const { data } = await apiGet('/api/accounts').catch(() => ({ data: { accounts: [] } }));
    const others = data.accounts.filter((a) => !a.isDefault);
    box.classList.toggle('hidden', !others.length);
    box.innerHTML = `<h3 class="text-sm font-medium text-slate-400 mb-3">Other accounts</h3><div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">${others.map((a) => {
      const owed = a.type === 'credit_card' && a.balance < 0;
      return `<a href="transactions.html?preset=all&accountId=${a._id}" class="block p-4 bg-slate-800/50 border border-slate-700 rounded-xl hover:border-blue-500/50">
        <span class="block text-sm text-slate-300 break-words">${escapeHtml(a.name)}</span><span class="block font-semibold text-white mt-1">${owed ? 'You owe ' + formatMoney(-a.balance) : formatMoney(a.balance)}</span></a>`;
    }).join('')}</div>`;
  }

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
  loadOtherAccounts();

  // Open add modal if redirected from add-transaction page
  const params = new URLSearchParams(window.location.search);
  if (params.get('add') === '1') {
    history.replaceState({}, '', 'index.html');
    setTimeout(function () { openAddModal(); }, 300);
  }
})();
