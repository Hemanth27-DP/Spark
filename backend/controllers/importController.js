/**
 * Import endpoints: read the request, call the service, shape the answer.
 */
const importService = require('../services/importService');
const { parseUpload, parseChange, parseRowIds } = require('../validators/importValidator');
const { toRupees } = require('../utils/money');
const { AppError, asyncHandler } = require('../utils/errors');

const rupees = (paise) => (paise == null ? null : toRupees(paise));

function presentRow(row) {
  const { fields, extracted } = row;
  return {
    _id: row._id,
    number: row.rowNumber,
    status: row.status,
    date: fields.transactionDate || null,
    time: fields.transactionTime || null,
    dateChoices: extracted.dateOptions || null,
    dateWithoutYear: extracted.dateWithoutYear || null,
    amount: rupees(fields.amountPaise),
    side: fields.side || null,
    kind: fields.kind,
    counterparty: fields.counterparty || '',
    upiId: fields.upiId || '',
    reference: fields.reference || '',
    paymentMethod: fields.paymentMethod || '',
    category: fields.category || '',
    subcategory: fields.subcategory || '',
    notes: fields.notes || '',
    otherAccountId: fields.otherAccountId || null,
    linkedTransactionId: fields.linkedTransactionId || null,
    remembered: row.remembered || null,
    remember: Boolean(row.remember),
    personId: fields.personId || null,
    personMatch: row.personMatch || null,
    narration: extracted.narration,
    balance: rupees(extracted.balancePaise),
    match: row.match?.date ? { date: row.match.date, name: row.match.name || '' } : null,
    // How much the reading can be trusted, and why
    confidence: extracted.balanceCheck === 'matches' ? 'proven' : extracted.balanceCheck === 'mismatch' ? 'low' : extracted.fromPicture ? 'picture' : 'read',
    questions: ['needs_review', 'ready'].includes(row.status) ? importService.questionsFor(row) : []
  };
}

const presentSession = (s) => ({
  _id: s._id, fileName: s.fileName, source: s.source, accountId: s.accountId, uploadedAt: s.createdAt,
  detected: s.detected, notUnderstood: s.notUnderstood, dateQuestion: s.dateQuestion, discarded: Boolean(s.discardedAt)
});

const presentBalance = (b) => b && {
  now: rupees(b.nowPaise), before: rupees(b.beforePaise), finished: b.finished,
  statement: b.statement && { date: b.statement.date, balance: rupees(b.statement.balancePaise), shown: rupees(b.statement.shownPaise) }
};

async function sendImport(req, res, id, extra = {}, status = 200) {
  const { session, account, rows, counts, earlier, balance } = await importService.get(req.userId, id);
  res.status(status).json({
    success: true,
    data: {
      import: { ...presentSession(session), accountName: account.name, counts },
      rows: rows.map(presentRow),
      earlierUpload: earlier && { uploadedAt: earlier.createdAt },
      balance: presentBalance(balance),
      ...extra
    }
  });
}

const createImport = asyncHandler(async (req, res) => {
  const session = await importService.create(req.userId, parseUpload(req));
  await sendImport(req, res, session._id, {}, 201);
});

const listImports = asyncHandler(async (req, res) => {
  const imports = await importService.list(req.userId);
  res.json({ success: true, data: { imports: imports.map((i) => ({ ...presentSession(i), counts: i.counts })) } });
});

const getImport = asyncHandler((req, res) => sendImport(req, res, req.params.id));

const changeRows = asyncHandler(async (req, res) => {
  await importService.changeRows(req.userId, req.params.id, parseChange(req.body));
  await sendImport(req, res, req.params.id);
});

const answerDateOrder = asyncHandler(async (req, res) => {
  const { order } = req.body || {};
  if (order !== 'dmy' && order !== 'mdy') throw new AppError(400, 'Choose which date is right');
  await importService.answerDateOrder(req.userId, req.params.id, order);
  await sendImport(req, res, req.params.id);
});

const saveImport = asyncHandler(async (req, res) => {
  const rowIds = req.body?.rowIds === undefined ? undefined : parseRowIds(req.body.rowIds);
  const result = await importService.save(req.userId, req.params.id, rowIds);
  await sendImport(req, res, req.params.id, result);
});

const joinTransfer = asyncHandler(async (req, res) => {
  await importService.joinTransfer(req.userId, req.params.id, req.params.rowId);
  await sendImport(req, res, req.params.id);
});

const chooseBalance = asyncHandler(async (req, res) => {
  const { choice } = req.body || {};
  if (choice !== 'before' && choice !== 'statement') throw new AppError(400, 'Choose which balance is right');
  await importService.chooseBalance(req.userId, req.params.id, choice);
  await sendImport(req, res, req.params.id);
});

const getOriginals = asyncHandler(async (req, res) => {
  const found = await importService.findOriginals(req.userId, req.params.id, req.params.rowId);
  res.json({
    success: true,
    data: { transactions: found.map((t) => ({ _id: t._id, date: t.transactionDate, amount: rupees(t.amountPaise), counterparty: t.counterparty, category: t.category })) }
  });
});

const discardImport = asyncHandler(async (req, res) => {
  await importService.discard(req.userId, req.params.id);
  res.json({ success: true, message: 'The unsaved transactions were thrown away' });
});

module.exports = { createImport, listImports, getImport, changeRows, answerDateOrder, saveImport, joinTransfer, chooseBalance, getOriginals, discardImport };
