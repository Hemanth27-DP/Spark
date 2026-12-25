/**
 * The original records (decimal rupees, timestamp dates), as they were before the
 * ledger. Only the migration reads them. They are kept as a safety copy.
 */
const mongoose = require('mongoose');

module.exports = mongoose.model(
  'LegacyTransaction',
  new mongoose.Schema({}, { strict: false, collection: 'transactions', autoIndex: false })
);
