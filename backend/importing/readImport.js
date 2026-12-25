/**
 * Recognises a file by its contents (never by its name) and extracts its transactions.
 */
const { readPdf } = require('./readers/pdf');
const { readSpreadsheet, decode } = require('./readers/spreadsheet');
const { readStatement } = require('./statement');
const { readPlainText } = require('./plainText');

const fail = (code) => Object.assign(new Error(code), { code });

function detectKind(bytes) {
  const start = bytes.subarray(0, 1024).toString('latin1');
  if (start.includes('%PDF-')) return 'pdf';
  if (start.startsWith('PK\x03\x04')) return 'zip';
  if (start.startsWith('\xd0\xcf\x11\xe0')) return 'xls';
  if (/^\x89PNG|^\xff\xd8\xff|^RIFF....WEBP|^GIF8|^BM/s.test(start) || /^....ftyp(heic|heix|mif1|avif)/s.test(start)) return 'image';
  if (/^\s*(<!doctype|<html|<table|<\?xml)/i.test(start.replace(/^\xef\xbb\xbf/, ''))) return 'html';
  const utf16 = start.startsWith('\xff\xfe');
  if (!utf16 && bytes.includes(0)) return 'unknown';
  return 'text';
}

async function readImport({ bytes, text, password, dateOrder }) {
  if (text != null) {
    // Copied from a spreadsheet, columns arrive separated by tabs
    const table = !text.includes('\t') ? null : readStatement([{ rows: text.split(/\r?\n/).map((l) => l.split('\t').map((c) => ({ text: c }))) }], { dateOrder });
    return { source: 'text', ...(table?.transactions.length ? table : readPlainText(text, { dateOrder })) };
  }

  const buffer = Buffer.from(bytes);
  const kind = detectKind(buffer);
  let file;
  if (kind === 'pdf') file = await readPdf(buffer, { password });
  // Several banks save a web page or a text file with the name .xls
  else if (kind === 'zip' || kind === 'xls' || kind === 'html') file = readSpreadsheet(buffer, { kind, password });
  else if (kind === 'text') file = readSpreadsheet(buffer, { kind });
  else if (kind === 'image') throw fail('IMAGE');
  else throw fail('UNSUPPORTED');
  if (file.scanned) throw fail('SCANNED');

  const table = readStatement(file.grids, { dateOrder });
  if (table.transactions.length || table.foundTable) return { source: file.source, ...table };
  return { source: file.source, ...readPlainText(kind === 'text' ? decode(buffer) : file.text, { dateOrder }) };
}

module.exports = { readImport, detectKind };
