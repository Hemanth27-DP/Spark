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

const NAMED_KINDS = ['income', 'expense', 'loan_payment', 'investment'];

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

  // First, because skipping a repeat makes every other question pointless
  if (match?.type === 'duplicate') {
    ask(`duplicate:${match.transactionId || match.rowNumber}`, `This transaction may already exist (${match.why}). Do you want to skip it or review it?`, { duplicate: true });
  }
  if (!fields.amountPaise) ask('amount', `How much was it?${extracted.fromPicture ? ' The amount in the picture could not be read for certain.' : extracted.amountText ? ` The file says "${extracted.amountText}".` : ''}`, { mustEnter: true });
  if (!fields.transactionDate) ask('date', dateQuestion(row), { mustEnter: true });
  else if (fields.transactionDate > today()) ask('future', `Is ${readableDate(fields.transactionDate)} right? It is in the future.`);
  if (!fields.side) ask('side', 'Did you pay this money or receive it?', { mustEnter: true });
  if (extracted.fromPicture && fields.amountPaise && fields.transactionDate && fields.side) {
    const who = fields.counterparty ? `${fields.side === 'in' ? ' from' : ' to'} ${fields.counterparty}` : '';
    ask('picture', `Is ${formatRupees(fields.amountPaise)}${who} on ${readableDate(fields.transactionDate)} right? Compare it with your picture.`);
  }
  if (!fields.counterparty && NAMED_KINDS.includes(fields.kind) && (extracted.fromPicture || fields.upiId)) {
    ask('person', fields.side === 'in' ? `Who sent you this money${fields.upiId ? ` (${fields.upiId})` : ''}?` : `Who did you pay${fields.upiId ? ` (${fields.upiId})` : ''}?`);
  }
  if (row.personMatch && !fields.personId) {
    const known = row.personMatch.known.length ? ` (${row.personMatch.known.join(', ')})` : '';
    const here = fields.upiId ? ` paid through ${fields.upiId}` : '';
    ask(`samePerson:${row.personMatch.personId}`, `You already know ${row.personMatch.name}${known}. Is this${here} the same one?`, { samePerson: true });
  }
  if (fields.side && suggestion) {
    ask('kind', `${suggestion.why} Is it ${KIND_NAMES[suggestion.kind]}?`, { suggestedKind: suggestion.kind, toCash: suggestion.toCash });
  }
  if (move && !fields.otherAccountId) ask('otherAccount', fields.side === 'in' ? 'Which of your accounts did it come from?' : 'Which of your accounts did it go to?', { mustEnter: true });
  if (extracted.balanceCheck === 'mismatch') ask('balance', 'The balance on the statement does not fit this amount. Compare it with your file.');
  if (extracted.failed) ask('failed', 'The file says this payment did not succeed. Skip it unless the money really moved.');
  if (match?.type === 'otherHalf') {
    ask(`otherHalf:${match.transactionId}`, `${formatRupees(fields.amountPaise)} ${fields.side === 'in' ? 'left' : 'entered'} ${match.accountName} on ${readableDate(match.date)}. Is this the same money moving between your accounts?`, { otherHalf: true });
  }
  return questions;
}

const statusFor = (row) => (questionsFor(row).length ? 'needs_review' : 'ready');

module.exports = { questionsFor, statusFor };
