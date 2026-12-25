/**
 * Category endpoints.
 */
const mongoose = require('mongoose');
const categoryService = require('../services/categoryService');
const { readText } = require('../validators/transactionValidator');
const { AppError, asyncHandler } = require('../utils/errors');

function parseType(value) {
  if (value !== 'expense' && value !== 'income') throw new AppError(400, 'type must be "expense" or "income"');
  return value;
}

const getCategories = asyncHandler(async (req, res) => {
  const [tree, old] = await Promise.all([categoryService.getTree(req.userId), categoryService.getOldInUse(req.userId)]);
  res.json({ success: true, data: { ...tree, old } });
});

const addCategory = asyncHandler(async (req, res) => {
  const { type, parent, name } = req.body || {};
  const fields = { type: parseType(type), parent: readText(parent, 'Category', 60), name: readText(name, 'Name', 60) };
  if (!fields.name) throw new AppError(400, 'Give it a name');
  const category = await categoryService.add(req.userId, fields);
  res.status(201).json({ success: true, data: { category: { _id: category._id, ...fields } } });
});

const removeCategory = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new AppError(404, 'Category not found');
  await categoryService.remove(req.userId, req.params.id);
  res.json({ success: true, message: 'Category removed' });
});

const moveCategory = asyncHandler(async (req, res) => {
  const { type, from, to } = req.body || {};
  const read = (value) => ({ category: readText(value?.category, 'Category', 100), subcategory: readText(value?.subcategory, 'Subcategory', 100) });
  const move = { type: parseType(type), from: read(from), to: read(to) };
  if (!move.from.category || !move.to.category) throw new AppError(400, 'Choose both categories');
  const moved = await categoryService.moveTransactions(req.userId, move);
  res.json({ success: true, data: { moved } });
});

module.exports = { getCategories, addCategory, removeCategory, moveCategory };
