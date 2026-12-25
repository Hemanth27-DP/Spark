/**
 * Picks out what a bank's description literally contains: a name, a UPI ID,
 * a reference number and how it was paid. Never adds anything that is not there.
 */
const UPI_ID = /(?<![\w.@-])([a-z0-9][a-z0-9._-]{1,}@[a-z][a-z0-9]{1,})(?![\w@]|\.[a-z])/i;
const BANK_REFERENCE = /\b([A-Z]{4}[A-Z0-9]?\d{10,18})\b/;
const UPI_REFERENCE = /(?<!\d)(\d{12})(?!\d)/;

// Words banks add around a name. They are never the name itself.
const NOISE = new RegExp('^(' + [
  'upi', 'imps', 'neft', 'rtgs', 'ach', 'nach', 'ecs', 'pos', 'atm', 'atw', 'nwd', 'eaw', 'vps', 'ecom', 'mmt', 'bil', 'billpay', 'onl', 'inft',
  'p2a', 'p2m', 'p2p', 'p2pm', 'dr', 'cr', 'd', 'c', 'debit', 'credit', 'debited', 'credited', 'by', 'to', 'from', 'transfer', 'trf', 'tfr', 'payment', 'pay', 'paid',
  'ref', 'no', 'txn', 'inb', 'ib', 'mb', 'net', 'netbanking', 'na', 'null', 'using', 'via', 'sent', 'received', 'collect', 'intent', 'mandate',
  'hdfc', 'icici', 'sbi', 'sbin', 'axis', 'utib', 'kotak', 'kkbk', 'yes', 'yesb', 'ybl', 'paytm', 'pytm', 'phonepe', 'gpay', 'google pay', 'bhim',
  'idfc', 'idfb', 'indusind', 'indb', 'pnb', 'punb', 'canara', 'cnrb', 'bob', 'barb', 'union', 'ubin', 'federal', 'fdrl', 'icic', 'airp', 'utr', 'rrn',
  '(\\w+ )*bank( of \\w+)?( ltd| limited)?', 'state bank of india', 'cash( withdrawal| deposit)?', 'wdl', 'dep( tfr)?', 'wdl tfr',
  'interest', 'int', 'pd', 'charges?', 'chgs?', 'fee', 'gst', 'sms', 'emi', 'loan', 'refund', 'reversal', 'salary', 'transaction', 'statement', 'autopay', 'self'
].join('|') + ')$', 'i');

const looksLikeName = (part) => {
  const letters = part.replace(/[^\p{L}]/gu, '').length;
  return letters >= 3 && letters >= part.replace(/\s/g, '').length * 0.6 && part.length <= 60 && !part.includes('@') &&
    !NOISE.test(part) && !part.split(' ').every((word) => NOISE.test(word)) && !/^[A-Z]{4}0[A-Z0-9]{0,6}$/i.test(part) && !/^x{2,}/i.test(part);
};

const NAME_END = '(?=\\s+(?:on|via|ref|upi|using|dated|for|rs\\.?|inr|debit|credit|transaction|txn|utr|paid|at)\\b|\\s*[₹|(;,]|\\.\\s|\\.?$)';
const NAME_PHRASES = [
  `\\b(?:paid|sent|gave|transfer(?:red)?|money sent|payment)\\b[^;]{0,40}?\\bto\\s*:?\\s+(?:vpa\\s+)?(.+?)${NAME_END}`,
  `\\b(?:received|got|payment|credited)\\b[^;]{0,40}?\\bfrom\\s*:?\\s+(?:vpa\\s+)?(.+?)${NAME_END}`,
  ';\\s*(.+?)\\s+credited\\b'
].map((pattern) => new RegExp(pattern, 'i'));

// 'INTEREST PAID TILL 31-MAR-2025' is from the bank itself: there is no name in it
const FROM_BANK = /^(credit )?int(erest)?\b/i;

function findName(text) {
  if (FROM_BANK.test(text)) return '';
  for (const phrase of NAME_PHRASES) {
    const name = phrase.exec(text)?.[1].trim();
    if (name && looksLikeName(name)) return name;
  }
  // Codes joined by / - * or |, as in UPI/DR/5321.../RAHUL K/HDFC
  if (!/[/|*]|-\S|\S-/.test(text)) return '';
  const parts = text.split(/\s*[/|*]\s*|\s*-\s*/).map((part) => part.replace(/\s+/g, ' ').trim());
  return parts.length < 3 ? '' : parts.find((part) => looksLikeName(part) && part.split(' ').length <= 5) || '';
}

function findMethod(text) {
  if (/\b(upi|vpa|bhim|gpay|phonepe|google pay)\b/i.test(text) || UPI_ID.test(text)) return 'upi';
  if (/\b(atm|atw|nwd|pos|vps|debit card|ecom)\b/i.test(text)) return 'debit_card';
  if (/\b(neft|imps|rtgs|ach|nach|inb|net ?banking)\b/i.test(text)) return 'bank_transfer';
  return null;
}

function findUpiId(text) {
  const id = (UPI_ID.exec(text) || [])[1];
  if (!id) return '';
  // 'UPI-RAHUL-rahul@okaxis-...' uses hyphens as separators, but '98765-2@ybl' is one ID
  const parts = id.split('-');
  const shared = (text.match(/-/g) || []).length >= 3 && parts.length > 1 && !/^\d{1,2}@/.test(parts.at(-1));
  return (shared ? parts.at(-1) : id).toLowerCase();
}

function readNarration(narration) {
  // Statements wrap long descriptions, which can split words and numbers
  const text = String(narration || '').replace(/\s+/g, ' ').trim();
  const reference = UPI_REFERENCE.exec(text) || BANK_REFERENCE.exec(text);
  return {
    name: findName(text),
    upiId: findUpiId(text),
    reference: reference ? reference[1] : '',
    paymentMethod: findMethod(text)
  };
}

/**
 * Some rows are not simply spent or earned. This spots the wording and says why,
 * so the user can be asked. It is a suggestion and is never saved without a yes.
 */
const SPECIAL = [
  { kind: 'transfer', direction: 'out', pattern: /\b(atm|atw|nwd|cash wdl|cash withdrawal)\b/i, toCash: true, why: 'It looks like cash taken from an ATM. Money moved to your wallet is not spent yet.' },
  { kind: 'reversal', pattern: /\b(reversal|reversed|rev|rvsl|chargeback)\b/i, why: 'The description says a payment was reversed.' },
  { kind: 'refund', direction: 'in', pattern: /\b(refund|refunded)\b/i, why: 'The description says this is a refund.' },
  { kind: 'interest', direction: 'in', pattern: /\b(int(erest)?[ .]*(pd|paid|credit(ed)?|cr)|credit interest|interest)\b/i, why: 'The description says this is interest.' },
  { kind: 'credit_card_payment', direction: 'out', pattern: /\b(credit card|cc|card) ?(bill|payment|pymt|pmt)\b|\bcred(club)?\b|\bbillpay.*card\b/i, why: 'It looks like a credit card bill. The purchases on the card are the spending, not the bill.' },
  { kind: 'investment', direction: 'out', pattern: /\b(mutual fund|sip|zerodha|groww|upstox|nps|ppf|indian clearing corp|bse star)\b/i, why: 'It looks like an investment.' },
  { kind: 'loan_payment', direction: 'out', pattern: /\b(emi|loan)\b/i, why: 'It looks like a loan payment.' },
  { kind: 'transfer', pattern: /\b(self|own (account|a\/?c)|sweep)\b/i, why: 'It looks like a move between your own accounts.' }
];

function suggestKind(narration, direction) {
  const found = SPECIAL.find((s) => (!s.direction || s.direction === direction) && s.pattern.test(narration || ''));
  return found ? { kind: found.kind, why: found.why, toCash: Boolean(found.toCash) } : null;
}

module.exports = { readNarration, suggestKind, UPI_ID };
