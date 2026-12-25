/**
 * Runs the real app against a throwaway database that is dropped afterwards.
 * Uses TEST_MONGODB_URI, or MongoDB on this computer. The random database name
 * means tests can never touch real data.
 */
process.env.JWT_SECRET = 'test-only-'.repeat(5);
process.env.DATA_KEY = '5e'.repeat(31) + '01';
// Never send real email from a test
for (const key of ['SMTP_HOST', 'SMTP_PORT', 'SMTP_USER', 'SMTP_PASS', 'MAIL_FROM', 'NODE_ENV']) delete process.env[key];
const crypto = require('node:crypto');
const { before, after } = require('node:test');
const mongoose = require('mongoose');
const app = require('../../app');
const Account = require('../../models/Account');
const Transaction = require('../../models/Transaction');
const Category = require('../../models/Category');
const Person = require('../../models/Person');
const Rule = require('../../models/Rule');
const Import = require('../../models/Import');
const ImportRow = require('../../models/ImportRow');
const User = require('../../models/User');
const PendingSignup = require('../../models/PendingSignup');

const PASSWORD = 'secret1';
let base;

function useTestApp() {
  let server;
  before(async () => {
    await mongoose.connect(process.env.TEST_MONGODB_URI || 'mongodb://127.0.0.1:27017', {
      dbName: `spark_test_${crypto.randomBytes(6).toString('hex')}`,
      serverSelectionTimeoutMS: 5000
    });
    await Promise.all([Account.init(), Transaction.init(), Import.init(), ImportRow.init(), Category.init(), Person.init(), Rule.init(), User.init(), PendingSignup.init()]);
    server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
    base = `http://127.0.0.1:${server.address().port}`;
  });
  after(async () => {
    if (server) { server.closeAllConnections(); await new Promise((resolve) => server.close(resolve)); }
    if (mongoose.connection.readyState === 1) await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });
}

async function request(method, path, body, token) {
  const res = await fetch(base + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body)
  });
  return { status: res.status, body: await res.json() };
}

async function sendFile(path, { file, name = 'statement.csv', ...fields }, token) {
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) form.append(key, value);
  if (file) form.append('file', new Blob([file]), name);
  const res = await fetch(base + path, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: form });
  return { status: res.status, body: await res.json() };
}

async function newUser() {
  const email = `${crypto.randomUUID()}@example.test`;
  // Made directly: signing up needs an emailed code, which signup.test.js covers
  await User.create({ email, password: PASSWORD, ledgerVersion: 1 });
  const { body } = await request('POST', '/api/auth/login', { email, password: PASSWORD });
  const { token, user } = body.data;
  const call = (method, path, data) => request(method, path, data, token);
  const add = (type) => (amount, extra = {}) => call('POST', '/api/transactions', {
    type, amount, paymentType: 'cash', date: '2026-12-10',
    ...(type === 'income' ? { senderName: 'Someone' } : { category: 'Other' }), ...extra
  });
  return {
    accounts: async () => (await call('GET', '/api/accounts')).body.data.accounts,
    // Uploads into the default bank account unless told otherwise
    upload: async (fields) => {
      const accountId = fields.accountId || (await call('GET', '/api/accounts')).body.data.accounts.find((a) => a.name === 'Bank')._id;
      return sendFile('/api/imports', { ...fields, accountId }, token);
    },
    id: new mongoose.Types.ObjectId(user._id), email, call,
    income: add('income'), expense: add('expense'),
    dashboard: async (query = '') => (await call('GET', `/api/dashboard${query}`)).body.data,
    list: async (query = '') => (await call('GET', `/api/transactions${query}`)).body.data.transactions
  };
}

module.exports = { useTestApp, request, baseUrl: () => base, newUser, PASSWORD };
