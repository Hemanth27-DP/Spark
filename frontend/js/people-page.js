/**
 * People & Rules page: everything Spark remembers, with ways to correct or forget it.
 */
(function () {
  if (!requireAuth()) return;
  const view = document.getElementById('people-view');
  const errorBox = document.getElementById('people-error');
  const FIELD = 'w-full px-3 py-2 bg-slate-900 border border-slate-600 rounded-lg text-white text-sm';
  const YES = 'px-3 py-2 bg-blue-600 hover:bg-blue-500 rounded-lg text-sm font-medium text-white';
  const PLAIN = 'px-3 py-2 bg-slate-700 hover:bg-slate-600 rounded-lg text-sm font-medium text-slate-100';
  const CARD = 'p-4 bg-slate-800/50 border border-slate-700 rounded-xl';
  let memory = null;
  let editing = null;
  let search = '';
  let ruleSide = 'out';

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

  const field = (label, control) => `<label class="block text-xs text-slate-400"><span class="block mb-1">${label}</span>${control}</label>`;
  const usual = (p, type) => [p[type + 'Category'], p[type + 'Subcategory']].filter(Boolean).join(' › ');
  const keyLabel = (key) => (key.startsWith('upi:') ? key.slice(4) : `written as “${key.slice(5)}”`);

  function regularSection() {
    if (!memory.regular.length) return '';
    return `<section class="mb-8"><h3 class="font-medium text-white mb-1">Regular payments</h3>
      <p class="text-sm text-slate-400 mb-3">Worked out from what you saved. Expected dates are estimates.</p>
      <ul class="space-y-2">${memory.regular.map((r) => `<li class="${CARD} flex justify-between gap-3">
        <span class="min-w-0"><span class="block text-slate-100 break-words">${escapeHtml(r.name)}</span>
        <span class="block text-xs text-slate-400">${r.every[0].toUpperCase() + r.every.slice(1)} · last ${formatDate(r.lastDate)} · next around ${formatDate(r.nextDate)}</span></span>
        <span class="whitespace-nowrap font-semibold ${r.direction === 'in' ? 'text-emerald-400' : 'text-slate-100'}">about ${formatMoney(r.usual)}</span></li>`).join('')}</ul></section>`;
  }

  function editForm(p) {
    const pair = (type, label) => field(label, `<select name="${type}Category" class="${FIELD}">${Categories.options(type, p[type + 'Category'], 'No usual category')}</select>`)
      + field('Subcategory', `<input name="${type}Subcategory" maxlength="100" value="${escapeHtml(p[type + 'Subcategory'])}" class="${FIELD}">`);
    const others = memory.people.filter((o) => o._id !== p._id);
    return `<form data-form="person" data-id="${p._id}" class="mt-3 pt-3 border-t border-slate-700 space-y-3">
      ${field('Name', `<input name="name" required maxlength="200" value="${escapeHtml(p.name)}" class="${FIELD}">`)}
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">${pair('expense', 'When you pay them')}${pair('income', 'When they pay you')}</div>
      <div class="flex flex-wrap gap-2"><button class="${YES}">Save</button><button type="button" data-close class="${PLAIN}">Cancel</button>
        <button type="button" data-forget="${p._id}" class="px-3 py-2 text-sm text-red-300 hover:underline">Forget</button></div></form>
      ${others.length ? `<form data-form="join" data-id="${p._id}" class="mt-3 flex flex-wrap items-end gap-2"><div class="flex-1 min-w-40">${field('Also saved under another name?', `<select name="otherId" required class="${FIELD}"><option value="">Choose the other entry</option>${others.map((o) => `<option value="${o._id}">${escapeHtml(o.name)}${o.keys.find((k) => k.startsWith('upi:')) ? ' (' + escapeHtml(o.keys.find((k) => k.startsWith('upi:')).slice(4)) + ')' : ''}</option>`).join('')}</select>`)}</div><button class="${PLAIN}">Join into ${escapeHtml(p.name)}</button></form>` : ''}`;
  }

  function personCard(p) {
    const facts = [usual(p, 'expense') && `You pay: ${usual(p, 'expense')}`, usual(p, 'income') && `They pay you: ${usual(p, 'income')}`, `${p.count} ${p.count === 1 ? 'transaction' : 'transactions'}`].filter(Boolean).join(' · ');
    return `<li class="${CARD}"><div class="flex justify-between gap-3"><p class="font-medium text-slate-100 break-words min-w-0">${escapeHtml(p.name)}</p>
      <button type="button" data-edit="${p._id}" class="text-sm text-blue-400 hover:underline">Edit</button></div>
      <p class="text-sm text-slate-400 break-words">${escapeHtml(facts)}</p>
      <div class="flex flex-wrap gap-2 mt-2">${p.keys.map((k) => `<span class="text-xs px-2 py-1 rounded-full bg-slate-700/60 text-slate-200 break-all">${escapeHtml(keyLabel(k))}${editing === p._id ? ` <button type="button" data-forget-key="${escapeHtml(k)}" data-id="${p._id}" aria-label="Forget ${escapeHtml(keyLabel(k))}" class="text-slate-400 hover:text-red-300">×</button>` : ''}</span>`).join('')}</div>
      ${editing === p._id ? editForm(p) : ''}</li>`;
  }

  const wanted = () => memory.people.filter((p) => !search || [p.name, ...p.keys].some((t) => t.toLowerCase().includes(search)));
  const peopleList = () => wanted().map(personCard).join('') || `<li class="text-slate-500 text-sm">${memory.people.length ? 'No match.' : 'No one yet. Tick “Remember this” when you name a payment in Import.'}</li>`;

  function rulesSection() {
    const type = ruleSide === 'in' ? 'income' : 'expense';
    return `<section class="mt-8"><h3 class="font-medium text-white mb-1">Your rules</h3>
      <p class="text-sm text-slate-400 mb-3">For payments the bank describes the same way each time, such as AIRTEL. Rules fill in new imports only.</p>
      <form data-form="rule" class="${CARD} grid grid-cols-1 sm:grid-cols-2 gap-3 mb-3">
        ${field('When the description contains', `<input name="phrase" required minlength="3" maxlength="100" placeholder="e.g. airtel" class="${FIELD}">`)}
        ${field('And the money is', `<select name="side" class="${FIELD}"><option value="out" ${ruleSide === 'out' ? 'selected' : ''}>Going out</option><option value="in" ${ruleSide === 'in' ? 'selected' : ''}>Coming in</option></select>`)}
        ${field('Name it', `<input name="counterparty" maxlength="200" placeholder="Optional" class="${FIELD}">`)}
        ${field('Category', `<select name="category" class="${FIELD}">${Categories.options(type, '', 'Optional')}</select>`)}
        <div><button class="${YES}">Add rule</button></div></form>
      <ul class="space-y-2">${memory.rules.map((r) => `<li class="${CARD} flex justify-between gap-3"><span class="text-sm text-slate-200 break-words min-w-0">Contains “${escapeHtml(r.contains)}”, money ${r.side === 'in' ? 'in' : 'out'}: ${escapeHtml([r.counterparty, r.category].filter(Boolean).join(', '))}</span>
        <button type="button" data-remove-rule="${r._id}" class="text-sm text-red-300 hover:underline">Remove</button></li>`).join('')}</ul></section>`;
  }

  function draw() {
    view.innerHTML = `${regularSection()}
      <section><h3 class="font-medium text-white mb-3">People and shops (${memory.people.length})</h3>
      ${memory.people.length > 8 ? `<input type="search" id="people-search" value="${escapeHtml(search)}" placeholder="Search by name or UPI ID" aria-label="Search people" class="${FIELD} mb-3">` : ''}
      <ul id="people-list" class="space-y-2">${peopleList()}</ul></section>${rulesSection()}`;
  }

  async function reload() {
    [memory] = [(await apiGet('/api/memory')).data, await Categories.load()];
    draw();
  }

  view.addEventListener('input', (e) => {
    if (e.target.id !== 'people-search') return;
    search = e.target.value.toLowerCase().trim();
    document.getElementById('people-list').innerHTML = peopleList();
  });
  view.addEventListener('change', (e) => {
    if (e.target.name === 'side') {
      ruleSide = e.target.value;
      e.target.form.elements.category.innerHTML = Categories.options(ruleSide === 'in' ? 'income' : 'expense', '', 'Optional');
    }
  });

  view.addEventListener('click', (e) => {
    const { edit, forget, forgetKey, id, removeRule, close } = e.target.dataset;
    if (edit) { editing = editing === edit ? null : edit; draw(); }
    if (close !== undefined) { editing = null; draw(); }
    if (forgetKey) run(async () => { await apiPut('/api/memory/people/' + id, { forgetKey }); await reload(); });
    if (removeRule) run(async () => { await apiDelete('/api/memory/rules/' + removeRule); await reload(); });
    if (forget) {
      // A second press confirms, so one slip cannot forget someone
      if (!e.target.dataset.sure) { e.target.dataset.sure = '1'; e.target.textContent = 'Press again to forget. Transactions stay.'; return; }
      run(async () => { await apiDelete('/api/memory/people/' + forget); editing = null; await reload(); });
    }
  });

  view.addEventListener('submit', (e) => {
    e.preventDefault();
    const form = e.target;
    const values = Object.fromEntries(new FormData(form));
    run(async () => {
      if (form.dataset.form === 'person') { await apiPut('/api/memory/people/' + form.dataset.id, values); editing = null; }
      if (form.dataset.form === 'join') { await apiPost(`/api/memory/people/${form.dataset.id}/join`, values); editing = null; }
      if (form.dataset.form === 'rule') { const { phrase, ...rest } = values; await apiPost('/api/memory/rules', { contains: phrase, ...rest }); }
      await reload();
      showToast('success', 'Saved');
    });
  });

  run(reload);
})();
