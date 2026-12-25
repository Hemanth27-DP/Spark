/**
 * Category breakdown – Category → Payment type (Cash/Bank) → Subcategory totals
 */
(function () {
  const container = document.getElementById('breakdown-container');
  const errorEl = document.getElementById('breakdown-error');
  const monthSelect = document.getElementById('month-select');
  const yearSelect = document.getElementById('year-select');
  const categories = ['Groceries', 'Petrol', 'Merchant', 'People', 'Other', 'Needs Review'];

  if (!requireAuth()) return;

  document.getElementById('btn-logout').addEventListener('click', function () {
    setToken(null);
    window.location.href = 'login.html';
  });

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

  function getQuery() {
    const params = new URLSearchParams(window.location.search);
    const month = monthSelect && monthSelect.value ? monthSelect.value : params.get('month') || '';
    const year = yearSelect && yearSelect.value ? yearSelect.value : params.get('year') || new Date().getFullYear();
    const q = [];
    if (month) q.push('month=' + month);
    if (year) q.push('year=' + year);
    return q.length ? '?' + q.join('&') : '';
  }

  async function fetchBreakdown(category) {
    const res = await apiGet('/api/breakdown/' + encodeURIComponent(category) + getQuery());
    return res.data;
  }

  const chevronIcon = '<svg class="chevron h-5 w-5 text-slate-400 transition-transform duration-200" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7" /></svg>';

  function renderCategoryBlock(cat, data) {
    const total = data.total || 0;
    const byPayment = data.byPaymentType || { cash: { total: 0, subcategories: [] }, bank: { total: 0, subcategories: [] } };
    const detailsId = 'details-' + cat.replace(/\s/g, '-');
    const div = document.createElement('div');
    div.className = 'mb-6 breakdown-category-block';
    let inner = `
      <div class="breakdown-header flex items-center justify-between gap-3 p-4 bg-slate-800/50 border border-slate-700 rounded-xl cursor-pointer hover:border-blue-500/50 hover:bg-slate-800/70 transition-all duration-200 group" data-category="${cat}" role="button" tabindex="0">
        <span class="font-medium text-slate-200 group-hover:text-white transition-colors">${cat}</span>
        <div class="flex items-center gap-3">
          <span class="font-bold text-blue-400">${formatMoney(total)}</span>
          <span class="chevron-wrapper">${chevronIcon}</span>
        </div>
      </div>
      <div id="${detailsId}" class="breakdown-details mt-2 pl-4 border-l-2 border-slate-700 space-y-4 collapsed">
    `;
    ['cash', 'bank'].forEach(pt => {
      const ptData = byPayment[pt] || { total: 0, subcategories: [] };
      if (ptData.total === 0 && ptData.subcategories.length === 0) return;
      const label = pt === 'cash' ? 'Cash' : 'Bank';
      inner += `
        <div class="pt-2">
          <div class="font-medium text-slate-300 mb-2">${label}: ${formatMoney(ptData.total)}</div>
          <ul class="space-y-1">
            ${(ptData.subcategories || []).map(s => `
              <li class="flex justify-between text-sm py-1.5 px-3 bg-slate-800/30 rounded-lg">
                <span class="text-slate-400">${escapeHtml(s.name)}</span>
                <span class="text-blue-400 font-medium">${formatMoney(s.amount)}</span>
              </li>
            `).join('')}
          </ul>
        </div>
      `;
    });
    inner += '</div>';
    div.innerHTML = inner;
    const detailsEl = div.querySelector('.breakdown-details');
    const header = div.querySelector('.breakdown-header');
    header.addEventListener('click', function () {
      const isCollapsed = detailsEl.classList.toggle('collapsed');
      header.classList.toggle('collapsed', isCollapsed);
    });
    const hasContent = detailsEl.querySelector('ul');
    if (hasContent) {
      detailsEl.classList.remove('collapsed');
      header.classList.remove('collapsed');
    } else {
      header.classList.add('collapsed');
    }
    return div;
  }

  async function loadBreakdown() {
    hideError();
    const params = new URLSearchParams(window.location.search);
    const singleCategory = params.get('category');

    if (singleCategory && categories.includes(singleCategory)) {
      container.innerHTML = '<p class="text-slate-500">Loading…</p>';
      try {
        const data = await fetchBreakdown(singleCategory);
        container.innerHTML = '';
        container.appendChild(renderCategoryBlock(singleCategory, data));
      } catch (err) {
        showError(err.message || 'Failed to load breakdown');
        if (typeof showToast === 'function') showToast('error', err.message);
        container.innerHTML = '<p class="text-slate-500">Could not load data.</p>';
      }
      return;
    }

    container.innerHTML = '<p class="text-slate-500">Loading…</p>';
    try {
      const allData = await Promise.all(categories.map(cat => fetchBreakdown(cat).then(d => ({ cat, data: d }))));
      container.innerHTML = '';
      allData.forEach(({ cat, data }) => {
        if (data.total > 0) container.appendChild(renderCategoryBlock(cat, data));
      });
      if (container.children.length === 0) {
        container.innerHTML = '<p class="text-slate-500">No expenses yet. Add transactions from the dashboard.</p>';
      }
    } catch (err) {
      showError(err.message || 'Failed to load breakdown');
      if (typeof showToast === 'function') showToast('error', err.message);
      container.innerHTML = '<p class="text-slate-500">Could not load data.</p>';
    }
  }

  function fillYearSelect() {
    const current = new Date().getFullYear();
    const params = new URLSearchParams(window.location.search);
    const urlYear = params.get('year');
    for (let y = current; y >= current - 10; y--) {
      const opt = document.createElement('option');
      opt.value = y;
      opt.textContent = y;
      if (urlYear ? String(y) === urlYear : y === current) opt.selected = true;
      yearSelect.appendChild(opt);
    }
    if (params.get('month') && monthSelect) monthSelect.value = params.get('month');
  }

  if (monthSelect) monthSelect.addEventListener('change', loadBreakdown);
  if (yearSelect) yearSelect.addEventListener('change', loadBreakdown);
  fillYearSelect();
  loadBreakdown();
})();
