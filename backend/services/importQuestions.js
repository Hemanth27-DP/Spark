/**
 * Decides what still has to be asked about an imported row.
 * A row can be saved only when this returns nothing.
 */
const { KINDS } = require('../config/transactionKinds');
const { today, readableDate } = require('../utils/dates');
const { formatRupees } = require('../utils/money');

const KIND_NAMES = {
  income: 'income', expense: 'spending', transfer: 'a move between my accounts', refund: 'a refund', reversal: 'a reversed payment',
  interest: 'interest', investment: 'an investment', loan_payment: 'a loan payment', credit_card_payment: 'a credit card bill payment'
};

function dateQuestion({ extracted }) {
  if (extracted.dateOptions) return `Is ${extracted.dateText} ${extracted.dateOptions.map(readableDate).join(' or ')}?`;
  if (extracted.dateWithoutYear) return `Which year is ${extracted.dateText}? The file does not show it.`;
  return 'When did this happen? No date could be read.';
}

/** [{ code, text, mustEnter }]: mustEnter needs a value, the rest can be answered with "it is correct". */
function questionsFor(row) {
  const { fields, extracted, suggestion = extracted.suggestion, match } = row;
  const confirmed = new Set(row.confirmed);
  const questions = [];
  const ask = (code, text, extra) => { if (extra?.mustEnter || !confirmed.has(code)) questions.push({ code, text, ...extra }); };
  const move = KINDS[fields.kind]?.direction === 'move';

  if (!fields.amountPaise) ask('amount', `How much was it?${extracted.amountText ? ` The file says "${extracted.amountText}".` : ''}`, { mustEnter: true });
  if (!fields.transactionDate) ask('date', dateQuestion(row), { mustEnter: true });
  else if (fields.transactionDate > today()) ask('future', `Is ${readableDate(fields.transactionDate)} right? It is in the future.`);
  if (!fields.side) ask('side', 'Did you pay this money or receive it?', { mustEnter: true });
  if (fields.side && suggestion) {
    ask('kind', `${suggestion.why} Is it ${KIND_NAMES[suggestion.kind]}?`, { suggestedKind: suggestion.kind, toCash: suggestion.toCash });
  }
  if (move && !fields.otherAccountId) ask('otherAccount', fields.side === 'in' ? 'Which of your accounts did it come from?' : 'Which of your accounts did it go to?', { mustEnter: true });
  if (extracted.balanceCheck === 'mismatch') ask('balance', 'The balance on the statement does not fit this amount. Compare it with your file.');
  if (extracted.failed) ask('failed', 'The file says this payment did not succeed. Skip it unless the money really moved.');
  if (match?.type === 'duplicate') {
    ask(`duplicate:${match.transactionId || match.rowNumber}`, `This transaction may already exist (${match.why}). Do you want to skip it or review it?`, { duplicate: true });
  }
  if (match?.type === 'otherHalf') {
    ask(`otherHalf:${match.transactionId}`, `${formatRupees(fields.amountPaise)} ${fields.side === 'in' ? 'left' : 'entered'} ${match.accountName} on ${readableDate(match.date)}. Is this the same money moving between your accounts?`, { otherHalf: true });
  }
  return questions;
}

const statusFor = (row) => (questionsFor(row).length ? 'needs_review' : 'ready');

module.exports = { questionsFor, statusFor };
