/**
 * Dashboard endpoints. Balances are always current; totals follow ?month= and ?year=.
 */
const reportService = require('../services/reportService');
const { getDefaultAccounts, getCashAndBank } = require('../services/accountService');
const { getTree } = require('../services/categoryService');
const { OLD, NEEDS_REVIEW } = require('../config/categories');
const { parsePeriod } = require('../utils/dates');
const { toRupees } = require('../utils/money');
const { AppError, asyncHandler } = require('../utils/errors');

// Spending without a category is counted under Needs Review until the user names it
async function categorySummary(userId, period) {
  const summary = {};
  for (const { _id, total } of await reportService.getSpendingByCategory(userId, period)) {
    summary[_id || NEEDS_REVIEW] = toRupees(total);
  }
  return summary;
}

const getDashboard = asyncHandler(async (req, res) => {
  const period = parsePeriod(req.query);
  const [balances, totals, categories] = await Promise.all([
    getCashAndBank(req.userId),
    reportService.getTotals(req.userId, period),
    categorySummary(req.userId, period)
  ]);
  res.json({
    success: true,
    data: {
      cashBalance: toRupees(balances.cashPaise),
      bankBalance: toRupees(balances.bankPaise),
      totalExpenses: toRupees(totals.spendingPaise),
      totalIncome: toRupees(totals.incomePaise),
      totalInvested: toRupees(totals.investmentPaise),
      monthlyBalance: toRupees(totals.incomePaise - totals.spendingPaise),
      categorySummary: categories,
      month: req.query.month ? Number(req.query.month) : null,
      year: req.query.year ? Number(req.query.year) : null
    }
  });
});

const getCategorySummary = asyncHandler(async (req, res) => {
  res.json({ success: true, data: await categorySummary(req.userId, parsePeriod(req.query)) });
});

const getBreakdown = asyncHandler(async (req, res) => {
  const { category } = req.params;
  if (category !== NEEDS_REVIEW && !OLD.includes(category) && !(await getTree(req.userId)).expense.some((c) => c.name === category)) throw new AppError(400, 'Invalid category');

  const accounts = await getDefaultAccounts(req.userId);
  const groups = await reportService.getCategoryBreakdown(req.userId, category === NEEDS_REVIEW ? '' : category, parsePeriod(req.query));
  const paise = { cash: 0, bank: 0 };
  const subcategories = { cash: [], bank: [] };
  for (const { _id, total } of groups) {
    const key = _id.accountId.equals(accounts.cash._id) ? 'cash' : 'bank';
    paise[key] += total;
    subcategories[key].push({ name: _id.subcategory || '(Uncategorized)', amount: toRupees(total) });
  }
  res.json({
    success: true,
    data: {
      category,
      total: toRupees(paise.cash + paise.bank),
      byPaymentType: {
        cash: { total: toRupees(paise.cash), subcategories: subcategories.cash },
        bank: { total: toRupees(paise.bank), subcategories: subcategories.bank }
      }
    }
  });
});

module.exports = { getDashboard, getCategorySummary, getBreakdown };
