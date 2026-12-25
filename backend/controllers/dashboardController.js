/**
 * Dashboard controller - balances, monthly summary, category breakdown by cash/bank and subcategory
 * All data scoped to req.userId.
 */
const Transaction = require('../models/Transaction');
const User = require('../models/User');

const CATEGORIES = ['Groceries', 'Petrol', 'Merchant', 'People', 'Other'];

/**
 * GET /api/dashboard?month=MM&year=YYYY
 * Returns cash balance, bank balance, total expenses, total income, category summary (all or for month).
 * Category summary: per-category total (expenses only for display). For breakdown by cash/bank use breakdown.
 */
const getDashboard = async (req, res) => {
  try {
    const user = await User.findById(req.userId);
    if (!user) return res.status(404).json({ success: false, message: 'User not found' });

    const { month, year } = req.query;
    const match = { userId: req.userId, type: 'expense' };
    if (month != null && year != null) {
      const m = parseInt(month, 10);
      const y = parseInt(year, 10);
      if (m >= 1 && m <= 12 && y >= 1970 && y <= 2100) {
        match.date = {
          $gte: new Date(y, m - 1, 1),
          $lte: new Date(y, m, 0, 23, 59, 59, 999)
        };
      }
    }

    const [categorySummary, monthlyTotals] = await Promise.all([
      Transaction.aggregate([
        { $match: match },
        { $group: { _id: '$category', total: { $sum: '$amount' } } }
      ]),
      (month != null && year != null)
        ? Transaction.aggregate([
            { $match: { userId: req.userId, date: match.date } },
            { $group: { _id: '$type', total: { $sum: '$amount' } } }
          ])
        : Promise.resolve([])
    ]);

    const summaryMap = {};
    CATEGORIES.forEach(cat => { summaryMap[cat] = 0; });
    categorySummary.forEach(item => { summaryMap[item._id] = item.total; });

    let totalExpenses = 0;
    let totalIncome = 0;
    monthlyTotals.forEach(t => {
      if (t._id === 'expense') totalExpenses = t.total;
      if (t._id === 'income') totalIncome = t.total;
    });
    if (monthlyTotals.length === 0) {
      const all = await Transaction.aggregate([
        { $match: { userId: req.userId } },
        { $group: { _id: '$type', total: { $sum: '$amount' } } }
      ]);
      all.forEach(t => {
        if (t._id === 'expense') totalExpenses = t.total;
        if (t._id === 'income') totalIncome = t.total;
      });
    }

    res.json({
      success: true,
      data: {
        cashBalance: user.cashAmount,
        bankBalance: user.bankAmount,
        totalExpenses,
        totalIncome,
        monthlyBalance: totalIncome - totalExpenses,
        categorySummary: summaryMap,
        month: month ? parseInt(month, 10) : null,
        year: year ? parseInt(year, 10) : null
      }
    });
  } catch (err) {
    console.error('Dashboard error:', err);
    res.status(500).json({ success: false, message: err.message || 'Server error' });
  }
};

/**
 * GET /api/category-summary?month=MM&year=YYYY
 */
const getCategorySummary = async (req, res) => {
  try {
    const match = { userId: req.userId, type: 'expense' };
    const { month, year } = req.query;
    if (month != null && year != null) {
      const m = parseInt(month, 10);
      const y = parseInt(year, 10);
      if (m >= 1 && m <= 12 && y >= 1970 && y <= 2100) {
        match.date = {
          $gte: new Date(y, m - 1, 1),
          $lte: new Date(y, m, 0, 23, 59, 59, 999)
        };
      }
    }
    const categorySummary = await Transaction.aggregate([
      { $match: match },
      { $group: { _id: '$category', total: { $sum: '$amount' } } }
    ]);
    const summaryMap = {};
    CATEGORIES.forEach(cat => { summaryMap[cat] = 0; });
    categorySummary.forEach(item => { summaryMap[item._id] = item.total; });
    res.json({ success: true, data: summaryMap });
  } catch (err) {
    console.error('Category summary error:', err);
    res.status(500).json({ success: false, message: err.message || 'Server error' });
  }
};

/**
 * GET /api/breakdown/:category?month=MM&year=YYYY
 * Returns total for category + breakdown by paymentType (cash/bank) and within each by subcategory.
 * Structure: { category, total, byPaymentType: { cash: { total, subcategories: [{ name, amount }] }, bank: { ... } } }
 */
const getBreakdown = async (req, res) => {
  try {
    const { category } = req.params;
    if (!CATEGORIES.includes(category)) {
      return res.status(400).json({ success: false, message: 'Invalid category' });
    }

    const match = { userId: req.userId, type: 'expense', category };
    const { month, year } = req.query;
    if (month != null && year != null) {
      const m = parseInt(month, 10);
      const y = parseInt(year, 10);
      if (m >= 1 && m <= 12 && y >= 1970 && y <= 2100) {
        match.date = {
          $gte: new Date(y, m - 1, 1),
          $lte: new Date(y, m, 0, 23, 59, 59, 999)
        };
      }
    }

    const [categoryTotal, byPaymentAndSub] = await Promise.all([
      Transaction.aggregate([
        { $match: match },
        { $group: { _id: null, total: { $sum: '$amount' } } }
      ]),
      Transaction.aggregate([
        { $match: match },
        {
          $group: {
            _id: {
              paymentType: '$paymentType',
              subcategory: { $ifNull: ['$subcategory', '(Uncategorized)'] }
            },
            amount: { $sum: '$amount' }
          }
        },
        { $sort: { '_id.paymentType': 1, amount: -1 } }
      ])
    ]);

    const total = categoryTotal[0]?.total ?? 0;
    const byPaymentType = { cash: { total: 0, subcategories: [] }, bank: { total: 0, subcategories: [] } };
    const cashSubs = {};
    const bankSubs = {};
    byPaymentAndSub.forEach(item => {
      const pt = item._id.paymentType;
      const sub = item._id.subcategory || '(Uncategorized)';
      if (pt === 'cash') {
        byPaymentType.cash.total += item.amount;
        cashSubs[sub] = (cashSubs[sub] || 0) + item.amount;
      } else {
        byPaymentType.bank.total += item.amount;
        bankSubs[sub] = (bankSubs[sub] || 0) + item.amount;
      }
    });
    byPaymentType.cash.subcategories = Object.entries(cashSubs).map(([name, amount]) => ({ name, amount }));
    byPaymentType.bank.subcategories = Object.entries(bankSubs).map(([name, amount]) => ({ name, amount }));

    res.json({
      success: true,
      data: {
        category,
        total,
        byPaymentType
      }
    });
  } catch (err) {
    console.error('Breakdown error:', err);
    res.status(500).json({ success: false, message: err.message || 'Server error' });
  }
};

/**
 * PUT /api/balance - moved to profileController.updateBalance (auth)
 * Kept here for route compatibility; redirect to profile.
 */
const updateBalance = async (req, res) => {
  const { updateBalance: profileUpdateBalance } = require('./profileController');
  return profileUpdateBalance(req, res);
};

module.exports = {
  getDashboard,
  getCategorySummary,
  getBreakdown,
  updateBalance
};
