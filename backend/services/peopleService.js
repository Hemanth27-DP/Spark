/**
 * Looking after the financial memory: correct it, forget it, or join two entries.
 */
const mongoose = require('mongoose');
const Person = require('../models/Person');
const Rule = require('../models/Rule');
const Transaction = require('../models/Transaction');
const ImportRow = require('../models/ImportRow');
const { readTransactions } = require('./ledger');
const { checkCategory } = require('./categoryService');
const { addDays, daysBetween } = require('../utils/dates');
const { AppError } = require('../utils/errors');

async function find(Model, userId, id, label) {
  const found = mongoose.isValidObjectId(id) && await Model.findOne({ _id: id, userId });
  if (!found) throw new AppError(404, `${label} not found`);
  return found;
}

async function list(userId) {
  const [people, rules, used] = await Promise.all([
    Person.find({ userId }).lean(),
    Rule.find({ userId }).lean(),
    Transaction.aggregate([{ $match: { userId, deletedAt: null, personId: { $type: 'objectId' } } }, { $group: { _id: '$personId', count: { $sum: 1 } } }])
  ]);
  const counts = new Map(used.map((u) => [String(u._id), u.count]));
  return {
    people: people.sort((a, b) => a.name.localeCompare(b.name)).map((p) => ({ ...p, count: counts.get(String(p._id)) || 0 })),
    rules: rules.sort((a, b) => a.contains.localeCompare(b.contains))
  };
}

async function checkUsual(userId, fields) {
  await checkCategory(userId, { kind: 'expense', category: fields.expenseCategory });
  await checkCategory(userId, { kind: 'income', category: fields.incomeCategory });
}

async function updatePerson(userId, id, fields) {
  const person = await find(Person, userId, id, 'Person');
  await checkUsual(userId, { ...person.toObject(), ...fields });
  const { forgetKey, ...values } = fields;
  Object.assign(person, values);
  if (forgetKey) person.keys = person.keys.filter((key) => key !== forgetKey);
  await person.save();
}

/** Points the open rows of imports that are still being reviewed at another person, or at nobody. */
async function changeRowsOf(userId, personId, newId) {
  const rows = await ImportRow.find({ userId, status: { $ne: 'saved' } }).select('fields').lean();
  for (const { _id, fields } of rows) {
    if (String(fields.personId) !== String(personId)) continue;
    await ImportRow.updateOne({ _id, userId }, { $set: { fields: { ...fields, personId: newId } }, $inc: { revision: 1 } });
  }
}

/** Forgets the person. Their transactions stay, with the name that was saved on them. */
async function removePerson(userId, id) {
  const person = await find(Person, userId, id, 'Person');
  await Promise.all([
    Transaction.updateMany({ userId, personId: person._id }, { $unset: { personId: '' }, $inc: { revision: 1 } }),
    changeRowsOf(userId, person._id, undefined)
  ]);
  await person.deleteOne();
}

/** The user says two entries are the same person. The second entry is joined into the first. */
async function joinPeople(userId, keepId, otherId) {
  if (String(keepId) === String(otherId)) throw new AppError(400, 'Choose two different entries');
  const [keep, other] = [await find(Person, userId, keepId, 'Person'), await find(Person, userId, otherId, 'Person')];
  await Transaction.updateMany({ userId, personId: other._id }, { $set: { personId: keep._id }, $inc: { revision: 1 } });
  await changeRowsOf(userId, other._id, keep._id);
  await other.deleteOne();
  const usual = {};
  for (const type of ['expense', 'income']) {
    if (!keep[`${type}Category`] && other[`${type}Category`]) Object.assign(usual, { [`${type}Category`]: other[`${type}Category`], [`${type}Subcategory`]: other[`${type}Subcategory`] });
  }
  const both = (field) => [...new Set([...keep[field], ...other[field]])];
  await Person.updateOne({ _id: keep._id, userId }, { $set: { ...usual, keys: both('keys'), sharedNames: both('sharedNames') } });
}

async function addRule(userId, fields) {
  if (!fields.category && !fields.counterparty) throw new AppError(400, 'Choose a name or a category for this rule');
  await checkCategory(userId, { kind: fields.side === 'in' ? 'income' : 'expense', category: fields.category });
  if (await Rule.countDocuments({ userId }) >= 500) throw new AppError(400, 'You can have up to 500 rules');
  try {
    return await Rule.create({ ...fields, userId });
  } catch (err) {
    if (err.code === 11000) throw new AppError(409, 'You already have a rule for this text');
    throw err;
  }
}

const removeRule = async (userId, id) => (await find(Rule, userId, id, 'Rule')).deleteOne();

const RHYTHMS = [{ name: 'weekly', days: 7, slack: 1 }, { name: 'monthly', days: 30.4, slack: 4 }, { name: 'yearly', days: 365, slack: 15 }];
const median = (values) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];

/**
 * Payments that repeat at a steady pace with a similar amount. Worked out from saved
 * transactions each time, so it is never out of date and nothing extra is stored.
 */
async function findRegular(userId, today) {
  const oldest = addDays(today, -800);
  const transactions = (await readTransactions(userId, {
    fields: 'kind direction amountPaise personId counterparty category',
    where: (tx) => ['income', 'expense', 'loan_payment', 'investment'].includes(tx.kind) && tx.transactionDate >= oldest
  })).reverse();
  const names = new Map((await Person.find({ userId }).select('name').lean()).map((p) => [String(p._id), p.name]));
  const groups = new Map();
  for (const tx of transactions) {
    const who = tx.personId ? String(tx.personId) : tx.counterparty.toLowerCase().trim();
    if (!who) continue;
    const key = `${tx.direction}|${who}`;
    groups.set(key, [...(groups.get(key) || []), tx]);
  }

  const regular = [];
  for (const list of groups.values()) {
    if (list.length < 3) continue;
    const gaps = list.slice(1).map((tx, i) => daysBetween(tx.transactionDate, list[i].transactionDate));
    const rhythm = RHYTHMS.find((r) => gaps.filter((g) => Math.abs(g - r.days) <= r.slack).length >= gaps.length * 0.75);
    const usual = median(list.map((tx) => tx.amountPaise));
    const steady = list.filter((tx) => Math.abs(tx.amountPaise - usual) <= usual * 0.25).length >= list.length * 0.75;
    const last = list.at(-1);
    if (!rhythm || !steady || daysBetween(today, last.transactionDate) > rhythm.days * 2) continue;
    regular.push({
      name: names.get(String(last.personId)) || last.counterparty, direction: last.direction, category: last.category,
      every: rhythm.name, usualPaise: usual, lastDate: last.transactionDate, nextDate: addDays(last.transactionDate, Math.round(rhythm.days)), count: list.length
    });
  }
  return regular.sort((a, b) => b.usualPaise - a.usualPaise);
}

module.exports = { list, updatePerson, removePerson, joinPeople, addRule, removeRule, findRegular };
