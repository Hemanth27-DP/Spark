/**
 * The categories every user starts with. Users can add their own (see models/Category).
 */
const EXPENSE = {
  'Food & Dining': ['Restaurant', 'Food Delivery', 'Groceries', 'Snacks', 'Coffee'],
  Transportation: ['Fuel', 'Public Transport', 'Taxi', 'Vehicle Maintenance'],
  Shopping: ['Clothing', 'Electronics', 'Personal Items'],
  Education: ['College Fees', 'Books', 'Courses', 'Study Materials'],
  'Housing & Utilities': ['Rent', 'Electricity', 'Internet', 'Water'],
  Healthcare: ['Medicines', 'Hospital', 'Medical Tests'],
  Entertainment: ['Movies', 'Games', 'Subscriptions'],
  'Personal Care': [],
  Travel: [],
  'Family & Social': [],
  'Financial Expenses': [],
  'Other Expenses': []
};

const INCOME = {
  Salary: [], Freelancing: [], 'Business Income': [], Allowance: [], 'Family Support': [], 'Interest Received': [],
  Cashback: [], Refunds: [], 'Gifts Received': [], 'Other Income': []
};

// Names from the first version of Spark. Still valid on old records, no longer offered for new ones.
const OLD = ['Groceries', 'Petrol', 'Merchant', 'People', 'Other'];

const NEEDS_REVIEW = 'Needs Review';

/** Which list a transaction chooses from, or null when it has no category. */
function categoryTypeOf({ kind, direction }) {
  if (kind === 'income' || kind === 'interest') return 'income';
  if (kind === 'expense' || kind === 'refund' || kind === 'loan_payment') return 'expense';
  // A reversal belongs to whatever it cancels
  if (kind === 'reversal') return direction === 'in' ? 'expense' : 'income';
  return null;
}

module.exports = { EXPENSE, INCOME, OLD, NEEDS_REVIEW, categoryTypeOf };
