/**
 * Reads the text of a PDF and rebuilds its table.
 * A PDF stores only words and their positions, so columns are recovered by
 * comparing where each word sits with where the headings sit.
 */
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { createCanvas } = require('@napi-rs/canvas');
const { readHeading } = require('../columns');
const { parseAmount, findDate } = require('../values');

const MAX_PAGES = 200;
const MAX_SCANNED_PAGES = 15;
const root = path.dirname(require.resolve('pdfjs-dist/package.json'));
const asset = (name) => pathToFileURL(path.join(root, name)).href + '/';

const fail = (code) => Object.assign(new Error(code), { code });

async function openPdf(bytes, password) {
  const pdfjs = await import(pathToFileURL(path.join(root, 'legacy/build/pdf.mjs')).href);
  try {
    return await pdfjs.getDocument({
      data: new Uint8Array(bytes), password,
      isEvalSupported: false, enableXfa: false, disableFontFace: true, useSystemFonts: false, stopAtErrors: false,
      cMapUrl: asset('cmaps'), cMapPacked: true, standardFontDataUrl: asset('standard_fonts'), wasmUrl: asset('wasm'),
      verbosity: 0
    }).promise;
  } catch (err) {
    if (err?.name === 'PasswordException') throw fail(password ? 'WRONG_PASSWORD' : 'PASSWORD_NEEDED');
    throw fail('UNREADABLE');
  }
}

const toWords = (items) => items
  .filter((i) => i.str && i.str.trim() && Math.abs(i.transform[1]) < 0.01)
  .map((i) => ({ text: i.str.trim(), x0: i.transform[4], x1: i.transform[4] + i.width, y: i.transform[5], h: Math.abs(i.transform[3]) || i.height || 8 }));

/** Words on the same height become a line; words close together become one cell. */
function toLines(words, { wordGap = 0.5 } = {}) {
  const lines = [];
  for (const word of [...words].sort((a, b) => b.y - a.y || a.x0 - b.x0)) {
    const line = lines.at(-1);
    if (line && Math.abs(line.y - word.y) <= Math.min(line.h, word.h) * 0.45) line.cells.push(word);
    else lines.push({ y: word.y, h: word.h, cells: [word] });
  }
  for (const line of lines) {
    line.cells.sort((a, b) => a.x0 - b.x0);
    line.cells = line.cells.reduce((cells, word) => {
      const last = cells.at(-1);
      // An amount that touches the description still belongs to its own column
      const separateAmount = last && (word.rupee || last.rupee || (/^[\d,]+\.\d{2}$/.test(word.text) && !/^(₹|rs\.?|inr|[+-])$/i.test(last.text)));
      const gap = last ? word.x0 - last.x1 : Infinity;
      if (last && !separateAmount && gap < Math.max(word.h, last.h) * wordGap && gap > word.h * -0.25) {
        last.text += (gap > word.h * 0.08 ? ' ' : '') + word.text;
        last.x1 = Math.max(last.x1, word.x1);
        last.h = Math.max(last.h, word.h);
      } else cells.push({ ...word });
      return cells;
    }, []);
  }
  return lines;
}

/** Joins a heading printed over several lines: 'Withdrawal' above 'Amt.' */
function joinHeading(lines) {
  const columns = [];
  for (const cell of lines.flatMap((line, row) => line.cells.map((c) => ({ ...c, row })))) {
    const column = columns.find((c) => c.row !== cell.row && cell.x0 < c.x1 && cell.x1 > c.x0);
    if (column) {
      column.text += ' ' + cell.text;
      column.row = cell.row;
      column.x0 = Math.min(column.x0, cell.x0);
      column.x1 = Math.max(column.x1, cell.x1);
    } else columns.push({ text: cell.text, x0: cell.x0, x1: cell.x1, row: cell.row });
  }
  return columns.sort((a, b) => a.x0 - b.x0);
}

function findHeading(lines, start) {
  let best = null;
  for (let size = 1; size <= 3 && start + size <= lines.length; size++) {
    const part = lines.slice(start, start + size);
    const last = part.at(-1);
    if (size > 1 && (last.cells.some((c) => /\d/.test(c.text)) || part.at(-2).y - last.y > last.h * 2.2)) break;
    const columns = joinHeading(part);
    const map = readHeading(columns.map((c) => c.text));
    const count = map ? Object.keys(map).length : 0;
    if (count && (!best || count > best.count)) best = { columns, map, count, size };
  }
  return best;
}

function placeCell(cell, { columns, map }) {
  const at = (names) => names.filter((n) => n in map).map((n) => map[n]);
  const money = at(['debit', 'credit', 'amount', 'balance']);
  const dates = at(['date', 'valueDate']);
  const all = columns.map((_, i) => i);
  const text = cell.text;

  let allowed;
  if (/^(dr|cr|debit|credit)\.?$/i.test(text) && 'type' in map) return map.type;
  if (/^(dr|cr)\.?$/i.test(text)) allowed = money;
  else if (parseAmount(text) && /[.,₹]|rs/i.test(text)) allowed = money;
  else if (!parseAmount(text) && findDate(text)?.index === 0 && text.length <= 24) allowed = dates;
  else if (!parseAmount(text)) allowed = all.filter((i) => !money.includes(i));
  else allowed = all;
  if (!allowed.length) allowed = all;

  const distance = (i) => {
    const c = columns[i];
    return Math.min(Math.abs(cell.x0 - c.x0), Math.abs(cell.x1 - c.x1), Math.abs((cell.x0 + cell.x1) / 2 - (c.x0 + c.x1) / 2));
  };
  return allowed.reduce((best, i) => (distance(i) < distance(best) ? i : best), allowed[0]);
}

/** Some PDFs glue the amount to the description before it. The right edge shows where it belongs. */
function splitGluedAmount(cell, { columns, map }) {
  const match = /^(.*[^\s\d,.])\s+([\d,]+\.\d{2})$/.exec(cell.text);
  if (!match) return [cell];
  const aligned = ['debit', 'credit', 'amount', 'balance'].some((name) => name in map && Math.abs(columns[map[name]].x1 - cell.x1) < cell.h);
  if (!aligned) return [cell];
  const start = cell.x1 - ((cell.x1 - cell.x0) * match[2].length) / cell.text.length;
  return [{ ...cell, text: match[1], x1: start }, { ...cell, text: match[2], x0: start }];
}

function toGrid(pages) {
  const rows = [];
  let heading = null;
  for (const lines of pages) {
    for (let i = 0; i < lines.length; i++) {
      const above = lines[i - 1];
      if (!above || above.y - lines[i].y > lines[i].h * 2.2) rows.push([]);
      const found = findHeading(lines, i);
      if (found) {
        heading = found;
        rows.push(found.columns.map((c) => ({ text: c.text })));
        i += found.size - 1;
        continue;
      }
      if (!heading) { rows.push(lines[i].cells.map((c) => ({ text: c.text }))); continue; }
      const row = heading.columns.map(() => ({ text: '' }));
      for (const cell of lines[i].cells.flatMap((c) => splitGluedAmount(c, heading))) {
        const target = row[placeCell(cell, heading)];
        target.text = (target.text + ' ' + cell.text).trim();
      }
      rows.push(row);
    }
  }
  return { rows };
}

async function readPdf(bytes, { password } = {}) {
  const pdf = await openPdf(bytes, password);
  try {
    if (pdf.numPages > MAX_PAGES) throw fail('TOO_LONG');
    const pages = [];
    for (let n = 1; n <= pdf.numPages; n++) {
      const page = await pdf.getPage(n);
      pages.push(toLines(toWords((await page.getTextContent()).items)));
      page.cleanup();
    }
    const text = pages.flat().map((l) => l.cells.map((c) => c.text).join('  ')).join('\n');
    return { source: 'pdf', grids: [toGrid(pages)], text, scanned: text.replace(/\s/g, '').length < 20 * pdf.numPages };
  } finally {
    await pdf.loadingTask.destroy();
  }
}

/** Draws the pages of a scanned PDF so their text can be recognised. */
async function drawPages(bytes, { password } = {}) {
  const pdf = await openPdf(bytes, password);
  try {
    if (pdf.numPages > MAX_SCANNED_PAGES) throw fail('SCAN_TOO_LONG');
    const canvases = [];
    for (let n = 1; n <= pdf.numPages; n++) {
      const page = await pdf.getPage(n);
      const { width, height } = page.getViewport({ scale: 1 });
      const scale = Math.min(1700 / width, 3400 / height); // about 200 dots per inch on A4
      const viewport = page.getViewport({ scale });
      const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
      await page.render({ canvasContext: canvas.getContext('2d'), canvas, viewport }).promise;
      canvases.push(canvas);
      page.cleanup();
    }
    return canvases;
  } finally {
    await pdf.loadingTask.destroy();
  }
}

module.exports = { readPdf, drawPages, toLines, toGrid };
