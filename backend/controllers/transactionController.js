/**
 * Transaction controller - full CRUD, month/year filter, income/expense
 * All operations scoped to req.userId. Income increases balance; expense decreases.
 */
const Transaction = require('../models/Transaction');
const User = require('../models/User');

const VALID_CATEGORIES = ['Groceries', 'Petrol', 'Merchant', 'People', 'Other'];
const VALID_TYPES = ['income', 'expense'];
const VALID_PAYMENT = ['cash', 'bank'];

function validateTransactionBody(body, isUpdate = false, existingTransaction = null) {
  const { amount, type, category, subcategory, senderName, paymentType, date, notes } = body;
  const effectiveType = type ?? existingTransaction?.type;
  if (!isUpdate) {
    if (amount == null || amount <= 0) return 'Valid amount is required';
    if (!type || !VALID_TYPES.includes(type)) return 'type must be "income" or "expense"';
    if (type === 'expense' && (!category || !VALID_CATEGORIES.includes(category))) return 'Category is required for expense';
    if (type === 'income' && (!senderName || typeof senderName !== 'string' || !senderName.trim())) return 'Sender name is required for income';
    if (!paymentType || !VALID_PAYMENT.includes(paymentType)) return 'paymentType must be "cash" or "bank"';
  } else {
    if (amount != null && amount <= 0) return 'Amount must be positive';
    if (type != null && !VALID_TYPES.includes(type)) return 'type must be "income" or "expense"';
    if (effectiveType === 'expense' && category != null && category !== '' && !VALID_CATEGORIES.includes(category)) return 'Invalid category';
    if (effectiveType === 'income' && senderName != null && typeof senderName === 'string' && !senderName.trim()) return 'Sender name is required for income';
    if (paymentType != null && !VALID_PAYMENT.includes(paymentType)) return 'paymentType must be "cash" or "bank"';
  }
  return null;
}

/**
 * POST /api/transactions
 * Create transaction. Expense: deduct from cash/bank. Income: add to cash/bank.
 */
const createTransaction = async (req, res) => {
  try {
    const err = validateTransactionBody(req.body);
    if (err) return res.status(400).json({ success: false, message: err });

    const { amount, type, category, subcategory, senderName, paymentType, date, notes } = req.body;
    const user = await User.findById(req.userId);
    if (!user) return res.status(404).json({ success: false, message: 'User not found' });

    if (type === 'expense') {
      const balance = paymentType === 'cash' ? user.cashAmount : user.bankAmount;
      if (balance < amount) {
        return res.status(400).json({
          success: false,
          message: `Insufficient ${paymentType} balance`
        });
      }
    }

    const transaction = await Transaction.create({
      amount: Number(amount),
      type,
      category: type === 'income' ? '' : (category || 'Other'),
      subcategory: subcategory || '',
      senderName: type === 'income' ? (senderName || '').trim() : '',
      paymentType,
      date: date ? new Date(date) : new Date(),
      notes: notes || '',
      userId: req.userId
    });

    if (type === 'expense') {
      if (paymentType === 'cash') user.cashAmount -= amount;
      else user.bankAmount -= amount;
    } else {
      if (paymentType === 'cash') user.cashAmount += amount;
      else user.bankAmount += amount;
    }
    await user.save();

    res.status(201).json({
      success: true,
      message: type === 'expense' ? 'Expense added' : 'Income added',
      data: { transaction, cashAmount: user.cashAmount, bankAmount: user.bankAmount }
    });
  } catch (err) {
    console.error('Create transaction error:', err);
    res.status(500).json({ success: false, message: err.message || 'Server error' });
  }
};

/**
 * GET /api/transactions?month=MM&year=YYYY
 * List transactions for user, sorted by date desc. Optional month/year filter.
 */
const getTransactions = async (req, res) => {
  try {
    const { month, year } = req.query;
    const filter = { userId: req.userId };

    if (month != null && year != null) {
      const m = parseInt(month, 10);
      const y = parseInt(year, 10);
      if (m >= 1 && m <= 12 && y >= 1970 && y <= 2100) {
        const start = new Date(y, m - 1, 1);
        const end = new Date(y, m, 0, 23, 59, 59, 999);
        filter.date = { $gte: start, $lte: end };
      }
    }

    const transactions = await Transaction.find(filter)
      .sort({ date: -1 })
      .lean();

    res.json({ success: true, data: { transactions } });
  } catch (err) {
    console.error('Get transactions error:', err);
    res.status(500).json({ success: false, message: err.message || 'Server error' });
  }
};

/**
 * GET /api/transactions/:id
 */
const getTransaction = async (req, res) => {
  try {
    const transaction = await Transaction.findOne({ _id: req.params.id, userId: req.userId });
    if (!transaction) return res.status(404).json({ success: false, message: 'Transaction not found' });
    res.json({ success: true, data: { transaction } });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message || 'Server error' });
  }
};

/**
 * PUT /api/transactions/:id
 * Update transaction. Reverses old effect on balance, applies new effect.
 */
const updateTransaction = async (req, res) => {
  try {
    const transaction = await Transaction.findOne({ _id: req.params.id, userId: req.userId });
    if (!transaction) return res.status(404).json({ success: false, message: 'Transaction not found' });
    const err = validateTransactionBody(req.body, true, transaction);
    if (err) return res.status(400).json({ success: false, message: err });

    const user = await User.findById(req.userId);

    // Reverse old: if expense add back; if income subtract
    if (transaction.type === 'expense') {
      if (transaction.paymentType === 'cash') user.cashAmount += transaction.amount;
      else user.bankAmount += transaction.amount;
    } else {
      if (transaction.paymentType === 'cash') user.cashAmount -= transaction.amount;
      else user.bankAmount -= transaction.amount;
    }

    const updates = {};
    if (req.body.amount != null) updates.amount = Number(req.body.amount);
    if (req.body.type != null) updates.type = req.body.type;
    if (req.body.category != null) updates.category = req.body.category;
    if (req.body.subcategory != null) updates.subcategory = req.body.subcategory;
    if (req.body.senderName != null) updates.senderName = String(req.body.senderName).trim();
    if (req.body.paymentType != null) updates.paymentType = req.body.paymentType;
    if (req.body.date != null) updates.date = new Date(req.body.date);
    if (req.body.notes != null) updates.notes = req.body.notes;
    const newType = updates.type ?? transaction.type;
    if (newType === 'income') {
      updates.category = '';
      updates.senderName = (req.body.senderName != null ? String(req.body.senderName).trim() : transaction.senderName) || '';
    }
    if (newType === 'expense') {
      updates.senderName = '';
      updates.category = req.body.category ?? transaction.category ?? 'Other';
    }
    const newPayment = updates.paymentType ?? transaction.paymentType;
    const newAmount = updates.amount ?? transaction.amount;

    if (newType === 'expense') {
      const balance = newPayment === 'cash' ? user.cashAmount : user.bankAmount;
      if (balance < newAmount) {
        // Rollback balance change we did above
        if (transaction.type === 'expense') {
          if (transaction.paymentType === 'cash') user.cashAmount -= transaction.amount;
          else user.bankAmount -= transaction.amount;
        } else {
          if (transaction.paymentType === 'cash') user.cashAmount += transaction.amount;
          else user.bankAmount += transaction.amount;
        }
        await user.save();
        return res.status(400).json({ success: false, message: `Insufficient ${newPayment} balance` });
      }
    }

    if (newType === 'expense') {
      if (newPayment === 'cash') user.cashAmount -= newAmount;
      else user.bankAmount -= newAmount;
    } else {
      if (newPayment === 'cash') user.cashAmount += newAmount;
      else user.bankAmount += newAmount;
    }

    Object.assign(transaction, updates);
    await transaction.save();
    await user.save();

    res.json({
      success: true,
      message: 'Transaction updated',
      data: { transaction, cashAmount: user.cashAmount, bankAmount: user.bankAmount }
    });
  } catch (err) {
    console.error('Update transaction error:', err);
    res.status(500).json({ success: false, message: err.message || 'Server error' });
  }
};

/**
 * DELETE /api/transactions/:id
 * Delete transaction and reverse its effect on balance.
 */
const deleteTransaction = async (req, res) => {
  try {
    const transaction = await Transaction.findOne({ _id: req.params.id, userId: req.userId });
    if (!transaction) return res.status(404).json({ success: false, message: 'Transaction not found' });

    const user = await User.findById(req.userId);
    if (transaction.type === 'expense') {
      if (transaction.paymentType === 'cash') user.cashAmount += transaction.amount;
      else user.bankAmount += transaction.amount;
    } else {
      if (transaction.paymentType === 'cash') user.cashAmount -= transaction.amount;
      else user.bankAmount -= transaction.amount;
    }
    await transaction.deleteOne();
    await user.save();

    res.json({
      success: true,
      message: 'Transaction deleted',
      data: { cashAmount: user.cashAmount, bankAmount: user.bankAmount }
    });
  } catch (err) {
    console.error('Delete transaction error:', err);
    res.status(500).json({ success: false, message: err.message || 'Server error' });
  }
};

module.exports = {
  createTransaction,
  getTransactions,
  getTransaction,
  updateTransaction,
  deleteTransaction
};
