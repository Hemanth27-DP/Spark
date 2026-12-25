/**
 * Edit transaction: dynamic form (expense vs income), senderName, validation, toast, loading
 */
(function () {
  const params = new URLSearchParams(window.location.search);
  const id = params.get('id');
  const container = document.getElementById('form-container');
  const messageEl = document.getElementById('form-message');

  if (!requireAuth()) return;
  if (!id) {
    window.location.href = 'transactions.html';
    return;
  }

  document.getElementById('btn-logout').addEventListener('click', function () {
    setToken(null);
    window.location.href = 'login.html';
  });

  function showMessage(text, isError) {
    messageEl.textContent = text;
    messageEl.className = 'mb-4 p-3 rounded-lg text-sm ' + (isError ? 'bg-red-500/20 text-red-400' : 'bg-green-500/20 text-green-400');
    messageEl.classList.remove('hidden');
  }

  function toggleEditFieldsByType() {
    const typeSelect = document.getElementById('type');
    const expenseFields = document.getElementById('edit-expense-fields');
    const incomeFields = document.getElementById('edit-income-fields');
    const categorySelect = document.getElementById('category');
    const senderNameInput = document.getElementById('senderName');
    if (!typeSelect || !expenseFields || !incomeFields) return;
    const isExpense = typeSelect.value === 'expense';
    if (isExpense) {
      expenseFields.classList.remove('hidden');
      incomeFields.classList.add('hidden');
      categorySelect.setAttribute('required', 'required');
      if (senderNameInput) senderNameInput.removeAttribute('required');
    } else {
      expenseFields.classList.add('hidden');
      incomeFields.classList.remove('hidden');
      categorySelect.removeAttribute('required');
      if (senderNameInput) senderNameInput.setAttribute('required', 'required');
    }
  }

  async function loadTransaction() {
    try {
      const { data } = await apiGet('/api/transactions/' + id);
      const t = data.transaction;
      const dateStr = new Date(t.date).toISOString().slice(0, 10);
      container.innerHTML = `
        <form id="edit-form" class="space-y-4">
          <div>
            <label class="block text-sm font-medium text-slate-300 mb-1">Type *</label>
            <select id="type" name="type" required class="w-full px-4 py-2.5 bg-slate-900 border border-slate-600 rounded-lg text-white focus:ring-2 focus:ring-blue-500">
              <option value="expense" ${t.type === 'expense' ? 'selected' : ''}>Expense</option>
              <option value="income" ${t.type === 'income' ? 'selected' : ''}>Income</option>
            </select>
          </div>
          <div>
            <label for="amount" class="block text-sm font-medium text-slate-300 mb-1">Amount (₹) *</label>
            <input type="number" id="amount" value="${t.amount}" min="0.01" step="0.01" required class="w-full px-4 py-2.5 bg-slate-900 border border-slate-600 rounded-lg text-white focus:ring-2 focus:ring-blue-500">
          </div>
          <div id="edit-expense-fields" class="space-y-4 ${t.type === 'income' ? 'hidden' : ''}">
            <div>
              <label for="category" class="block text-sm font-medium text-slate-300 mb-1">Category *</label>
              <select id="category" name="category" class="w-full px-4 py-2.5 bg-slate-900 border border-slate-600 rounded-lg text-white focus:ring-2 focus:ring-blue-500">
                <option value="">Select category</option>
                <option value="Groceries" ${t.category === 'Groceries' ? 'selected' : ''}>Groceries</option>
                <option value="Petrol" ${t.category === 'Petrol' ? 'selected' : ''}>Petrol</option>
                <option value="Merchant" ${t.category === 'Merchant' ? 'selected' : ''}>Merchant</option>
                <option value="People" ${t.category === 'People' ? 'selected' : ''}>People</option>
                <option value="Other" ${t.category === 'Other' ? 'selected' : ''}>Other</option>
              </select>
            </div>
            <div>
              <label for="subcategory" class="block text-sm font-medium text-slate-300 mb-1">Subcategory (optional)</label>
              <input type="text" id="subcategory" value="${(t.subcategory || '').replace(/"/g, '&quot;')}" class="w-full px-4 py-2.5 bg-slate-900 border border-slate-600 rounded-lg text-white focus:ring-2 focus:ring-blue-500">
            </div>
          </div>
          <div id="edit-income-fields" class="${t.type === 'expense' ? 'hidden' : ''}">
            <div>
              <label for="senderName" class="block text-sm font-medium text-slate-300 mb-1">Sender Name *</label>
              <input type="text" id="senderName" value="${(t.senderName || '').replace(/"/g, '&quot;')}" class="w-full px-4 py-2.5 bg-slate-900 border border-slate-600 rounded-lg text-white focus:ring-2 focus:ring-blue-500">
            </div>
          </div>
          <div>
            <label for="paymentType" class="block text-sm font-medium text-slate-300 mb-1">Payment type *</label>
            <select id="paymentType" name="paymentType" required class="w-full px-4 py-2.5 bg-slate-900 border border-slate-600 rounded-lg text-white focus:ring-2 focus:ring-blue-500">
              <option value="cash" ${t.paymentType === 'cash' ? 'selected' : ''}>Cash</option>
              <option value="bank" ${t.paymentType === 'bank' ? 'selected' : ''}>Bank</option>
            </select>
          </div>
          <div>
            <label for="date" class="block text-sm font-medium text-slate-300 mb-1">Date *</label>
            <input type="date" id="date" value="${dateStr}" required class="w-full px-4 py-2.5 bg-slate-900 border border-slate-600 rounded-lg text-white focus:ring-2 focus:ring-blue-500">
          </div>
          <div>
            <label for="notes" class="block text-sm font-medium text-slate-300 mb-1">Notes (optional)</label>
            <textarea id="notes" rows="2" class="w-full px-4 py-2.5 bg-slate-900 border border-slate-600 rounded-lg text-white resize-none focus:ring-2 focus:ring-blue-500">${(t.notes || '').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</textarea>
          </div>
          <button type="submit" id="btn-submit" class="w-full py-2.5 bg-blue-600 hover:bg-blue-500 text-white font-semibold rounded-lg transition">Save changes</button>
        </form>
      `;

      document.getElementById('type').addEventListener('change', toggleEditFieldsByType);
      toggleEditFieldsByType();

      document.getElementById('edit-form').addEventListener('submit', async function (e) {
        e.preventDefault();
        const amount = parseFloat(document.getElementById('amount').value);
        const type = document.getElementById('type').value;
        const category = document.getElementById('category').value.trim();
        const subcategory = document.getElementById('subcategory').value.trim();
        const senderName = document.getElementById('senderName').value.trim();
        const paymentType = document.getElementById('paymentType').value;
        const date = document.getElementById('date').value;
        const notes = document.getElementById('notes').value.trim();

        if (!amount || amount <= 0) {
          showMessage('Enter a valid amount.', true);
          return;
        }
        if (type === 'expense' && !category) {
          showMessage('Category is required for expense.', true);
          return;
        }
        if (type === 'income' && !senderName) {
          showMessage('Sender name is required for income.', true);
          return;
        }

        const body = { amount, type, paymentType, date, notes: notes || undefined };
        if (type === 'expense') {
          body.category = category || 'Other';
          if (subcategory) body.subcategory = subcategory;
        } else {
          body.senderName = senderName;
        }

        setLoading('btn-submit', true);
        try {
          await apiPut('/api/transactions/' + id, body);
          if (typeof showToast === 'function') showToast('success', 'Transaction updated.');
          showMessage('Transaction updated.');
          setTimeout(function () { window.location.href = 'transactions.html'; }, 800);
        } catch (err) {
          showMessage(err.message || 'Update failed.', true);
          if (typeof showToast === 'function') showToast('error', err.message);
        } finally {
          setLoading('btn-submit', false);
        }
      });
    } catch (err) {
      container.innerHTML = '<p class="text-red-400">Transaction not found or failed to load.</p>';
      if (typeof showToast === 'function') showToast('error', err.message || 'Failed to load.');
    }
  }

  loadTransaction();
})();
