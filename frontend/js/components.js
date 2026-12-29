/**
 * Reusable UI components – sidebar nav, icons, loading skeletons
 */
(function (global) {
  const ICONS = {
    dashboard: '<svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2V6zM14 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V6zM4 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2zM14 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2v-2z" /></svg>',
    add: '<svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 4v16m8-8H4" /></svg>',
    clock: '<svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>',
    people: '<svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M17 20h5v-2a4 4 0 00-5-3.87M9 11a4 4 0 100-8 4 4 0 000 8zm8-7a4 4 0 010 7M3 20v-2a5 5 0 015-5h2a5 5 0 015 5v2H3z" /></svg>',
    tag: '<svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M7 7h.01M7 3h5l9 9-9 9-9-9V7a4 4 0 014-4z" /></svg>',
    upload: '<svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 16v2a2 2 0 002 2h12a2 2 0 002-2v-2M12 16V4m0 0L8 8m4-4l4 4" /></svg>',
    list: '<svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" /></svg>',
    chart: '<svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" /></svg>',
    profile: '<svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" /></svg>',
    logout: '<svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" /></svg>',
    cash: '<svg xmlns="http://www.w3.org/2000/svg" class="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M17 9V7a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2m2 4h10a2 2 0 002-2v-6a2 2 0 00-2-2H9a2 2 0 00-2 2v6a2 2 0 002 2zm7-5a2 2 0 11-4 0 2 2 0 014 0z" /></svg>',
    bank: '<svg xmlns="http://www.w3.org/2000/svg" class="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 14v3m4-3v3m4-3v3M3 21h18M3 10h18M3 7l9-4 9 4M4 10h16v11H4V10z" /></svg>',
    income: '<svg xmlns="http://www.w3.org/2000/svg" class="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>',
    expense: '<svg xmlns="http://www.w3.org/2000/svg" class="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 17h8m0 0V9m0 8l-8-8-4 4-6-6" /></svg>',
    edit: '<svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" /></svg>',
    trash: '<svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>',
    chevronDown: '<svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5 transition-transform duration-200" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7" /></svg>',
    more: '<svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-width="2.5" d="M5 12h.01M12 12h.01M19 12h.01" /></svg>',
    chevronUp: '<svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5 transition-transform duration-200" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 15l7-7 7 7" /></svg>',
  };

  // One list for every page. Add a page here and it appears everywhere. bar = in the bottom bar on phones.
  const PAGES = [
    { href: 'index.html', label: 'Dashboard', short: 'Home', icon: 'dashboard', bar: true },
    { href: 'transactions.html', label: 'Transactions', icon: 'list', also: 'edit-transaction.html', bar: true },
    { href: 'import.html', label: 'Import', icon: 'upload', bar: true },
    { href: 'history.html', label: 'History & Questions', short: 'History', icon: 'clock', bar: true },
    { href: 'breakdown.html', label: 'Spending by category', icon: 'chart' },
    { href: 'people.html', label: 'People & Rules', icon: 'people', group: 'Set up' },
    { href: 'categories.html', label: 'Categories', icon: 'tag' },
    { href: 'profile.html', label: 'Profile & balances', icon: 'profile' }
  ];
  const ADD = 'index.html?add=1';

  function renderNavigation() {
    const nav = document.querySelector('body > aside nav');
    if (!nav) return;
    const current = window.location.pathname.split('/').pop() || 'index.html';
    const isHere = (page) => current === page.href || current === page.also;
    const here = (page) => (isHere(page) ? 'aria-current="page"' : '');
    const link = (page) => `<a href="${page.href}" ${here(page)} class="flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm ${isHere(page) ? 'text-white bg-slate-800 font-medium' : 'text-slate-300 hover:bg-slate-800/60 hover:text-white'}">${ICONS[page.icon]}${page.label}</a>`;
    nav.innerHTML = `<a href="${ADD}" class="flex items-center justify-center gap-2 mx-1 mt-1 mb-3 px-3 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-sm font-medium">${ICONS.add}Add transaction</a>`
      + PAGES.map((page) => (page.group ? `<p class="px-3 pt-4 pb-1 text-xs text-slate-500">${page.group}</p>` : '') + link(page)).join('');

    const tab = 'flex flex-1 flex-col items-center gap-0.5 py-2 text-xs';
    const look = (active) => (active ? 'text-blue-400' : 'text-slate-400');
    const rest = PAGES.filter((page) => !page.bar);
    const bar = document.createElement('div');
    bar.className = 'phone-menu';
    bar.innerHTML = `<div id="more-menu" class="hidden fixed inset-0 z-40"><div data-more class="absolute inset-0 bg-black/60"></div>
        <div class="absolute inset-x-0 bottom-0 pt-3 px-3 pb-24 bg-slate-900 border-t border-slate-700 rounded-t-2xl space-y-1">
          <a href="${ADD}" class="flex items-center gap-3 px-3 py-3 rounded-lg text-sm text-slate-200">${ICONS.add}Add transaction</a>${rest.map(link).join('')}
          <button type="button" data-logout class="w-full flex items-center gap-3 px-3 py-3 rounded-lg text-sm text-slate-300">${ICONS.logout}Log out</button></div></div>
      <nav aria-label="Main" class="fixed inset-x-0 bottom-0 z-40 flex bg-slate-900 border-t border-slate-700" style="padding-bottom:env(safe-area-inset-bottom)">
        ${PAGES.filter((page) => page.bar).map((page) => `<a href="${page.href}" ${here(page)} class="${tab} ${look(isHere(page))}">${ICONS[page.icon]}${page.short || page.label}</a>`).join('')}
        <button type="button" data-more aria-expanded="false" aria-controls="more-menu" class="${tab} ${look(rest.some(isHere))}">${ICONS.more}More</button></nav>`;
    document.body.append(bar);
    const menu = bar.querySelector('#more-menu');
    const toggle = (open) => { menu.classList.toggle('hidden', !open); bar.querySelector('button[data-more]').setAttribute('aria-expanded', open); };
    bar.addEventListener('click', (e) => {
      if (e.target.closest('[data-more]')) toggle(menu.classList.contains('hidden'));
      if (e.target.closest('[data-logout]')) document.getElementById('btn-logout').click();
    });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') toggle(false); });
  }
  if (typeof document !== 'undefined') renderNavigation();

  function cardSkeleton() {
    return `<div class="bg-slate-800/50 border border-slate-700 rounded-xl p-4 animate-pulse">
      <div class="h-4 bg-slate-700 rounded w-20 mb-3"></div>
      <div class="h-7 bg-slate-600 rounded w-24"></div>
    </div>`;
  }

  function listSkeleton(count) {
    return Array(count || 3).fill(`<div class="flex items-center gap-4 p-4 bg-slate-800/50 border border-slate-700 rounded-xl animate-pulse">
      <div class="h-4 bg-slate-700 rounded flex-1"></div>
      <div class="h-4 bg-slate-600 rounded w-16"></div>
    </div>`).join('');
  }

  global.ICONS = ICONS;
  global.cardSkeleton = cardSkeleton;
  global.listSkeleton = listSkeleton;
})(typeof window !== 'undefined' ? window : this);
