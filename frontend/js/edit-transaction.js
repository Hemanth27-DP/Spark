/**
 * Edit any transaction except a balance adjustment.
 */
(function () {
  if (!requireAuth()) return;
  const id = new URLSearchParams(window.location.search).get('id');
  const container = document.getElementById('form-container');
  const messageEl = document.getElementById('form-message');
  const FIELD = 'w-full px-4 py-2.5 bg-slate-900 border border-slate-600 rounded-lg text-white focus:ring-2 focus:ring-blue-500';
  const MOVES = ['transfer', 'credit_card_payment'];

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
  }

  const option = (value, label, selected) => `<option value="${escapeHtml(value)}" ${selected ? 'selected' : ''}>${escapeHtml(label)}</option>`;
  const field = (id, label, control) => `<div data-field="${id}"><label for="${id}" class="block text-sm font-medium text-slate-300 mb-1">${label}</label>${control}</div>`;

  const categoryType = () => Categories.typeOf(document.getElementById('kind').value, document.getElementById('direction').value);
  const fillSubcategories = () => Categories.fillSubcategories(document.getElementById('subcategory-list'), categoryType(), document.getElementById('category').value);
  let savedType = null;
  let savedCategory = '';
  let shownType = null;

  // Shows only the fields that make sense for the chosen kind
  function showFields() {
    const kind = document.getElementById('kind').value;
    const show = (name, visible) => container.querySelector(`[data-field="${name}"]`).classList.toggle('hidden', !visible);
    const isMove = MOVES.includes(kind);
    show('toAccountId', isMove);
    show('direction', kind === 'reversal');
    const type = categoryType();
    show('category', type);
    show('subcategory', type);
    if (type) {
      const select = document.getElementById('category');
      const known = type === shownType ? select.value : '';
      select.innerHTML = Categories.options(type, known || (type === savedType ? savedCategory : ''), 'Select category');
      shownType = type;
      fillSubcategories();
    }
    show('counterparty', !isMove);
    container.querySelector('label[for="counterparty"]').textContent = kind === 'income' ? 'Sender Name *' : 'Person or shop';
    container.querySelector('label[for="accountId"]').textContent = isMove ? 'From account *' : 'Account *';
  }

  function render(t, accounts) {
    const kinds = Object.keys(KIND_LABELS).filter((k) => k !== 'adjustment');
    const accountOptions = (selected) => accounts.map((a) => option(a._id, a.name, a._id === selected)).join('');
    container.innerHTML = `<form id="edit-form" class="space-y-4">
      ${field('kind', 'What is it? *', `<select id="kind" class="${FIELD}">${kinds.map((k) => option(k, KIND_LABELS[k], k === t.type)).join('')}</select>`)}
      ${field('amount', 'Amount (₹) *', `<input type="number" id="amount" value="${t.amount}" min="0.01" step="0.01" required class="${FIELD}">`)}
      ${field('direction', 'Which way did the money go? *', `<select id="direction" class="${FIELD}">${option('in', 'It came back to me', t.direction === 'in')}${option('out', 'It was taken back', t.direction === 'out')}</select>`)}
      ${field('counterparty', 'Person or shop', `<input type="text" id="counterparty" maxlength="200" value="${escapeHtml(t.counterparty)}" class="${FIELD}">`)}
      ${field('category', 'Category *', `<select id="category" class="${FIELD}"></select>`)}
      ${field('subcategory', 'Subcategory (optional)', `<input type="text" id="subcategory" maxlength="100" value="${escapeHtml(t.subcategory)}" list="subcategory-list" class="${FIELD}"><datalist id="subcategory-list"></datalist>`)}
      ${field('accountId', 'Account *', `<select id="accountId" class="${FIELD}">${accountOptions(t.accountId)}</select>`)}
      ${field('toAccountId', 'To account *', `<select id="toAccountId" class="${FIELD}">${option('', 'Choose an account', !t.toAccountId)}${accountOptions(t.toAccountId)}</select>`)}
      ${field('date', 'Date *', `<input type="date" id="date" value="${t.date}" required class="${FIELD}">`)}
      ${field('notes', 'Notes (optional)', `<textarea id="notes" rows="2" maxlength="1000" class="${FIELD} resize-none">${escapeHtml(t.notes)}</textarea>`)}
      ${t.source === 'import' ? `<p class="text-xs text-slate-500 break-words">Imported on ${new Date(t.importedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}. Original description: ${escapeHtml(t.originalNarration || 'none')}${t.reference ? ' · Ref ' + escapeHtml(t.reference) : ''}</p>` : ''}
      <button type="submit" id="btn-submit" class="w-full py-2.5 bg-blue-600 hover:bg-blue-500 text-white font-semibold rounded-lg transition">Save changes</button>
    </form>`;
    savedType = Categories.typeOf(t.type, t.direction);
    savedCategory = t.category;
    document.getElementById('kind').addEventListener('change', showFields);
    document.getElementById('direction').addEventListener('change', showFields);
    document.getElementById('category').addEventListener('change', fillSubcategories);
    document.getElementById('edit-form').addEventListener('submit', submit);
    showFields();
  }

  async function submit(e) {
    e.preventDefault();
    const body = {};
    for (const name of ['kind', 'amount', 'direction', 'counterparty', 'category', 'subcategory', 'accountId', 'toAccountId', 'date', 'notes']) {
      body[name] = document.getElementById(name).value.trim();
    }
    setLoading('btn-submit', true);
    try {
      await apiPut('/api/transactions/' + id, body);
      showToast('success', 'Transaction updated.');
      const [year, month] = body.date.split('-');
      setTimeout(function () { window.location.href = `transactions.html?month=${Number(month)}&year=${year}`; }, 800);
    } catch (err) {
      showMessage(err.message || 'Update failed.', true);
    } finally {
      setLoading('btn-submit', false);
    }
  }

  Promise.all([apiGet('/api/transactions/' + encodeURIComponent(id)), apiGet('/api/accounts'), Categories.load()])
    .then(([tx, accounts]) => render(tx.data.transaction, accounts.data.accounts))
    .catch(function (err) {
      container.innerHTML = '<p class="text-red-400">Transaction not found or failed to load.</p>';
      showToast('error', err.message);
    });
})();
