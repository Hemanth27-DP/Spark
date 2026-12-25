/**
 * Add transaction: dynamic form (expense vs income), inline validation, toast, loading
 */
(function () {
  const form = document.getElementById('transaction-form');
  const typeSelect = document.getElementById('type');
  const expenseFields = document.getElementById('expense-fields');
  const incomeFields = document.getElementById('income-fields');
  const categorySelect = document.getElementById('category');
  const senderNameInput = document.getElementById('senderName');
  const dateInput = document.getElementById('date');
  const btnSubmit = document.getElementById('btn-submit');

  if (!requireAuth()) return;

  if (dateInput) dateInput.value = new Date().toISOString().slice(0, 10);

  document.getElementById('btn-logout').addEventListener('click', function () {
    setToken(null);
    window.location.href = 'login.html';
  });

  function toggleFieldsByType() {
    const isExpense = typeSelect.value === 'expense';
    if (isExpense) {
      expenseFields.classList.remove('hidden');
      incomeFields.classList.add('hidden');
      categorySelect.removeAttribute('required');
      senderNameInput.removeAttribute('required');
      categorySelect.setAttribute('required', 'required');
    } else {
      expenseFields.classList.add('hidden');
      incomeFields.classList.remove('hidden');
      categorySelect.removeAttribute('required');
      senderNameInput.setAttribute('required', 'required');
    }
  }

  typeSelect.addEventListener('change', function () {
    clearInlineErrors(form);
    toggleFieldsByType();
  });
  toggleFieldsByType();

  function validate() {
    clearInlineErrors(form);
    let valid = true;
    const amount = parseFloat(document.getElementById('amount').value);
    if (!amount || amount <= 0) {
      showInlineError('amount', 'Enter a valid amount');
      valid = false;
    }
    const type = typeSelect.value;
    if (type === 'expense') {
      if (!categorySelect.value || !categorySelect.value.trim()) {
        showInlineError('category', 'Select a category for expense');
        valid = false;
      }
    } else {
      if (!senderNameInput.value || !senderNameInput.value.trim()) {
        showInlineError('senderName', 'Sender name is required for income');
        valid = false;
      }
    }
    const date = dateInput.value;
    if (!date) {
      showInlineError('date', 'Select date');
      valid = false;
    }
    return valid;
  }

  form.addEventListener('submit', async function (e) {
    e.preventDefault();
    if (!validate()) {
      if (typeof showToast === 'function') showToast('error', 'Please fix the errors below.');
      return;
    }
    const amount = parseFloat(document.getElementById('amount').value);
    const type = typeSelect.value;
    const category = document.getElementById('category').value.trim();
    const subcategory = document.getElementById('subcategory').value.trim();
    const senderName = document.getElementById('senderName').value.trim();
    const paymentType = document.getElementById('paymentType').value;
    const date = document.getElementById('date').value;
    const notes = document.getElementById('notes').value.trim();

    setLoading(btnSubmit, true);
    try {
      const body = {
        amount,
        type,
        paymentType,
        date: date || new Date().toISOString().slice(0, 10),
        notes: notes || undefined
      };
      if (type === 'expense') {
        body.category = category || 'Other';
        if (subcategory) body.subcategory = subcategory;
      } else {
        body.senderName = senderName;
      }
      await apiPost('/api/transactions', body);
      if (typeof showToast === 'function') showToast('success', type === 'income' ? 'Income added.' : 'Expense added.');
      form.reset();
      dateInput.value = new Date().toISOString().slice(0, 10);
      toggleFieldsByType();
      setTimeout(function () { window.location.href = 'index.html'; }, 800);
    } catch (err) {
      if (typeof showToast === 'function') showToast('error', err.message || 'Failed to add transaction.');
      showInlineError('amount', err.message);
    } finally {
      setLoading(btnSubmit, false);
    }
  });
})();
