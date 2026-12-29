/**
 * Reusable UI: toasts, modal, loading, inline errors
 */
(function (global) {
  const TOAST_DURATION = 4000;

  function ensureToastContainer() {
    let el = document.getElementById('toast-container');
    if (!el) {
      el = document.createElement('div');
      el.id = 'toast-container';
      el.className = 'fixed top-4 right-4 z-[100] flex flex-col gap-2 max-w-sm w-full pointer-events-none';
      document.body.appendChild(el);
    }
    return el;
  }

  // Make user-entered text safe to place inside an HTML template or attribute
  function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  // Today's date where the user is. toISOString() would give yesterday before 5:30 AM in India.
  function localToday() {
    const now = new Date();
    const pad = function (n) { return String(n).padStart(2, '0'); };
    return now.getFullYear() + '-' + pad(now.getMonth() + 1) + '-' + pad(now.getDate());
  }

  function formatMoney(n) {
    return (Number(n) < 0 ? '−₹' : '₹') + Math.abs(Number(n)).toLocaleString('en-IN', { minimumFractionDigits: Number.isInteger(Number(n)) ? 0 : 2, maximumFractionDigits: 2 });
  }

  // '2025-11-15' -> '15 Nov 2025'. The date has no time zone, so none is applied.
  function formatDate(date) {
    return new Date(date + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  }

  // What each kind of transaction is called on screen
  const KIND_LABELS = {
    expense: 'Expense', income: 'Income', transfer: 'Transfer between my accounts', refund: 'Refund', reversal: 'Reversed payment', interest: 'Interest received',
    investment: 'Investment', loan_payment: 'Loan payment', credit_card_payment: 'Credit card bill', adjustment: 'Balance adjustment'
  };

  function showToast(type, message) {
    const container = ensureToastContainer();
    const toast = document.createElement('div');
    toast.className = 'pointer-events-auto px-4 py-3 rounded-xl shadow-lg border text-sm font-medium animate-toast-in ';
    if (type === 'success') toast.className += 'bg-emerald-900/95 border-emerald-600 text-emerald-100';
    else if (type === 'error') toast.className += 'bg-red-900/95 border-red-600 text-red-100';
    else toast.className += 'bg-slate-800 border-slate-600 text-slate-200';
    toast.textContent = message;
    container.appendChild(toast);
    setTimeout(function () {
      toast.classList.add('opacity-0', 'translate-x-4', 'transition-all', 'duration-300');
      setTimeout(function () { toast.remove(); }, 300);
    }, TOAST_DURATION);
  }

  function openModal(modalId) {
    const modal = document.getElementById(modalId);
    if (modal) {
      modal.classList.remove('hidden');
      document.body.style.overflow = 'hidden';
      modal.setAttribute('aria-hidden', 'false');
      modal.classList.add('modal-visible');
      requestAnimationFrame(function () {
        modal.querySelector('.modal-overlay')?.classList.add('opacity-100');
        modal.querySelector('.modal-panel')?.classList.add('opacity-100', 'scale-100');
      });
    }
  }

  function closeModal(modalId) {
    const modal = document.getElementById(modalId);
    if (modal) {
      modal.querySelector('.modal-overlay')?.classList.remove('opacity-100');
      modal.querySelector('.modal-panel')?.classList.remove('opacity-100', 'scale-100');
      setTimeout(function () {
        modal.classList.add('hidden');
        modal.classList.remove('modal-visible');
        document.body.style.overflow = '';
        modal.setAttribute('aria-hidden', 'true');
      }, 200);
    }
  }

  function setLoading(buttonOrEl, loading) {
    const el = typeof buttonOrEl === 'string' ? document.getElementById(buttonOrEl) : buttonOrEl;
    if (!el) return;
    if (loading) {
      el.disabled = true;
      el.dataset.originalText = el.textContent;
      el.innerHTML = '<span class="inline-flex items-center gap-2"><svg class="animate-spin h-4 w-4" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24"><circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle><path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"></path></svg> Loading...</span>';
    } else {
      el.disabled = false;
      el.textContent = el.dataset.originalText || el.textContent;
    }
  }

  function showInlineError(fieldId, message) {
    const field = document.getElementById(fieldId);
    if (!field) return;
    let errEl = field.parentElement.querySelector('.inline-error');
    if (errEl) errEl.remove();
    if (message) {
      errEl = document.createElement('p');
      errEl.className = 'inline-error mt-1 text-xs text-red-400';
      errEl.textContent = message;
      field.parentElement.appendChild(errEl);
      field.classList.add('border-red-500');
    } else {
      field.classList.remove('border-red-500');
    }
  }

  function clearInlineErrors(formEl) {
    const form = typeof formEl === 'string' ? document.getElementById(formEl) : formEl;
    if (!form) return;
    form.querySelectorAll('.inline-error').forEach(el => el.remove());
    form.querySelectorAll('.border-red-500').forEach(el => el.classList.remove('border-red-500'));
  }

  /**
   * Fills a year list and starts with every year, because imported payments keep their own, often older, date.
   * Follows ?month=11&year=2025 in the address. A month needs a year, so choosing only a month means this year.
   */
  function bindPeriod(monthSelect, yearSelect, onChange) {
    const params = new URLSearchParams(window.location.search);
    const current = new Date().getFullYear();
    const wanted = Number(params.get('year')) || current;
    yearSelect.add(new Option('All years', ''));
    for (let y = Math.max(current, wanted); y >= Math.min(current - 10, wanted); y--) yearSelect.add(new Option(y, y));
    yearSelect.value = params.get('year') || '';
    if (yearSelect.value) monthSelect.value = params.get('month') || '';
    monthSelect.addEventListener('change', () => { if (monthSelect.value && !yearSelect.value) yearSelect.value = current; onChange(); });
    yearSelect.addEventListener('change', () => { if (!yearSelect.value) monthSelect.value = ''; onChange(); });
  }

  global.bindPeriod = bindPeriod;
  global.escapeHtml = escapeHtml;
  global.localToday = localToday;
  global.formatMoney = formatMoney;
  global.formatDate = formatDate;
  global.KIND_LABELS = KIND_LABELS;
  global.showToast = showToast;
  global.openModal = openModal;
  global.closeModal = closeModal;
  global.setLoading = setLoading;
  global.showInlineError = showInlineError;
  global.clearInlineErrors = clearInlineErrors;
})(typeof window !== 'undefined' ? window : this);
