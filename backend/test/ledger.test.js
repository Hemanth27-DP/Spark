// Rules for the kinds of money movement that the screens will offer in later phases
const test = require('node:test');
const assert = require('node:assert/strict');
const { useTestApp, newUser } = require('./helpers/testApp');
const Account = require('../models/Account');
const { record } = require('../services/transactionService');
const { getBalances, getDefaultAccounts } = require('../services/accountService');
const { getTotals, getSpendingByCategory } = require('../services/reportService');

useTestApp();

async function setup() {
  const { id } = await newUser();
  const { cash, bank } = await getDefaultAccounts(id);
  const card = await Account.create({ userId: id, name: 'Card', type: 'credit_card' });
  const add = (kind, rupees, account, extra = {}) => record(id, {
    kind, amountPaise: rupees * 100, accountId: account._id, transactionDate: '2026-12-10', source: 'manual', ...extra
  });
  const state = async () => {
    const b = await getBalances(id);
    const t = await getTotals(id);
    return {
      cash: b.get(String(cash._id)) / 100, bank: b.get(String(bank._id)) / 100, card: b.get(String(card._id)) / 100,
      income: t.incomePaise / 100, spending: t.spendingPaise / 100, investment: t.investmentPaise / 100
    };
  };
  return { id, cash, bank, card, add, state };
}

test('a transfer between own accounts is neither income nor spending', async () => {
  const { cash, bank, add, state } = await setup();
  await add('transfer', 5000, bank, { toAccountId: cash._id });
  assert.deepEqual(await state(), { cash: 5000, bank: -5000, card: 0, income: 0, spending: 0, investment: 0 });
});

test('a credit card purchase is counted once, not again when the bill is paid', async () => {
  const { bank, card, add, state } = await setup();
  await add('expense', 900, card, { category: 'Shopping' });
  await add('credit_card_payment', 900, bank, { toAccountId: card._id });
  assert.deepEqual(await state(), { cash: 0, bank: -900, card: 0, income: 0, spending: 900, investment: 0 });
});

test('a refund lowers spending in its category and is not income', async () => {
  const { id, bank, add, state } = await setup();
  const bought = await add('expense', 1000, bank, { category: 'Shopping' });
  await add('refund', 400, bank, { category: 'Shopping', linkedTransactionId: bought._id });
  assert.deepEqual(await state(), { cash: 0, bank: -600, card: 0, income: 0, spending: 600, investment: 0 });
  assert.deepEqual(await getSpendingByCategory(id), [{ _id: 'Shopping', total: 60000 }]);
});

test('reversals cancel what they reverse', async () => {
  const { bank, add, state } = await setup();
  const out = await add('expense', 300, bank);
  const into = await add('income', 700, bank);
  await add('reversal', 300, bank, { direction: 'in', linkedTransactionId: out._id });
  await add('reversal', 700, bank, { direction: 'out', linkedTransactionId: into._id });
  assert.deepEqual(await state(), { cash: 0, bank: 0, card: 0, income: 0, spending: 0, investment: 0 });
});

test('investments, interest and loan payments land in their own totals', async () => {
  const { bank, add, state } = await setup();
  await add('interest', 50, bank);
  await add('investment', 2000, bank);
  await add('loan_payment', 100, bank);
  assert.deepEqual(await state(), { cash: 0, bank: -2050, card: 0, income: 50, spending: 100, investment: 2000 });
});

test('impossible movements are refused', async () => {
  const { bank, add } = await setup();
  const other = await setup();
  await assert.rejects(add('transfer', 1, bank), /toAccountId/);
  await assert.rejects(add('transfer', 1, bank, { toAccountId: bank._id }), /different account/);
  await assert.rejects(add('transfer', 1, bank, { toAccountId: other.cash._id }), { status: 404 });
  await assert.rejects(add('expense', 1, bank, { toAccountId: bank._id }), /toAccountId/);
  await assert.rejects(add('reversal', 1, bank), /direction/);
  await assert.rejects(add('expense', 0.001, bank), /amountPaise/);
  const foreign = await other.add('expense', 1, other.bank);
  await assert.rejects(add('refund', 1, bank, { linkedTransactionId: foreign._id }), { status: 404 });
});

test('the database refuses the same imported row twice', async () => {
  const { bank, cash, add } = await setup();
  await add('expense', 850, bank, { source: 'import', fingerprint: 'row-1' });
  await assert.rejects(add('expense', 850, bank, { source: 'import', fingerprint: 'row-1' }), { code: 11000 });
  await add('expense', 850, cash, { source: 'import', fingerprint: 'row-1' });
});
