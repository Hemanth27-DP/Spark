/**
 * What the API may reveal about a user, and account removal.
 */
const User = require('../models/User');
const Account = require('../models/Account');
const Transaction = require('../models/Transaction');
const LegacyTransaction = require('../models/LegacyTransaction');
const Category = require('../models/Category');
const Person = require('../models/Person');
const Rule = require('../models/Rule');
const Import = require('../models/Import');
const ImportRow = require('../models/ImportRow');
const { getCashAndBank } = require('./accountService');
const { toRupees } = require('../utils/money');

async function presentUser(user) {
  const { cashPaise, bankPaise } = await getCashAndBank(user._id);
  return {
    _id: user._id,
    name: user.name,
    email: user.email,
    cashAmount: toRupees(cashPaise),
    bankAmount: toRupees(bankPaise),
    createdAt: user.createdAt,
    updatedAt: user.updatedAt
  };
}

// The user goes last, so if anything fails they can still sign in and try again
async function deleteUser(userId) {
  await Category.deleteMany({ userId });
  await Person.deleteMany({ userId });
  await Rule.deleteMany({ userId });
  await ImportRow.deleteMany({ userId });
  await Import.deleteMany({ userId });
  await Transaction.deleteMany({ userId });
  await LegacyTransaction.deleteMany({ userId });
  await Account.deleteMany({ userId });
  await User.deleteOne({ _id: userId });
}

module.exports = { presentUser, deleteUser };
