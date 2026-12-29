/**
 * Import page: upload -> review -> approve -> saved.
 */
(function () {
  if (!requireAuth()) return;
  const { rowCard, button, option, groupByPerson, groupCard, FIELD, YES, PLAIN } = ImportReview;
  const view = document.getElementById('import-view');
  const errorBox = document.getElementById('import-error');
  const PAGE_SIZE = 50;
  const TABS = { needs_review: 'Needs your answer', people: 'Who and what', ready: 'Ready', skipped: 'Skipped', saved: 'Saved' };
  let state = { accounts: [], import: null, rows: [], selected: new Set(), editing: null, tab: null, shown: PAGE_SIZE, justSaved: 0 };
  let file = null;

  document.getElementById('btn-logout').addEventListener('click', function () {
    setToken(null);
    window.location.href = 'login.html';
  });

  function showError(message) {
    errorBox.textContent = message || '';
    errorBox.classList.toggle('hidden', !message);
    if (message) errorBox.scrollIntoView({ block: 'center' });
  }

  // Runs one action at a time and shows its problem, if it has one
  let busy = false;
  async function run(action) {
    if (busy) return;
    busy = true;
    showError('');
    view.setAttribute('aria-busy', 'true');
    try { await action(); } catch (err) { showError(err.message); }
    view.removeAttribute('aria-busy');
    busy = false;
  }

  /** 1 Upload, 2 Check, 3 Save: shows how much is left to do. */
  function steps(now) {
    return `<ol class="flex items-center gap-2 mb-6 text-sm">${['Upload', 'Check', 'Save'].map((name, i) => {
      const n = i + 1;
      const look = n < now ? 'bg-emerald-600 text-white' : n === now ? 'bg-blue-600 text-white' : 'bg-slate-800 text-slate-400';
      return `<li class="flex items-center gap-2 ${n > 1 ? 'flex-1' : ''}" ${n === now ? 'aria-current="step"' : ''}>${n > 1 ? '<span class="h-px flex-1 bg-slate-700"></span>' : ''}
        <span class="grid place-items-center w-6 h-6 rounded-full text-xs font-semibold ${look}">${n < now ? '✓' : n}</span><span class="${n === now ? 'text-white font-medium' : 'text-slate-400'}">${name}</span></li>`;
    }).join('')}</ol>`;
  }

  // ---------- Step 1: upload ----------

  async function showUpload() {
    history.replaceState(null, '', 'import.html');
    file = null;
    const [accounts, imports] = await Promise.all([apiGet('/api/accounts'), apiGet('/api/imports'), Categories.load()]);
    state.accounts = accounts.data.accounts;
    const bank = state.accounts.find((a) => a.type !== 'cash');
    view.innerHTML = `${steps(1)}
      <form id="upload-form" class="p-5 bg-slate-800/50 border border-slate-700 rounded-xl space-y-4">
        <label id="drop" class="block p-6 border-2 border-dashed border-slate-600 rounded-xl text-center cursor-pointer hover:border-blue-500 focus-within:border-blue-500">
          <span class="block font-medium text-white" id="file-name">Choose a file or drop it here</span>
          <span class="block text-sm text-slate-400 mt-1">PDF, Excel, CSV, or a payment screenshot, up to 10 MB</span>
          <input type="file" id="file" class="sr-only" accept=".pdf,.xlsx,.xls,.csv,.txt,image/png,image/jpeg,image/webp">
        </label>
        <details>
          <summary class="text-sm text-blue-400 cursor-pointer">Or paste text, such as a bank SMS</summary>
          <textarea id="paste" rows="4" maxlength="200000" placeholder="Rs.850 debited on 15-11-2025 to Rahul…" class="${FIELD} mt-2"></textarea>
        </details>
        <div>
          <label for="account" class="block text-sm text-slate-300 mb-1">Which account is it from?</label>
          <div class="flex gap-2"><select id="account" class="${FIELD}">${state.accounts.map((a) => option(a._id, a.name, a === bank)).join('')}</select>
          ${button(PLAIN + ' whitespace-nowrap', 'add-account', 'Add account')}</div>
        </div>
        <div id="password-box" class="hidden">
          <label for="file-password" class="block text-sm text-slate-300 mb-1">File password</label>
          <input type="password" id="file-password" autocomplete="off" class="${FIELD}">
          <p class="text-xs text-slate-500 mt-1">Used once to open the file. It is not saved.</p>
        </div>
        <button type="submit" id="btn-read" class="w-full py-2.5 bg-blue-600 hover:bg-blue-500 text-white font-semibold rounded-lg">Read transactions</button>
        <p class="text-xs text-slate-500">Your file is read by Spark itself and then dropped. It is not stored or sent to anyone.</p>
      </form>
      ${importHistory(imports.data.imports)}`;

    const input = document.getElementById('file');
    const drop = document.getElementById('drop');
    const choose = (chosen) => {
      file = chosen || null;
      document.getElementById('file-name').textContent = file ? file.name : 'Choose a file or drop it here';
      document.getElementById('password-box').classList.add('hidden');
      document.getElementById('file-password').value = '';
    };
    input.addEventListener('change', () => choose(input.files[0]));
    drop.addEventListener('dragover', (e) => e.preventDefault());
    drop.addEventListener('drop', (e) => { e.preventDefault(); choose(e.dataTransfer.files[0]); });
    document.getElementById('upload-form').addEventListener('submit', (e) => { e.preventDefault(); run(upload); });
  }

  function importHistory(imports) {
    if (!imports.length) return '';
    const line = (i) => {
      const c = i.counts;
      const parts = [`${i.detected} found`, `${c.saved} saved`, c.needs_review + c.ready + c.saving && `${c.needs_review + c.ready + c.saving} waiting`, c.skipped && `${c.skipped} skipped`,
        i.notUnderstood.length && `${i.notUnderstood.length} lines not understood`, i.discarded && 'rest thrown away'].filter(Boolean).join(' · ');
      return `<li><a href="import.html?id=${i._id}" class="block p-3 bg-slate-800/50 border border-slate-700 rounded-lg hover:border-blue-500/50">
        <span class="block text-slate-200 break-words">${escapeHtml(i.fileName)}</span>
        <span class="block text-xs text-slate-400">Uploaded ${new Date(i.uploadedAt).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })} · ${parts}</span></a></li>`;
    };
    return `<h3 class="text-sm font-medium text-slate-400 mt-8 mb-3">Earlier imports</h3><ul class="space-y-2">${imports.map(line).join('')}</ul>`;
  }

  async function upload() {
    const text = document.getElementById('paste').value.trim();
    if (!file && !text) throw new Error('Choose a file, or paste some text');
    const form = new FormData();
    form.append('accountId', document.getElementById('account').value);
    if (file) {
      const password = document.getElementById('file-password').value;
      if (password) form.append('password', password);
      form.append('file', file);
    } else form.append('text', text);

    setLoading('btn-read', true);
    try {
      const { data } = await apiUpload('/api/imports', form);
      state.tab = null;
      state.selected.clear();
      if (pictureUrl) URL.revokeObjectURL(pictureUrl);
      pictureUrl = file && data.import.source === 'image' ? URL.createObjectURL(file) : null;
      apply(data);
    } catch (err) {
      if (err.code === 'PASSWORD_NEEDED' || err.code === 'WRONG_PASSWORD') {
        document.getElementById('password-box').classList.remove('hidden');
        document.getElementById('file-password').focus();
      }
      throw err;
    } finally {
      if (document.getElementById('btn-read')) setLoading('btn-read', false);
    }
  }

  // ---------- Step 2: review ----------

  const openRows = () => state.rows.filter((r) => r.status === 'needs_review' || r.status === 'ready');

  function apply(data) {
    state = { ...state, import: data.import, rows: data.rows, balance: data.balance, earlierUpload: data.earlierUpload, justSaved: data.saved || 0 };
    const open = new Set(state.rows.filter((r) => r.status === 'needs_review' || r.status === 'ready').map((r) => r._id));
    state.selected = new Set([...state.selected].filter((id) => open.has(id)));
    const counts = state.import.counts;
    // Shown next to the others, though these rows are also counted under their own status
    counts.people = groupByPerson(openRows()).length;
    if (!state.tab || (state.tab !== 'saved' && !counts[state.tab])) state.tab = ['needs_review', 'ready', 'saved', 'skipped'].find((t) => counts[t]) || 'saved';
    history.replaceState(null, '', 'import.html?id=' + state.import._id);
    draw();
  }

  function draw() {
    const { import: item, rows } = state;
    const listed = rows.filter((r) => r.status === state.tab);
    const ready = item.counts.ready;
    view.innerHTML = `${steps(item.counts.needs_review || item.dateQuestion ? 2 : ready ? 3 : 4)}
      <div class="flex flex-wrap items-center justify-between gap-2 mb-4">
        <div class="min-w-0"><h3 class="font-medium text-white break-words">${escapeHtml(item.fileName)}</h3>
          <p class="text-sm text-slate-400">${item.detected} ${item.detected === 1 ? 'transaction' : 'transactions'} found · ${escapeHtml(item.accountName)}</p></div>
        ${button(PLAIN, 'new-import', 'Import another')}
      </div>
      ${state.earlierUpload && !item.counts.saved ? note(`You uploaded this same file on ${new Date(state.earlierUpload.uploadedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}. Repeated transactions are marked below.`) : ''}
      ${savedPanel()}
      ${item.dateQuestion ? dateOrderPanel(item.dateQuestion) : ''}
      <div class="flex flex-wrap gap-2 mb-4" role="tablist">${Object.entries(TABS).filter(([key]) => item.counts[key]).map(([key, label]) =>
        `<button type="button" role="tab" aria-selected="${key === state.tab}" data-action="tab" data-tab="${key}" class="px-3 py-1.5 rounded-full text-sm ${key === state.tab ? 'bg-blue-600 text-white' : 'bg-slate-800 text-slate-300'}">${label} (${item.counts[key]})</button>`).join('')}</div>
      ${ready && !item.counts.needs_review ? note(`Everything is checked, but ${ready === 1 ? 'this transaction is' : `these ${ready} transactions are`} not in your history yet. Press the green Save button at the bottom.`) : ''}
      ${bulkBar(listed)}
      ${picture()}
      ${state.tab === 'people' ? '<p class="text-sm text-slate-400 mb-3">Optional. Without an answer, spending is saved under Needs Review and you can name it later.</p>' : ''}
      <div class="space-y-3">${state.tab === 'people' ? groupByPerson(openRows()).slice(0, state.shown).map(groupCard).join('') : listed.slice(0, state.shown).map((r) => rowCard(r, state)).join('')}</div>
      ${listed.length > state.shown ? `<div class="mt-3 text-center">${button(PLAIN, 'more', `Show more (${listed.length - state.shown} left)`)}</div>` : ''}
      ${notUnderstood(item)}
      ${ready ? `<div class="above-menu sticky bottom-0 mt-4 py-3 bg-slate-950 border-t border-slate-700">
        <button type="button" data-action="save-all" class="w-full py-3 bg-emerald-600 hover:bg-emerald-500 text-white font-semibold rounded-lg">Save ${ready} ready ${ready === 1 ? 'transaction' : 'transactions'}</button></div>` : ''}
      ${item.counts.needs_review + ready ? `<div class="mt-4 text-center">${button('text-sm text-slate-400 hover:text-red-300 underline', 'discard', 'Throw away what is not saved')}</div>` : ''}`;
    if (state.editing) loadOriginals();
  }

  // The picture is shown straight from this device, so the answers can be compared with it
  let pictureUrl = null;
  const picture = () => (pictureUrl && state.import.source === 'image' && openRows().length
    ? `<details open class="mb-4"><summary class="text-sm text-slate-400 cursor-pointer">Your picture</summary><img src="${pictureUrl}" alt="The picture you uploaded" class="mt-2 max-h-96 rounded-lg border border-slate-700"></details>` : '');

  const note = (text) => `<div class="mb-4 p-3 rounded-lg bg-slate-800 border border-slate-600 text-sm text-slate-200">${escapeHtml(text)}</div>`;

  function dateOrderPanel(q) {
    return `<div class="mb-4 p-4 rounded-xl bg-amber-500/10 border border-amber-500/30">
      <p class="text-amber-100 mb-3">What does <strong>${escapeHtml(q.text)}</strong> mean in this file? One answer sets every date.</p>
      <div class="flex flex-wrap gap-2">${button(YES, 'date-order', formatDate(q.dayFirst), { order: 'dmy' })}${button(YES, 'date-order', formatDate(q.monthFirst), { order: 'mdy' })}</div></div>`;
  }

  function bulkBar(listed) {
    if (state.tab !== 'needs_review' && state.tab !== 'ready') return '';
    const count = state.selected.size;
    return `<div class="mb-3 flex flex-wrap items-center gap-2 text-sm text-slate-300">
      <label class="flex items-center gap-2"><input type="checkbox" data-select-all class="h-4 w-4" ${count && listed.every((r) => state.selected.has(r._id)) ? 'checked' : ''}> Select all</label>
      ${count ? `<span>${count} selected</span>
        ${bulkType(listed) ? `<select id="bulk-category" aria-label="Category for the selected transactions" class="${FIELD} !w-44">${Categories.options(bulkType(listed), '', 'Set category…')}</select>` : ''}
        ${listed.some((r) => state.selected.has(r._id) && r.questions.some((q) => q.code === 'picture')) ? button(PLAIN, 'bulk-correct', 'These are correct') : ''}
        ${button(PLAIN, 'bulk-skip', 'Skip selected')}` : ''}</div>`;
  }

  // One category can be set for several rows only if they share a list: all spending or all income
  function bulkType(listed) {
    const types = new Set(listed.filter((r) => state.selected.has(r._id)).map((r) => Categories.typeOf(r.kind, r.side)));
    return types.size === 1 ? [...types][0] : null;
  }

  function notUnderstood(item) {
    if (!item.notUnderstood.length) return '';
    return `<details class="mt-4 text-sm text-slate-400"><summary class="cursor-pointer">${item.notUnderstood.length === 1 ? '1 line was' : item.notUnderstood.length + ' lines were'} not understood</summary>
      <ul class="mt-2 space-y-1 text-xs">${item.notUnderstood.map((l) => `<li class="break-words">${escapeHtml(l)}</li>`).join('')}</ul></details>`;
  }

  // ---------- Step 3: saved ----------

  function months(rows) {
    const totals = new Map();
    for (const r of rows) {
      const key = r.date.slice(0, 7);
      const t = totals.get(key) || { count: 0 };
      t.count++;
      totals.set(key, t);
    }
    return [...totals].sort().map(([key, t]) => {
      const [year, month] = key.split('-');
      const name = new Date(`${key}-01T00:00:00Z`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
      return `<a class="text-blue-300 underline" href="transactions.html?month=${Number(month)}&year=${year}">${name}</a> (${t.count})`;
    }).join(', ');
  }

  const seeSaved = (saved) => {
    const dates = saved.map((r) => r.date).sort();
    return new URLSearchParams({ from: dates[0], to: dates.at(-1) });
  };

  function savedPanel() {
    const saved = state.rows.filter((r) => r.status === 'saved' && r.date);
    if (!saved.length) return '';
    const b = state.balance;
    const account = escapeHtml(state.import.accountName);
    const choices = b ? [
      b.before !== b.now && button(PLAIN, 'balance', `${formatMoney(b.before)}, as before the import`, { choice: 'before' }),
      b.statement && button(PLAIN, 'balance', `Match the statement: ${formatMoney(b.statement.balance)} on ${formatDate(b.statement.date)}`, { choice: 'statement' })
    ].filter(Boolean) : [];
    return `<div class="mb-4 p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/30">
      <p class="text-emerald-100">${saved.length} saved under ${saved.length === 1 ? 'its own date' : 'their own dates'}: ${months(saved)}</p>
      <p class="mt-3"><a href="transactions.html?${seeSaved(saved)}" class="${YES} inline-block">See ${saved.length === 1 ? 'it' : 'them'} in Transactions</a></p>
      ${choices.length ? `<p class="text-sm text-slate-200 mt-3 mb-2">${account} now shows <strong>${formatMoney(b.now)}</strong>. If that is wrong, choose the right balance:</p><div class="flex flex-wrap gap-2">${choices.join('')}</div>` : ''}</div>`;
  }

  // ---------- Dialogs ----------

  function dialog(html) {
    const box = document.createElement('div');
    box.className = 'fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4';
    box.innerHTML = `<div role="dialog" aria-modal="true" class="bg-slate-800 border border-slate-600 rounded-xl p-6 max-w-md w-full max-h-[90vh] overflow-y-auto">${html}</div>`;
    return new Promise((resolve) => {
      const close = (value) => { box.remove(); document.removeEventListener('keydown', onKey); resolve(value); };
      const onKey = (e) => { if (e.key === 'Escape') close(null); };
      document.addEventListener('keydown', onKey);
      box.addEventListener('click', (e) => { if (e.target === box || e.target.closest('[data-close]')) close(null); });
      box.querySelector('form').addEventListener('submit', (e) => { e.preventDefault(); close(new FormData(e.target)); });
      document.body.appendChild(box);
      box.querySelector('input, select, button')?.focus();
    });
  }
  const dialogButtons = (yes, no = 'Cancel') => `<div class="flex justify-end gap-2 mt-5"><button type="button" data-close class="${PLAIN}">${no}</button><button type="submit" class="${YES}">${yes}</button></div>`;

  function confirmSave(rows) {
    const sum = (side) => rows.filter((r) => r.side === side && !['transfer', 'credit_card_payment'].includes(r.kind)).reduce((t, r) => t + Math.round(r.amount * 100), 0) / 100;
    const dates = rows.map((r) => r.date).sort();
    const unnamed = rows.filter((r) => ['expense', 'refund'].includes(r.kind) && !r.category).length;
    const line = (label, value) => `<div class="flex justify-between gap-4 py-1"><dt class="text-slate-400">${label}</dt><dd class="text-right">${value}</dd></div>`;
    return dialog(`<form><h3 class="text-lg font-semibold mb-3">Save ${rows.length} ${rows.length === 1 ? 'transaction' : 'transactions'}?</h3><dl class="text-sm">
      ${line('Dates', formatDate(dates[0]) + (dates.at(-1) !== dates[0] ? ' to ' + formatDate(dates.at(-1)) : ''))}
      ${line('Money in', formatMoney(sum('in')))}${line('Money out', formatMoney(sum('out')))}
      ${unnamed ? line('Without a category', `${unnamed}, shown as Needs Review`) : ''}</dl>
      <p class="text-sm text-slate-300 mt-3">They appear in Transactions and in your reports only after you save.</p>${dialogButtons('Save', unnamed ? 'Add categories first' : 'Not yet')}</form>`);
  }

  async function addAccount() {
    const form = await dialog(`<form><h3 class="text-lg font-semibold mb-3">Add an account</h3><div class="space-y-3">
      <label class="block text-sm">Name<input name="name" required maxlength="60" placeholder="e.g. HDFC savings" class="${FIELD} mt-1"></label>
      <label class="block text-sm">Kind<select name="type" class="${FIELD} mt-1">${option('savings', 'Savings account')}${option('salary', 'Salary account')}${option('credit_card', 'Credit card')}${option('cash', 'Cash')}${option('other', 'Other')}</select></label>
      <label class="block text-sm">Balance now, or what you owe on a card (₹, optional)<input name="balance" type="number" min="0" step="0.01" class="${FIELD} mt-1"></label></div>${dialogButtons('Add')}</form>`);
    if (!form) return null;
    const { data } = await apiPost('/api/accounts', { name: form.get('name'), type: form.get('type'), balance: form.get('balance') });
    state.accounts = (await apiGet('/api/accounts')).data.accounts;
    return data.account;
  }

  // ---------- Clicks ----------

  async function send(rowIds, body) {
    const { needs_review: waited, people: unnamed } = state.import.counts;
    apply((await apiPut(`/api/imports/${state.import._id}/rows`, { rowIds, ...body })).data);
    // Answering a question does not save. After the last answer or name, ask right away, so nobody leaves thinking it did
    const { needs_review: left, people: stillUnnamed, ready } = state.import.counts;
    if (!left && ready && (waited || (unnamed && !stillUnnamed))) await save(state.rows.filter((r) => r.status === 'ready'));
  }

  async function save(rows) {
    if (!(await confirmSave(rows))) {
      // Most often the person wants to add names and categories first
      if (state.import.counts.people) { state.tab = 'people'; draw(); }
      return;
    }
    const { data } = await apiPost(`/api/imports/${state.import._id}/save`, { rowIds: rows.map((r) => r._id) });
    apply(data);
    if (data.saved) showToast('success', `${data.saved} saved`);
    if (data.held) showToast('info', `${data.held} need another look before they can be saved`);
    window.scrollTo(0, 0);
  }

  const cashAccount = () => state.accounts.find((a) => a.type === 'cash' && a._id !== state.import.accountId);

  const alike = (row, code) => openRows().filter((r) => r.upiId === row.upiId && r.counterparty === row.counterparty && r.questions.some((q) => q.code === code)).map((r) => r._id);

  const actions = {
    'new-import': () => showUpload(),
    'add-account': async (el, row) => {
      const account = await addAccount();
      if (!account) return;
      if (row) return send([row._id], { change: { otherAccountId: account._id } });
      const select = document.getElementById('account');
      select.insertAdjacentHTML('beforeend', option(account._id, account.name, true));
      select.value = account._id;
    },
    tab: (el) => { state.tab = el.dataset.tab; state.shown = PAGE_SIZE; state.selected.clear(); draw(); },
    more: () => { state.shown += PAGE_SIZE; draw(); },
    edit: (el, row) => { state.editing = row._id; draw(); },
    'close-edit': () => { state.editing = null; draw(); },
    confirm: (el, row) => send([row._id], { confirm: [el.dataset.code] }),
    set: (el, row) => send([row._id], { change: { [el.dataset.field]: el.dataset.value } }),
    enter: (el, row) => {
      const value = view.querySelector(`[data-row="${row._id}"] [data-answer="${el.dataset.code}"]`).value;
      if (!value) throw new Error('Fill in the answer first');
      return send([row._id], { change: { [{ otherAccount: 'otherAccountId', person: 'counterparty' }[el.dataset.code] || el.dataset.code]: value } });
    },
    // One answer covers every payment through the same UPI ID in this file
    'same-person': (el, row) => send(alike(row, el.dataset.code), { personId: el.dataset.person, remember: true }),
    'other-person': (el, row) => send(alike(row, el.dataset.code), { confirm: [el.dataset.code] }),
    'suggested-kind': (el, row) => {
      const cash = el.dataset.cash && cashAccount();
      return send([row._id], { change: { kind: el.dataset.kind, ...(cash && { otherAccountId: cash._id, counterparty: '' }) } });
    },
    skip: (el, row) => send([row._id], { skip: true }),
    unskip: (el, row) => send([row._id], {}),
    join: async (el, row) => apply((await apiPost(`/api/imports/${state.import._id}/rows/${row._id}/join-transfer`, {})).data),
    'bulk-skip': () => send([...state.selected], { skip: true }),
    'bulk-correct': () => send([...state.selected], { confirm: ['picture'] }),
    'save-one': (el, row) => save([row]),
    'save-all': () => save(state.rows.filter((r) => r.status === 'ready')),
    'date-order': async (el) => apply((await apiPut(`/api/imports/${state.import._id}/date-order`, { order: el.dataset.order })).data),
    balance: async (el) => { apply((await apiPost(`/api/imports/${state.import._id}/balance`, { choice: el.dataset.choice })).data); showToast('success', 'Balance updated'); },
    discard: async () => {
      const yes = await dialog(`<form><h3 class="text-lg font-semibold mb-2">Throw away what is not saved?</h3><p class="text-sm text-slate-300">Saved transactions stay. You can upload the file again later.</p>${dialogButtons('Throw away')}</form>`);
      if (!yes) return;
      await apiDelete(`/api/imports/${state.import._id}`);
      await showUpload();
    }
  };

  const rowOf = (el) => state.rows.find((r) => r._id === el.closest('[data-row]')?.dataset.row);

  view.addEventListener('click', (e) => {
    const el = e.target.closest('[data-action]');
    if (el) run(async () => actions[el.dataset.action](el, rowOf(el)));
  });

  view.addEventListener('change', (e) => {
    if (e.target.matches('[data-select]')) {
      const id = rowOf(e.target)._id;
      if (e.target.checked) state.selected.add(id); else state.selected.delete(id);
      draw();
    } else if (e.target.matches('[data-select-all]')) {
      state.selected = new Set(e.target.checked ? state.rows.filter((r) => r.status === state.tab).map((r) => r._id) : []);
      draw();
    } else if (e.target.id === 'bulk-category' && e.target.value) {
      run(() => send([...state.selected], { change: { category: e.target.value } }));
    } else if (e.target.dataset.list) {
      Categories.fillSubcategories(document.getElementById(e.target.dataset.list), e.target.dataset.type, e.target.value);
    } else if (e.target.name === 'category') {
      const row = rowOf(e.target);
      Categories.fillSubcategories(document.getElementById('row-subcategories'), Categories.typeOf(row.kind, row.side), e.target.value);
    } else if (e.target.name === 'kind') {
      // The form shows different fields for each kind, so keep what was typed and redraw
      const row = rowOf(e.target);
      const typeBefore = Categories.typeOf(row.kind, row.side);
      const typed = readForm(e.target.form);
      const side = { income: 'in', refund: 'in', interest: 'in', expense: 'out', investment: 'out', loan_payment: 'out' }[typed.kind] || row.side;
      Object.assign(row, typed, { side });
      if (Categories.typeOf(row.kind, side) !== typeBefore) row.category = row.subcategory = '';
      draw();
    }
  });

  const readForm = (form) => Object.fromEntries(new FormData(form));

  view.addEventListener('submit', (e) => {
    if (e.target.dataset.form === 'group') {
      e.preventDefault();
      const group = groupByPerson(openRows()).find((g) => g.key === e.target.dataset.key);
      const values = readForm(e.target);
      run(async () => {
        if (!values.category) throw new Error('Choose what it was for');
        const { remember, ...change } = values;
        await send(group.rows.map((r) => r._id), { change, remember: Boolean(remember) });
      });
      return;
    }
    if (e.target.dataset.form !== 'row') return;
    e.preventDefault();
    const row = rowOf(e.target);
    const { remember, ...values } = readForm(e.target);
    run(async () => {
      if (!values.amount) delete values.amount;
      if (!values.date) delete values.date;
      if (!values.otherAccountId) delete values.otherAccountId;
      state.editing = null;
      try { await send([row._id], { change: values, remember: Boolean(remember) }); } catch (err) { state.editing = row._id; throw err; }
    });
  });

  async function loadOriginals() {
    const select = view.querySelector('select[name="linkedTransactionId"]');
    const row = select && rowOf(select);
    if (!row) return;
    const { data } = await apiGet(`/api/imports/${state.import._id}/rows/${row._id}/originals`).catch(() => ({ data: { transactions: [] } }));
    select.insertAdjacentHTML('beforeend', data.transactions.map((t) =>
      option(t._id, `${formatDate(t.date)} · ${t.counterparty || t.category || 'No name'} · ${formatMoney(t.amount)}`, t._id === row.linkedTransactionId)).join(''));
  }

  // ---------- Start ----------

  run(async () => {
    const id = new URLSearchParams(window.location.search).get('id');
    if (!id) return showUpload();
    const [accounts] = await Promise.all([apiGet('/api/accounts'), Categories.load()]);
    state.accounts = accounts.data.accounts;
    apply((await apiGet('/api/imports/' + encodeURIComponent(id))).data);
  });
})();
