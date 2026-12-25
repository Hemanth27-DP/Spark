/**
 * History page and questions endpoints.
 */
const { getHistory } = require('../services/historyService');
const { answer } = require('../services/questionService');
const { parseHistoryPeriod, parseFilters } = require('../validators/historyValidator');
const { readText } = require('../validators/transactionValidator');
const { addDays } = require('../utils/dates');
const { toRupees } = require('../utils/money');
const { AppError, asyncHandler } = require('../utils/errors');

const MONEY = new Set(['income', 'spending', 'invested', 'saved', 'amount', 'balance']);

/** Paise become rupees in every money field, however deep it is. */
function inRupees(value) {
  if (Array.isArray(value)) return value.map(inRupees);
  if (!value || typeof value !== 'object' || value._bsontype) return value;
  return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, MONEY.has(k) && typeof v === 'number' ? toRupees(v) : inRupees(v)]));
}

const getReport = asyncHandler(async (req, res) => {
  const period = parseHistoryPeriod(req.query);
  const { period: used, ...report } = await getHistory(req.userId, period, parseFilters(req.query));
  res.json({ success: true, data: { ...inRupees(report), period: { label: used.label, from: used.from, to: used.before && addDays(used.before, -1) } } });
});

const ask = asyncHandler(async (req, res) => {
  const question = readText(req.body?.question, 'Question', 300);
  if (!question) throw new AppError(400, 'Type a question first');
  res.json({ success: true, data: await answer(req.userId, question) });
});

module.exports = { getReport, ask };
