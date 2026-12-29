/**
 * How transactions are listed, on the Dashboard and on Transactions: newest day first, one heading per day.
 */
(function (global) {
  const isMove = (t) => t.direction === 'move';

  const titleOf = (t) => (isMove(t) ? `${t.accountName} → ${t.toAccountName}` : t.counterparty || (t.type === 'expense' || t.type === 'income' ? t.category || 'No name' : KIND_LABELS[t.type]));

  function detailsOf(t) {
    const category = [t.category || (t.type === 'expense' ? 'Needs Review' : ''), t.subcategory].filter(Boolean).join(' › ');
    const kind = t.type === 'expense' || t.type === 'income' ? '' : KIND_LABELS[t.type];
    return [kind, category, !isMove(t) && t.accountName, t.time, t.source === 'import' && 'Imported'].filter((part) => part && part !== titleOf(t)).join(' · ');
  }

  function row(t, canDelete) {
    const title = titleOf(t);
    const income = t.direction === 'in';
    const canEdit = t.type !== 'adjustment'; // corrected on the Profile page instead
    const content = `<span aria-hidden="true" class="grid place-items-center shrink-0 w-10 h-10 rounded-full font-semibold ${income ? 'bg-emerald-500/15 text-emerald-300' : 'bg-slate-700/70 text-slate-200'}">${escapeHtml(isMove(t) ? '⇄' : (title.match(/[\p{L}\p{N}]/u) || ['•'])[0].toUpperCase())}</span>
      <span class="flex-1 min-w-0"><span class="block text-slate-100 font-medium truncate">${escapeHtml(title)}</span>
        <span class="block text-sm text-slate-400 truncate">${escapeHtml(detailsOf(t))}</span>
        ${t.notes ? `<span class="block text-xs text-slate-500 truncate">${escapeHtml(t.notes)}</span>` : ''}</span>
      <span class="font-semibold tabular-nums whitespace-nowrap ${income ? 'text-emerald-400' : 'text-slate-100'}">${isMove(t) ? '' : income ? '+' : '−'}${formatMoney(t.amount)}</span>`;
    const box = 'flex flex-1 min-w-0 items-center gap-3 p-3 sm:px-4';
    return `<li data-id="${t._id}" class="flex items-center hover:bg-slate-800/60">
      ${canEdit ? `<a href="edit-transaction.html?id=${t._id}" title="Edit" class="${box}">${content}</a>` : `<div class="${box}">${content}</div>`}
      ${canDelete ? `<button type="button" data-delete="${t._id}" aria-label="Delete ${escapeHtml(title)}, ${formatMoney(t.amount)}" class="p-3 mr-1 rounded-lg text-slate-500 hover:text-red-400">${ICONS.trash}</button>` : ''}</li>`;
  }

  function dayName(date) {
    const day = new Date(date + 'T00:00:00Z').toLocaleDateString('en-GB', { weekday: 'long', timeZone: 'UTC' });
    return date === localToday() ? 'Today' : `${day}, ${formatDate(date)}`;
  }

  function transactionList(transactions, { canDelete = false } = {}) {
    const days = new Map();
    for (const t of transactions) days.set(t.date, [...(days.get(t.date) || []), t]);
    return [...days].map(([date, list]) => `<section class="mb-4"><h3 class="px-1 mb-1.5 text-xs font-medium text-slate-400">${dayName(date)}</h3>
      <ul class="bg-slate-900 border border-slate-700 rounded-xl overflow-hidden divide-y divide-slate-800">${list.map((t) => row(t, canDelete)).join('')}</ul></section>`).join('');
  }

  /** Imported payments that were checked but not saved are in no list and no total, so say where they are. */
  async function showWaitingImports(box) {
    const { data } = await apiGet('/api/imports').catch(() => ({ data: { imports: [] } }));
    const left = (i) => i.counts.needs_review + i.counts.ready + i.counts.saving;
    const waiting = data.imports.filter((i) => !i.discarded && left(i));
    const count = waiting.reduce((sum, i) => sum + left(i), 0);
    box.classList.toggle('hidden', !count);
    if (!count) return;
    box.innerHTML = `<strong>${count} imported ${count === 1 ? 'transaction is' : 'transactions are'} not saved yet,</strong> so ${count === 1 ? 'it is' : 'they are'} not counted. Finish: `
      + waiting.map((i) => `<a href="import.html?id=${i._id}" class="text-blue-300 underline break-words">${escapeHtml(i.fileName)}</a>`).join(', ');
  }

  global.transactionList = transactionList;
  global.showWaitingImports = showWaitingImports;
})(window);
