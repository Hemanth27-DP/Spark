/**
 * Financial memory endpoints: people, shops, rules and regular payments.
 */
const people = require('../services/peopleService');
const { readText } = require('../validators/transactionValidator');
const { today } = require('../utils/dates');
const { toRupees } = require('../utils/money');
const { AppError, asyncHandler } = require('../utils/errors');

const getMemory = asyncHandler(async (req, res) => {
  const [{ people: known, rules }, regular] = await Promise.all([people.list(req.userId), people.findRegular(req.userId, today())]);
  res.json({
    success: true,
    data: {
      people: known.map(({ _id, name, keys, expenseCategory, expenseSubcategory, incomeCategory, incomeSubcategory, count }) =>
        ({ _id, name, keys, expenseCategory, expenseSubcategory, incomeCategory, incomeSubcategory, count })),
      rules: rules.map(({ _id, contains, side, counterparty, category, subcategory }) => ({ _id, contains, side, counterparty, category, subcategory })),
      regular: regular.map(({ usualPaise, ...r }) => ({ ...r, usual: toRupees(usualPaise) }))
    }
  });
});

const updatePerson = asyncHandler(async (req, res) => {
  const body = req.body || {};
  const fields = {};
  for (const [key, max] of Object.entries({ name: 200, expenseCategory: 100, expenseSubcategory: 100, incomeCategory: 100, incomeSubcategory: 100, forgetKey: 260 })) {
    if (body[key] !== undefined) fields[key] = readText(body[key], 'This value', max);
  }
  if (fields.name === '') throw new AppError(400, 'A name is required');
  await people.updatePerson(req.userId, req.params.id, fields);
  res.json({ success: true, message: 'Saved' });
});

const removePerson = asyncHandler(async (req, res) => {
  await people.removePerson(req.userId, req.params.id);
  res.json({ success: true, message: 'Forgotten' });
});

const joinPeople = asyncHandler(async (req, res) => {
  await people.joinPeople(req.userId, req.params.id, String(req.body?.otherId || ''));
  res.json({ success: true, message: 'Joined' });
});

const addRule = asyncHandler(async (req, res) => {
  const body = req.body || {};
  const contains = readText(body.contains, 'Text to look for', 100);
  if (contains.length < 3) throw new AppError(400, 'Enter at least 3 letters to look for');
  if (body.side !== 'in' && body.side !== 'out') throw new AppError(400, 'Choose whether this is money in or money out');
  await people.addRule(req.userId, {
    contains, side: body.side, counterparty: readText(body.counterparty, 'Name', 200),
    category: readText(body.category, 'Category', 100), subcategory: readText(body.subcategory, 'Subcategory', 100)
  });
  res.status(201).json({ success: true, message: 'Rule added' });
});

const removeRule = asyncHandler(async (req, res) => {
  await people.removeRule(req.userId, req.params.id);
  res.json({ success: true, message: 'Rule removed' });
});

module.exports = { getMemory, updatePerson, removePerson, joinPeople, addRule, removeRule };
