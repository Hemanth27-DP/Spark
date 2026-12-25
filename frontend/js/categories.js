/**
 * The category lists, shared by every page that lets you choose one.
 */
(function (global) {
  let tree = null;

  async function loadCategories(again) {
    if (!tree || again) tree = (await apiGet('/api/categories')).data;
    return tree;
  }

  // Which list a kind of transaction uses. Transfers and investments have none.
  function categoryType(kind, side) {
    if (kind === 'income' || kind === 'interest') return 'income';
    if (kind === 'expense' || kind === 'refund' || kind === 'loan_payment') return 'expense';
    if (kind === 'reversal') return side === 'in' ? 'expense' : 'income';
    return null;
  }

  const option = (value, label, selected) => `<option value="${escapeHtml(value)}" ${selected ? 'selected' : ''}>${escapeHtml(label)}</option>`;

  function categoryOptions(type, selected, emptyLabel) {
    const names = (tree[type] || []).map((c) => c.name);
    if (selected && !names.includes(selected)) names.unshift(selected); // a name from an older version
    return option('', emptyLabel || 'Needs Review', !selected) + names.map((n) => option(n, n, n === selected)).join('');
  }

  const subcategoriesOf = (type, category) => (tree[type] || []).find((c) => c.name === category)?.subcategories.map((s) => s.name) || [];

  // Suggests the known subcategories and still accepts a new name
  function fillSubcategories(datalist, type, category) {
    datalist.innerHTML = subcategoriesOf(type, category).map((s) => `<option value="${escapeHtml(s)}">`).join('');
  }

  global.Categories = { load: loadCategories, typeOf: categoryType, options: categoryOptions, subcategoriesOf, fillSubcategories };
})(window);
