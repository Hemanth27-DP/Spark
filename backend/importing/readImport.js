/**
 * Recognises a file by its contents (never by its name) and extracts its transactions.
 */
const { readPdf, drawPages, toLines, toGrid } = require('./readers/pdf');
const { readSpreadsheet, decode } = require('./readers/spreadsheet');
const { decode: decodeImage, readWords } = require('./readers/image');
const { readScreenshot } = require('./screenshot');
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

/** Pictures: a photographed or scanned table first, otherwise a payment screenshot. */
async function readPictures(canvases, source, options) {
  // Letters in a picture are measured without the space around them, so gaps look wider
  const pages = (await readWords(canvases)).map((words) => toLines(words, { wordGap: 0.9 }));
  const table = readStatement([toGrid(pages)], options);
  if (table.transactions.length) {
    return { source, ...table, transactions: table.transactions.map((t) => ({ ...t, fromPicture: true })) };
  }
  const transactions = pages.flatMap((lines) => readScreenshot(lines, options).transactions);
  const unclear = transactions.find((t) => t.dateOptions);
  return {
    source, transactions, notUnderstood: [], newestFirst: null, foundTable: false, dateOrder: options.dateOrder || null,
    dateQuestion: unclear ? { text: unclear.dateText, dayFirst: unclear.dateOptions[0], monthFirst: unclear.dateOptions[1] } : null
  };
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
  else if (kind === 'image') return readPictures([await decodeImage(buffer)], 'image', { dateOrder });
  else throw fail('UNSUPPORTED');
  if (file.scanned) return readPictures(await drawPages(buffer, { password }), 'pdf', { dateOrder });

  const table = readStatement(file.grids, { dateOrder });
  if (table.transactions.length || table.foundTable) return { source: file.source, ...table };
  return { source: file.source, ...readPlainText(kind === 'text' ? decode(buffer) : file.text, { dateOrder }) };
}

module.exports = { readImport, detectKind };
