/**
 * The one place that says what each kind of transaction means.
 *
 * direction: how the account balance moves
 *   in   = money enters the account      out = money leaves it
 *   move = from one of your accounts to another (one record, two accounts)
 *   null = depends on the case, so the record itself must say in or out
 *
 * report: which total it belongs to
 *   income / spending / investment, or null when it is neither earned nor spent.
 *   A refund or reversal lowers the total it is undoing.
 */
const KINDS = {
  income:              { direction: 'in',   report: 'income' },
  interest:            { direction: 'in',   report: 'income' },
  expense:             { direction: 'out',  report: 'spending' },
  loan_payment:        { direction: 'out',  report: 'spending' },
  investment:          { direction: 'out',  report: 'investment' },
  refund:              { direction: 'in',   report: 'spending' },
  reversal:            { direction: null,   report: 'reversal' },
  transfer:            { direction: 'move', report: null },
  credit_card_payment: { direction: 'move', report: null },
  adjustment:          { direction: null,   report: null }
};

module.exports = { KINDS };
