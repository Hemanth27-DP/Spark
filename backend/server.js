/**
 * Spark - starts the server once its settings and database are ready
 */
require('dotenv').config();
const { requireJwtSecret } = require('./config/env');
const { requireDataKey } = require('./security/vault');

// Stop here with a readable message rather than run with a guessable login secret or without encryption
try {
  requireJwtSecret();
  requireDataKey();
} catch (err) {
  console.error('Cannot start server: ' + err.message);
  process.exit(1);
}

const connectDB = require('./config/db');
const app = require('./app');
const Account = require('./models/Account');
const Transaction = require('./models/Transaction');
const Category = require('./models/Category');
const Person = require('./models/Person');
const Rule = require('./models/Rule');
const Import = require('./models/Import');
const ImportRow = require('./models/ImportRow');
const User = require('./models/User');
const PendingSignup = require('./models/PendingSignup');
const { readMailSettings } = require('./config/mail');
const { checkMailConnection } = require('./services/mailService');
const { countUnmigratedUsers } = require('./services/migrationService');
const { checkDataKey } = require('./security/dataKey');

const PORT = process.env.PORT || 5000;
// Only this computer can connect, unless HOST is set on purpose (see "Keeping your data private" in the README)
const HOST = process.env.HOST || '127.0.0.1';

async function start() {
  readMailSettings(); // stops here with an explanation if email is only half set up
  await connectDB();
  const encrypted = await checkDataKey();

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

  if (!encrypted) {
    throw new Error(
      'This database holds records from before Spark had encryption.\n' +
      '1. Back up the database: mongodump --uri="<your MONGODB_URI>" --out=spark-backup\n' +
      '2. Encrypt them:         npm run encrypt'
    );
  }

  // The unique indexes protect against duplicates, so they must exist before any request
  await Promise.all([Account.init(), Transaction.init(), Import.init(), ImportRow.init(), Category.init(), Person.init(), Rule.init(), User.init(), PendingSignup.init()]);
  app.listen(PORT, HOST, () => console.log(`Server running on http://localhost:${PORT}`));
  // Not waited for: people with a profile can sign in even when the mail service is down
  checkMailConnection().then((message) => console.log(message));
}

start().catch((err) => {
  console.error('Cannot start server: ' + err.message);
  process.exit(1);
});
