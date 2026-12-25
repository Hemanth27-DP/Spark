/**
 * npm run migrate              preview only, changes nothing
 * npm run migrate -- --apply   convert the data and encrypt it
 */
require('dotenv').config();
const mongoose = require('mongoose');
const { encryptDatabase } = require('../services/encryptionService');
const { checkDataKey } = require('../security/dataKey');
const { migrate } = require('../services/migrationService');
const { toRupees } = require('../utils/money');

const inr = (paise) => '₹' + toRupees(paise).toLocaleString('en-IN', { minimumFractionDigits: 2 });

async function main() {
  const apply = process.argv.includes('--apply');
  await mongoose.connect(process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/expense-tracker', { autoIndex: apply });
  if (apply) await checkDataKey();
  const { plans, applied, blocked } = await migrate({ apply });
  if (applied) await encryptDatabase();

  for (const plan of plans) {
    console.log(`\nUser ${plan.userId}: ${plan.oldCount} transaction(s)`);
    for (const key of ['cash', 'bank']) {
      console.log(`  ${key}: balance stays ${inr(plan.stored[key])}, opening balance ${inr(plan.opening[key])}`);
      if (plan.opening[key] < 0) console.log('    Check this one: a negative opening balance usually means the old balance was already wrong.');
    }
    for (const p of plan.problems) console.log(`  Cannot convert transaction ${p.id}: ${p.reason}`);
  }

  if (!plans.length) console.log('Nothing to migrate.');
  else if (blocked) console.log('\nNothing was changed. Fix the transactions listed above, then run this again.');
  else if (applied) console.log('\nDone. The new balances match the old ones. The original records were kept, and everything is encrypted.');
  else console.log('\nPreview only: nothing was changed. Back up the database, then run: npm run migrate -- --apply');
  if (blocked) process.exitCode = 1;
}

main()
  .catch((err) => {
    console.error('Migration stopped: ' + err.message);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
