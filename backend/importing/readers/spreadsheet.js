/**
 * Reads .xlsx, .xls and CSV files. Only stored values are read: formulas and macros never run.
 */
const XLSX = require('@e965/xlsx');
const { isCalendarDate } = require('../../utils/dates');

const MAX_ROWS = 20000;
const MAX_COLUMNS = 60;
const pad = (n) => String(n).padStart(2, '0');
const fail = (code) => Object.assign(new Error(code), { code });

function readCell(cell, date1904) {
  if (!cell || cell.v == null || cell.t === 'e') return { text: '' };
  const text = String(cell.w ?? cell.v).trim();
  if (cell.t !== 'n') return { text };
  if (cell.z && XLSX.SSF.is_date(cell.z)) {
    const d = XLSX.SSF.parse_date_code(cell.v, { date1904 });
    const date = d && `${d.y}-${pad(d.m)}-${pad(d.d)}`;
    if (isCalendarDate(date)) return { text: `${date}${d.H || d.M ? ` ${pad(d.H)}:${pad(d.M)}` : ''}`, date };
  }
  // Long numbers such as UTRs must keep every digit, not become 5.3E+11
  if (Number.isSafeInteger(cell.v) && Math.abs(cell.v) >= 1e9) return { text: String(cell.v), value: cell.v };
  return { text, value: cell.v };
}

function checkZip(bytes) {
  // Adds up the unpacked sizes a zip declares, to refuse files made to exhaust memory
  let total = 0;
  for (let i = bytes.indexOf('PK\x01\x02', 0, 'latin1'); i >= 0; i = bytes.indexOf('PK\x01\x02', i + 4, 'latin1')) {
    if (i + 28 <= bytes.length) total += bytes.readUInt32LE(i + 24);
  }
  if (total > 150 * 1024 * 1024) throw fail('TOO_LONG');
}

function readSpreadsheet(bytes, { kind, password } = {}) {
  if (kind === 'zip') checkZip(bytes);
  let book;
  try {
    book = kind === 'text'
      // raw keeps CSV cells as typed, so 05/11/2025 is not turned into an American date
      ? XLSX.read(decode(bytes), { type: 'string', raw: true, dense: true })
      : XLSX.read(bytes, { type: 'buffer', cellNF: true, cellHTML: false, cellFormula: false, dense: true, raw: true, sheetRows: MAX_ROWS + 1, password });
  } catch (err) {
    if (/password|encrypt/i.test(err.message)) throw fail(password ? 'WRONG_PASSWORD' : 'EXCEL_PASSWORD');
    throw fail('UNREADABLE');
  }
  const date1904 = Boolean(book.Workbook?.WBProps?.date1904);
  const grids = book.SheetNames.map((name) => {
    const data = book.Sheets[name]['!data'] || [];
    if (data.length > MAX_ROWS) throw fail('TOO_LONG');
    return { rows: Array.from(data, (row) => Array.from((row || []).slice(0, MAX_COLUMNS), (cell) => readCell(cell, date1904))) };
  });
  const text = grids.flatMap((g) => g.rows).map((r) => r.map((c) => c.text).filter(Boolean).join('  ')).join('\n');
  return { source: kind === 'text' ? 'csv' : 'excel', grids, text };
}

function decode(bytes) {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
  return new TextDecoder('utf-8').decode(bytes);
}

module.exports = { readSpreadsheet, decode };
