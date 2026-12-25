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

  const categories = ['Groceries', 'Petrol', 'Merchant', 'People', 'Other'];

  if (!requireAuth()) return;

  function showError(msg) {
    errorEl.textContent = msg;
    errorEl.classList.remove('hidden');
  }
  function hideError() {
    errorEl.classList.add('hidden');
  }

  function formatMoney(n) {
    return '₹' + Number(n).toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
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
      const shown = summary['Needs Review'] ? categories.concat('Needs Review') : categories;
      categoryCardsEl.innerHTML = shown.map(cat => {
        const total = summary[cat] || 0;
        return `<a href="breakdown.html?category=${encodeURIComponent(cat)}" class="block p-4 bg-slate-800/50 border border-slate-700 rounded-xl hover:border-blue-500/50 hover:shadow-lg hover:shadow-blue-500/5 hover:-translate-y-0.5 transition-all duration-300 group">
          <div class="font-medium text-slate-200 group-hover:text-white transition-colors">${cat}</div>
          <div class="text-blue-400 font-semibold mt-1">${formatMoney(total)}</div>
        </a>`;
      }).join('');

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

  function openAddModal() {
    document.getElementById('modal-date').value = localToday();
    document.getElementById('modal-add-form').reset();
    document.getElementById('modal-date').value = localToday();
    toggleModalAddFields();
    document.getElementById('modal-add-form-message').classList.add('hidden');
    openModal('modal-add-transaction');
  }
  function closeAddModal() {
    closeModal('modal-add-transaction');
  }
  function toggleModalAddFields() {
    const typeSelect = document.getElementById('modal-type');
    const expenseFields = document.getElementById('modal-expense-fields');
    const incomeFields = document.getElementById('modal-income-fields');
    const categorySelect = document.getElementById('modal-category');
    const senderNameInput = document.getElementById('modal-senderName');
    if (!typeSelect || !expenseFields || !incomeFields) return;
    const isExpense = typeSelect.value === 'expense';
    expenseFields.classList.toggle('hidden', !isExpense);
    incomeFields.classList.toggle('hidden', isExpense);
    if (senderNameInput) senderNameInput.removeAttribute('required');
    if (isExpense) categorySelect.setAttribute('required', 'required');
    else { categorySelect.removeAttribute('required'); senderNameInput.setAttribute('required', 'required'); }
  }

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
      const amount = parseFloat(document.getElementById('modal-amount').value);
      const type = document.getElementById('modal-type').value;
      const category = document.getElementById('modal-category').value.trim();
      const subcategory = document.getElementById('modal-subcategory').value.trim();
      const senderName = document.getElementById('modal-senderName').value.trim();
      const paymentType = document.getElementById('modal-paymentType').value;
      const date = document.getElementById('modal-date').value;
      const notes = document.getElementById('modal-notes').value.trim();
      if (!amount || amount <= 0) { showToast('error', 'Enter a valid amount.'); return; }
      if (type === 'expense' && !category) { showToast('error', 'Select a category for expense.'); return; }
      if (type === 'income' && !senderName) { showToast('error', 'Sender name is required for income.'); return; }
      const body = { amount, type, paymentType, date: date || localToday(), notes };
      if (type === 'expense') { body.category = category || 'Other'; if (subcategory) body.subcategory = subcategory; } else body.senderName = senderName;
      setLoading('modal-btn-submit', true);
      try {
        const { data } = await apiPost('/api/transactions', body);
        showToast('success', type === 'income' ? 'Income added.' : 'Expense added.');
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

  // Open add modal if redirected from add-transaction page
  const params = new URLSearchParams(window.location.search);
  if (params.get('add') === '1') {
    history.replaceState({}, '', 'index.html');
    setTimeout(function () { openAddModal(); }, 300);
  }
})();
