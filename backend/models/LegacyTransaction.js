/**
 * The original records (decimal rupees, timestamp dates), as they were before the
 * ledger. Only the migration reads them. They are kept as a safety copy, encrypted like the rest.
 */
const mongoose = require('mongoose');
const { protect } = require('../security/protect');

const model = mongoose.model(
  'LegacyTransaction',
  new mongoose.Schema({}, { strict: false, collection: 'transactions', autoIndex: false })
);

module.exports = protect(model, {
  fields: ['type', 'amount', 'paymentType', 'category', 'subcategory', 'senderName', 'notes', 'date']
});
