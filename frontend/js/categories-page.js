/**
 * Categories page: see the lists, add your own names, and move old transactions to new names.
 */
(function () {
  if (!requireAuth()) return;
  const view = document.getElementById('categories-view');
  const errorBox = document.getElementById('categories-error');
  const FIELD = 'px-3 py-2 bg-slate-900 border border-slate-600 rounded-lg text-white text-sm';
  const YES = 'px-3 py-2 bg-blue-600 hover:bg-blue-500 rounded-lg text-sm font-medium text-white';
  let type = 'expense';

  document.getElementById('btn-logout').addEventListener('click', function () {
    setToken(null);
    window.location.href = 'login.html';
  });

  async function run(action) {
    errorBox.classList.add('hidden');
    try { await action(); } catch (err) {
      errorBox.textContent = err.message;
      errorBox.classList.remove('hidden');
      errorBox.scrollIntoView({ block: 'center' });
    }
  }

  const removeButton = (c) => (c.custom ? ` <button type="button" data-remove="${c._id}" class="text-slate-400 hover:text-red-300" aria-label="Remove ${escapeHtml(c.name)}">×</button>` : '');

  async function draw() {
    const tree = await Categories.load(true);
    view.innerHTML = `${oldNames(tree)}
      <div class="flex gap-2 mb-4">${['expense', 'income'].map((t) => `<button type="button" data-type="${t}" class="px-3 py-1.5 rounded-full text-sm ${t === type ? 'bg-blue-600 text-white' : 'bg-slate-800 text-slate-300'}">${t === 'expense' ? 'Spending' : 'Income'}</button>`).join('')}</div>
      <form data-form="add" class="flex gap-2 mb-4"><input name="name" required maxlength="60" placeholder="New category" aria-label="New category" class="${FIELD} flex-1 min-w-0"><button class="${YES}">Add</button></form>
      <ul class="space-y-3">${tree[type].map((c) => `<li class="p-4 bg-slate-800/50 border border-slate-700 rounded-xl">
        <p class="font-medium text-slate-100 break-words">${escapeHtml(c.name)}${removeButton(c)}</p>
        <div class="flex flex-wrap gap-2 mt-2">${c.subcategories.map((s) => `<span class="text-xs px-2 py-1 rounded-full bg-slate-700/60 text-slate-200">${escapeHtml(s.name)}${removeButton(s)}</span>`).join('')}</div>
        <form data-form="add" data-parent="${escapeHtml(c.name)}" class="flex gap-2 mt-3"><input name="name" required maxlength="60" placeholder="Add a subcategory" aria-label="Add a subcategory to ${escapeHtml(c.name)}" class="${FIELD} flex-1 min-w-0"><button class="${YES}">Add</button></form></li>`).join('')}</ul>`;
  }

  function oldNames(tree) {
    if (!tree.old.length) return '';
    // Only the names whose meaning is certain get a suggestion
    const suggested = { Groceries: ['Food & Dining', 'Groceries'], Petrol: ['Transportation', 'Fuel'], Other: ['Other Expenses', ''] };
    return `<section class="mb-6 p-4 rounded-xl bg-amber-500/10 border border-amber-500/30">
      <h3 class="text-amber-100 font-medium mb-1">Old category names</h3>
      <p class="text-sm text-slate-300 mb-3">These transactions use names from the earlier version. Move them when you like. Amounts and dates do not change.</p>
      ${tree.old.map((o) => {
        const [category, subcategory] = suggested[o.name] || ['', ''];
        return `<form data-form="move" data-from="${escapeHtml(o.name)}" class="flex flex-wrap items-center gap-2 mt-2">
          <span class="text-sm text-slate-100 w-40">${escapeHtml(o.name)} (${o.count})</span>
          <select name="category" required aria-label="New category for ${escapeHtml(o.name)}" class="${FIELD}">${Categories.options('expense', category, 'Move to…')}</select>
          <input name="subcategory" maxlength="100" value="${escapeHtml(subcategory)}" placeholder="Subcategory (optional)" aria-label="Subcategory" class="${FIELD}">
          <button class="${YES}">Move</button></form>`;
      }).join('')}</section>`;
  }

  view.addEventListener('click', (e) => {
    const remove = e.target.closest('[data-remove]');
    const tab = e.target.closest('[data-type]');
    if (tab) { type = tab.dataset.type; run(draw); }
    if (remove) run(async () => { await apiDelete('/api/categories/' + remove.dataset.remove); await draw(); });
  });

  view.addEventListener('submit', (e) => {
    e.preventDefault();
    const form = e.target;
    const values = Object.fromEntries(new FormData(form));
    run(async () => {
      if (form.dataset.form === 'add') {
        await apiPost('/api/categories', { type, parent: form.dataset.parent || '', name: values.name });
      } else {
        const { data } = await apiPost('/api/categories/move', { type: 'expense', from: { category: form.dataset.from }, to: values });
        showToast('success', `${data.moved} moved to ${values.category}`);
      }
      await draw();
    });
  });

  run(draw);
})();
