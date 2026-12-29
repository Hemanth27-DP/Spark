/**
 * Small charts drawn as SVG, without a library. Every bar opens its transactions,
 * shows its values on hover and keyboard focus, and has the same numbers in a table.
 */
(function (global) {
  const SVG = 'http://www.w3.org/2000/svg';
  // Blue and orange stay apart for people who cannot tell red from green
  const COLORS = { income: '#338ced', spending: '#e76624' };
  const GRID = '#2a3237';
  const INK = '#9aa6ad';

  function el(name, attributes, children) {
    const node = document.createElementNS(SVG, name);
    for (const [key, value] of Object.entries(attributes || {})) node.setAttribute(key, value);
    for (const child of [].concat(children || [])) node.append(child);
    return node;
  }

  function html(tag, className, content) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (content !== undefined) node.append(...[].concat(content));
    return node;
  }

  const shortMoney = (n) => {
    const size = Math.abs(n);
    const [value, unit] = size >= 1e7 ? [n / 1e7, 'Cr'] : size >= 1e5 ? [n / 1e5, 'L'] : size >= 1e4 ? [n / 1e3, 'K'] : [n, ''];
    return (value < 0 ? '−₹' : '₹') + Math.abs(value).toLocaleString('en-IN', { maximumFractionDigits: 1 }) + unit;
  };

  /** Round tick values that cover the data: 0, 500, 1,000, 1,500. */
  function ticks(low, high) {
    const rough = (high - low || 1) / 4;
    const power = 10 ** Math.floor(Math.log10(rough));
    const step = [1, 2, 2.5, 5, 10].map((n) => n * power).find((s) => s >= rough);
    const list = [];
    for (let v = Math.floor(low / step) * step; v < high + step * 0.999; v += step) list.push(Math.round(v * 100) / 100);
    return list;
  }

  const tip = html('div', 'fixed z-50 hidden pointer-events-none bg-slate-900 border border-slate-600 rounded-lg px-3 py-2 text-xs shadow-xl');
  document.body.append(tip);
  function showTip(title, lines, box) {
    tip.replaceChildren(html('p', 'text-slate-400 mb-1', title), ...lines.map(({ label, value, color }) => {
      const key = html('span', 'inline-block w-3 h-0.5 mr-2 align-middle');
      key.style.background = color || 'transparent';
      return html('p', 'whitespace-nowrap', [key, html('strong', 'text-white', formatMoney(value)), html('span', 'text-slate-400 ml-2', label)]);
    }));
    tip.classList.remove('hidden');
    const { width, height } = tip.getBoundingClientRect();
    tip.style.left = Math.max(8, Math.min(innerWidth - width - 8, box.left + box.width / 2 - width / 2)) + 'px';
    tip.style.top = (box.top - height - 8 > 0 ? box.top - height - 8 : box.bottom + 8) + 'px';
  }
  const hideTip = () => tip.classList.add('hidden');
  addEventListener('scroll', hideTip, true);

  /** A bar with rounded corners at its end and square ones on the zero line. */
  function barPath(x, width, zero, end) {
    const r = Math.min(4, width / 2, Math.abs(end - zero));
    const d = end < zero ? r : -r;
    return `M${x},${zero}V${end + d}Q${x},${end} ${x + r},${end}H${x + width - r}Q${x + width},${end} ${x + width},${end + d}V${zero}Z`;
  }

  /**
   * Columns side by side. series: [{ key, label, color, negative? }], rows: [{ label, short, href, <key>: value }]
   */
  function columns(holder, { rows, series, describe }) {
    const draw = () => {
      const width = holder.clientWidth;
      if (!width) return;
      const values = rows.flatMap((r) => series.map((s) => r[s.key]));
      const scale = ticks(Math.min(0, ...values), Math.max(0, ...values));
      const [low, high] = [scale[0], scale.at(-1)];
      const [top, bottom, left] = [10, 190, 52];
      const y = (v) => bottom - ((v - low) / (high - low || 1)) * (bottom - top);
      const band = (width - left) / rows.length;
      const bar = Math.max(2, Math.min(24, (band * 0.7 - 2 * (series.length - 1)) / series.length));
      const svg = el('svg', { width, height: 215, role: 'group', 'aria-label': describe });
      for (const v of scale) {
        svg.append(el('line', { x1: left, x2: width, y1: y(v), y2: y(v), stroke: GRID, 'stroke-width': 1, 'stroke-opacity': v === 0 ? 1 : 0.5 }));
        svg.append(el('text', { x: left - 8, y: y(v) + 4, 'text-anchor': 'end', fill: INK, 'font-size': 11 }, shortMoney(v)));
      }
      const every = Math.ceil(rows.length / Math.max(1, Math.floor((width - left) / 46)));
      rows.forEach((row, i) => {
        const start = left + band * i;
        const wide = bar * series.length + 2 * (series.length - 1);
        const link = el('a', { href: row.href, 'aria-label': `${row.label}: ${series.map((s) => `${s.label} ${formatMoney(row[s.key])}`).join(', ')}` });
        const cover = el('rect', { x: start, y: top, width: band, height: bottom - top, fill: '#fff', 'fill-opacity': 0 });
        link.append(cover);
        series.forEach((s, n) => {
          if (row[s.key]) link.append(el('path', { d: barPath(start + (band - wide) / 2 + n * (bar + 2), bar, y(0), y(row[s.key])), fill: row[s.key] < 0 && s.negative ? s.negative : s.color }));
        });
        const on = () => { cover.setAttribute('fill-opacity', 0.06); showTip(row.label, series.map((s) => ({ label: s.label, value: row[s.key], color: row[s.key] < 0 && s.negative ? s.negative : s.color })), cover.getBoundingClientRect()); };
        const off = () => { cover.setAttribute('fill-opacity', 0); hideTip(); };
        link.addEventListener('pointerenter', on);
        link.addEventListener('focus', on);
        link.addEventListener('pointerleave', off);
        link.addEventListener('blur', off);
        svg.append(link);
        if (i % every === 0) svg.append(el('text', { x: start + band / 2, y: 208, 'text-anchor': 'middle', fill: INK, 'font-size': 11 }, row.short));
      });
      holder.replaceChildren(svg);
    };
    new ResizeObserver(draw).observe(holder);
  }

  function legend(series) {
    return html('div', 'flex flex-wrap gap-4 mb-2 text-xs text-slate-300', series.map((s) => {
      const box = html('span', 'inline-block w-3 h-3 rounded-sm mr-1.5 align-[-1px]');
      box.style.background = s.color;
      return html('span', '', [box, s.label]);
    }));
  }

  function table(headings, rows) {
    const row = (cells, tag) => html('tr', 'border-t border-slate-700', cells.map((c, i) => html(tag, `py-1.5 pr-3 ${i ? 'text-right tabular-nums whitespace-nowrap' : 'text-left'} font-normal`, typeof c === 'number' ? formatMoney(c) : c)));
    const box = html('details', 'mt-3 text-xs text-slate-400', [html('summary', 'cursor-pointer', 'Show as a table'),
      html('div', 'overflow-x-auto', html('table', 'w-full mt-2', [html('thead', '', row(headings, 'th')), html('tbody', '', rows.map((r) => row(r, 'td')))]))]);
    return box;
  }

  function card(title, note, content) {
    return html('section', 'p-4 bg-slate-900 border border-slate-700 rounded-xl min-w-0', [html('h3', 'font-medium text-slate-100', title), html('p', 'text-xs text-slate-400 mb-3', note), ...content]);
  }

  function columnCard(title, note, options) {
    const holder = html('div', 'w-full');
    holder.style.minHeight = '215px';
    const content = [holder, table([options.heading, ...options.series.map((s) => s.label)], options.rows.map((r) => [r.label, ...options.series.map((s) => r[s.key])]))];
    if (options.series.length > 1) content.unshift(legend(options.series));
    columns(holder, { ...options, describe: title });
    return card(title, note, content);
  }

  /** Names with a bar and one amount each. The rest opens on request, so nothing is hidden. */
  function barCard(title, note, rows, color) {
    const most = Math.max(...rows.map((r) => Math.abs(r.amount)), 1);
    const item = (r) => {
      const bar = html('span', 'block h-2 rounded-r mt-1');
      bar.style.cssText = `width:${Math.max(0.5, (Math.abs(r.amount) / most) * 100)}%;background:${color};${r.amount < 0 ? 'opacity:.45' : ''}`;
      const link = html(r.href ? 'a' : 'div', 'block py-1.5 rounded hover:bg-slate-800/60', [html('span', 'flex justify-between gap-3 text-sm', [html('span', 'text-slate-200 break-words min-w-0', r.label), html('span', 'text-slate-300 whitespace-nowrap tabular-nums', formatMoney(r.amount))]), bar]);
      if (r.href) link.href = r.href;
      if (r.detail) link.title = r.detail;
      return html('li', '', link);
    };
    const content = [html('ul', '', rows.slice(0, 8).map(item))];
    if (rows.length > 8) content.push(html('details', 'text-sm', [html('summary', 'cursor-pointer text-xs text-slate-400 py-2', `Show ${rows.length - 8} more`), html('ul', '', rows.slice(8).map(item))]));
    return card(title, note, content);
  }

  const INCOME_AND_SPENDING = [{ key: 'income', label: 'Income', color: COLORS.income }, { key: 'spending', label: 'Spending', color: COLORS.spending }];

  /** Months from /api/history as chart rows. linkTo(from, to) gives the address each month opens. */
  const monthRows = (months, linkTo) => months.map((m) => {
    const [y, n] = m.from.split('-').map(Number);
    const short = new Date(m.from + 'T00:00:00Z').toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC', ...(n === 1 && { year: '2-digit' }) });
    return { ...m, short, href: linkTo(m.from, new Date(Date.UTC(y, n, 0)).toISOString().slice(0, 10)) };
  });

  global.Charts = { COLORS, html, card, columnCard, barCard, monthRows, INCOME_AND_SPENDING };
})(window);
