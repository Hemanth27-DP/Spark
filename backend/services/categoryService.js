/**
 * The categories a user can choose from: the built-in ones plus their own.
 */
const Category = require('../models/Category');
const { readTransactions } = require('./ledger');
const { EXPENSE, INCOME, OLD, NEEDS_REVIEW, categoryTypeOf } = require('../config/categories');
const transactionService = require('./transactionService');
const { AppError } = require('../utils/errors');

const BUILT_IN = { expense: EXPENSE, income: INCOME };
const MAX_CUSTOM = 200;
const same = (a, b) => a.toLowerCase() === b.toLowerCase();

/** { expense: [{ name, custom, subcategories: [{ name, custom }] }], income: [...] } */
async function getTree(userId) {
  const custom = (await Category.find({ userId }).lean()).sort((a, b) => a.name.localeCompare(b.name));
  const build = (type) => {
    const own = custom.filter((c) => c.type === type);
    const list = Object.entries(BUILT_IN[type]).map(([name, subs]) => ({ name, custom: false, subcategories: subs.map((s) => ({ name: s, custom: false })) }));
    for (const c of own.filter((c) => !c.parent)) list.push({ _id: c._id, name: c.name, custom: true, subcategories: [] });
    for (const c of own.filter((c) => c.parent)) list.find((p) => p.name === c.parent)?.subcategories.push({ _id: c._id, name: c.name, custom: true });
    return list;
  };
  return { expense: build('expense'), income: build('income') };
}

/** Old names that saved transactions still use, with how many. */
async function getOldInUse(userId) {
  const using = await readTransactions(userId, { fields: 'kind category', where: (tx) => ['expense', 'refund', 'loan_payment'].includes(tx.kind) });
  return [...OLD].sort().map((name) => ({ name, count: using.filter((tx) => tx.category === name).length })).filter((c) => c.count);
}

/**
 * Checks a category against the user's list. An empty one is allowed and means "Needs Review".
 * keep is the category the record already has, which stays valid. tree saves reading the list again.
 */
async function checkCategory(userId, fields, { keep, tree } = {}) {
  const type = categoryTypeOf(fields);
  if (!type) return { ...fields, category: '', subcategory: '' };
  if (!fields.category) return { ...fields, category: '', subcategory: '' };
  if (fields.category === keep || (type === 'expense' && OLD.includes(fields.category))) return fields;
  if (!(tree || await getTree(userId))[type].some((c) => c.name === fields.category)) throw new AppError(400, 'Choose a category from the list');
  return fields;
}

async function add(userId, { type, parent, name }) {
  const tree = (await getTree(userId))[type];
  const owner = parent ? tree.find((c) => c.name === parent) : null;
  if (parent && !owner) throw new AppError(404, 'Category not found');
  const siblings = owner ? owner.subcategories : tree;
  if (same(name, NEEDS_REVIEW) || siblings.some((c) => same(c.name, name))) throw new AppError(409, 'This name is already in the list');
  if (await Category.countDocuments({ userId }) >= MAX_CUSTOM) throw new AppError(400, `You can add up to ${MAX_CUSTOM} categories`);
  try {
    return await Category.create({ userId, type, parent: parent || '', name });
  } catch (err) {
    if (err.code === 11000) throw new AppError(409, 'This name is already in the list');
    throw err;
  }
}

/** Removes a name from the list. Transactions are never changed by this, so one in use is refused. */
async function remove(userId, id) {
  const category = await Category.findOne({ _id: id, userId });
  if (!category) throw new AppError(404, 'Category not found');
  const kinds = category.type === 'expense' ? ['expense', 'refund', 'loan_payment', 'reversal'] : ['income', 'interest', 'reversal'];
  const using = (await readTransactions(userId, {
    fields: 'kind category subcategory',
    where: (tx) => kinds.includes(tx.kind) && (category.parent ? tx.category === category.parent && tx.subcategory === category.name : tx.category === category.name)
  })).length;
  if (using) throw new AppError(409, `${using} ${using === 1 ? 'transaction uses' : 'transactions use'} this. Move them to another category first.`);
  const inside = category.parent ? [] : (await Category.find({ userId }).lean()).filter((c) => c.type === category.type && c.parent === category.name);
  await Category.deleteMany({ userId, _id: { $in: [category._id, ...inside.map((c) => c._id)] } });
}

/** Moves every transaction from one category to another, keeping the old value in each one's history. */
async function moveTransactions(userId, { type, from, to }) {
  const target = (await getTree(userId))[type].find((c) => c.name === to.category);
  if (!target) throw new AppError(400, 'Choose a category from the list');
  const matching = await readTransactions(userId, {
    where: (tx) => categoryTypeOf(tx) === type && tx.category === from.category && (!from.subcategory || tx.subcategory === from.subcategory)
  });
  for (const { _id } of matching) {
    const tx = await transactionService.get(userId, _id);
    // What was typed as a subcategory is worth keeping when nothing replaces it
    await transactionService.update(tx, { category: to.category, subcategory: to.subcategory || tx.subcategory });
  }
  return matching.length;
}

module.exports = { getTree, getOldInUse, checkCategory, add, remove, moveTransactions };
