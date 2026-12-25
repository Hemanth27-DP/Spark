/**
 * Draws the review screen: one card per transaction, with its questions and its edit form.
 * Only builds HTML. What happens on a click is in import.js.
 */
(function (global) {
  const FIELD = 'w-full px-3 py-2 bg-slate-900 border border-slate-600 rounded-lg text-white text-sm';
  const YES = 'px-3 py-1.5 bg-blue-600 hover:bg-blue-500 rounded-lg text-sm font-medium text-white';
  const PLAIN = 'px-3 py-1.5 bg-slate-700 hover:bg-slate-600 rounded-lg text-sm font-medium text-slate-100';
  const CATEGORIES = ['Groceries', 'Petrol', 'Merchant', 'People', 'Other'];
  const METHODS = { upi: 'UPI', bank_transfer: 'Bank transfer', debit_card: 'Debit card', credit_card: 'Credit card', cash: 'Cash', other: 'Other' };
  const MOVES = ['transfer', 'credit_card_payment'];

  const option = (value, label, selected) => `<option value="${escapeHtml(value)}" ${selected ? 'selected' : ''}>${escapeHtml(label)}</option>`;
  const button = (look, action, label, data) => `<button type="button" class="${look}" data-action="${action}" ${Object.entries(data || {}).map(([k, v]) => `data-${k}="${escapeHtml(v)}"`).join(' ')}>${escapeHtml(label)}</button>`;

  function accountOptions(accounts, except, selected) {
    return option('', 'Choose an account', !selected) + accounts.filter((a) => a._id !== except).map((a) => option(a._id, a.name, a._id === selected)).join('');
  }

  function answers(question, row, state) {
    const code = question.code.split(':')[0];
    const correct = (label) => button(PLAIN, 'confirm', label, { code: question.code });
    const enter = (type, extra) => `<input type="${type}" ${extra || ''} class="${FIELD} !w-44" data-answer="${code}" aria-label="${escapeHtml(question.text)}">${button(YES, 'enter', 'OK', { code })}`;
    switch (code) {
      case 'amount': return enter('number', 'min="0.01" step="0.01" inputmode="decimal" placeholder="₹"');
      case 'date': {
        const thisYear = Number(localToday().slice(0, 4));
        const pad = (n) => String(n).padStart(2, '0');
        const choices = row.dateChoices || (row.dateWithoutYear
          ? [0, 1, 2].map((back) => `${thisYear - back}-${pad(row.dateWithoutYear.month)}-${pad(row.dateWithoutYear.day)}`).filter((d) => d <= localToday()) : []);
        return choices.map((d) => button(YES, 'set', formatDate(d), { field: 'date', value: d })).join('') + enter('date', `max="${localToday()}"`);
      }
      case 'side': return button(YES, 'set', 'I paid', { field: 'side', value: 'out' }) + button(YES, 'set', 'I received', { field: 'side', value: 'in' });
      case 'kind': return button(YES, 'suggested-kind', 'Yes', { kind: question.suggestedKind, cash: question.toCash ? '1' : '' })
        + button(PLAIN, 'set', row.side === 'in' ? 'No, it is income' : 'No, it is spending', { field: 'kind', value: row.side === 'in' ? 'income' : 'expense' });
      case 'otherAccount': return `<select class="${FIELD} !w-52" data-answer="otherAccount" aria-label="${escapeHtml(question.text)}">${accountOptions(state.accounts, state.import.accountId)}</select>`
        + button(YES, 'enter', 'OK', { code }) + button(PLAIN, 'add-account', 'Add an account');
      case 'duplicate': return button(YES, 'skip', 'Skip it') + correct('Keep both');
      case 'otherHalf': return button(YES, 'join', 'Yes, same money') + correct('No, separate');
      case 'failed': return button(YES, 'skip', 'Skip it') + correct('The money did move');
      default: return correct('It is correct') + button(PLAIN, 'edit', 'Correct it');
    }
  }

  function questionBox(row, state) {
    if (!row.questions.length) return '';
    return `<div class="mt-3 space-y-3 p-3 rounded-lg bg-amber-500/10 border border-amber-500/30">${row.questions.map((q) => `
      <div data-question="${escapeHtml(q.code)}">
        <p class="text-sm text-amber-100 mb-2">${escapeHtml(q.text)}</p>
        ${q.duplicate && row.match ? `<p class="text-xs text-slate-400 mb-2">Already saved: ${formatDate(row.match.date)}${row.match.name ? ' · ' + escapeHtml(row.match.name) : ''} · ${formatMoney(row.amount)}</p>` : ''}
        <div class="flex flex-wrap gap-2">${answers(q, row, state)}</div>
      </div>`).join('')}</div>`;
  }

  function editForm(row, state) {
    const label = (text, control) => `<label class="block text-xs text-slate-400"><span class="block mb-1">${text}</span>${control}</label>`;
    const kinds = Object.keys(KIND_LABELS).filter((k) => k !== 'adjustment');
    const isMove = MOVES.includes(row.kind);
    const isRefund = row.kind === 'refund' || row.kind === 'reversal';
    return `<form data-form="row" class="mt-3 pt-3 border-t border-slate-700">
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
        ${label('Person or shop', `<input name="counterparty" maxlength="200" value="${escapeHtml(row.counterparty)}" placeholder="Who was it?" class="${FIELD}">`)}
        ${label('Amount (₹)', `<input name="amount" type="number" min="0.01" step="0.01" value="${row.amount ?? ''}" class="${FIELD}">`)}
        ${label('Date it happened', `<input name="date" type="date" value="${row.date || ''}" class="${FIELD}">`)}
        ${label('What is it?', `<select name="kind" class="${FIELD}">${kinds.map((k) => option(k, KIND_LABELS[k], k === row.kind)).join('')}</select>`)}
        ${isMove ? label(row.side === 'in' ? 'From which account' : 'To which account', `<select name="otherAccountId" class="${FIELD}">${accountOptions(state.accounts, state.import.accountId, row.otherAccountId)}</select>`) : ''}
        ${isRefund ? label('Original payment', `<select name="linkedTransactionId" class="${FIELD}">${option('', 'Not linked', true)}</select>`) : ''}
        ${!isMove && row.kind !== 'income' && row.kind !== 'interest' ? label('Category', `<select name="category" class="${FIELD}">${option('', 'Needs Review', !row.category)}${CATEGORIES.map((c) => option(c, c, c === row.category)).join('')}</select>`) : ''}
        ${label('Paid by', `<select name="paymentMethod" class="${FIELD}">${option('', 'Not known', !row.paymentMethod)}${Object.entries(METHODS).map(([k, v]) => option(k, v, k === row.paymentMethod)).join('')}</select>`)}
        ${label('Note', `<input name="notes" maxlength="1000" value="${escapeHtml(row.notes)}" class="${FIELD}">`)}
      </div>
      <p class="text-xs text-slate-500 mt-3 break-words">Read from the file: ${escapeHtml(row.narration || 'no description')}${row.reference ? ' · Ref ' + escapeHtml(row.reference) : ''}</p>
      <div class="flex gap-2 mt-3"><button type="submit" class="${YES}">Save changes</button>${button(PLAIN, 'close-edit', 'Cancel')}</div>
    </form>`;
  }

  const CONFIDENCE = {
    proven: ['text-emerald-300 bg-emerald-500/10', 'Matches balance', 'The running balance on the statement proves this amount'],
    low: ['text-amber-200 bg-amber-500/10', 'Check amount', 'The running balance does not fit this amount'],
    read: ['text-slate-300 bg-slate-700/60', 'Read from file', 'Read directly from the file']
  };

  function rowCard(row, state) {
    const open = row.status === 'needs_review' || row.status === 'ready';
    const color = MOVES.includes(row.kind) ? 'text-slate-200' : row.side === 'in' ? 'text-green-400' : row.side === 'out' ? 'text-red-400' : 'text-slate-200';
    const sign = MOVES.includes(row.kind) ? '' : row.side === 'in' ? '+' : row.side === 'out' ? '−' : '';
    const [look, short, why] = CONFIDENCE[row.confidence];
    const name = row.counterparty || row.upiId || 'Unknown person or shop';
    const details = [row.date ? formatDate(row.date) : 'Date missing', row.time, KIND_LABELS[row.kind], row.category].filter(Boolean).join(' · ');
    return `<article data-row="${row._id}" class="p-4 bg-slate-800/50 border ${row.questions.length ? 'border-amber-500/40' : 'border-slate-700'} rounded-xl ${row.status === 'skipped' ? 'opacity-60' : ''}">
      <div class="flex items-start gap-3">
        ${open ? `<input type="checkbox" data-select class="mt-1 h-4 w-4" aria-label="Select ${escapeHtml(name)}" ${state.selected.has(row._id) ? 'checked' : ''}>` : ''}
        <div class="flex-1 min-w-0">
          <div class="flex justify-between gap-3">
            <span class="font-medium text-slate-100 break-words min-w-0">${escapeHtml(name)}</span>
            <span class="${color} font-semibold whitespace-nowrap">${row.amount == null ? 'Amount?' : sign + formatMoney(row.amount)}</span>
          </div>
          <p class="text-sm text-slate-400">${escapeHtml(details)}</p>
          <p class="text-xs text-slate-500 truncate mt-1">${escapeHtml(row.narration)}</p>
          <div class="flex flex-wrap items-center gap-2 mt-2">
            <span class="text-xs px-2 py-0.5 rounded-full ${look}" title="${why}">${short}</span>
            ${open ? button('text-xs text-blue-400 hover:underline px-1', 'edit', 'Edit') + button('text-xs text-slate-400 hover:underline px-1', 'skip', 'Skip') : ''}
            ${row.status === 'ready' ? button('text-xs text-blue-400 hover:underline px-1', 'save-one', 'Save this one') : ''}
            ${row.status === 'skipped' ? button('text-xs text-blue-400 hover:underline px-1', 'unskip', 'Bring back') : ''}
          </div>
        </div>
      </div>
      ${open ? questionBox(row, state) : ''}
      ${open && state.editing === row._id ? editForm(row, state) : ''}
    </article>`;
  }

  global.ImportReview = { rowCard, button, option, FIELD, YES, PLAIN, CATEGORIES };
})(window);
