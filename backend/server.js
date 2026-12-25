/**
 * Spark - starts the server once its settings and database are ready
 */
require('dotenv').config();
const { requireJwtSecret } = require('./config/env');

// Stop here with a readable message rather than run with a guessable login secret
try {
  requireJwtSecret();
} catch (err) {
  console.error('Cannot start server: ' + err.message);
  process.exit(1);
}

const connectDB = require('./config/db');
const app = require('./app');
const Account = require('./models/Account');
const Transaction = require('./models/Transaction');
const Category = require('./models/Category');
const Import = require('./models/Import');
const ImportRow = require('./models/ImportRow');
const { countUnmigratedUsers } = require('./services/migrationService');

const PORT = process.env.PORT || 5000;

async function start() {
  await connectDB();

  // Without this check, users from before the ledger would see zero balances
  const waiting = await countUnmigratedUsers();
  if (waiting > 0) {
    throw new Error(
      `${waiting} user(s) still have their data in the old format.\n` +
      '1. Back up the database:   mongodump --uri="<your MONGODB_URI>" --out=spark-backup\n' +
      '2. Preview, changes nothing: npm run migrate\n' +
      '3. Apply:                    npm run migrate -- --apply'
    );
  }

  // The unique indexes protect against duplicates, so they must exist before any request
  await Promise.all([Account.init(), Transaction.init(), Import.init(), ImportRow.init(), Category.init()]);
  app.listen(PORT, () => console.log(`Server running on http://localhost:${PORT}`));
}

start().catch((err) => {
  console.error('Cannot start server: ' + err.message);
  process.exit(1);
});
