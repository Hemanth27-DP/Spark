/**
 * Builds small, fictional statements for the tests.
 */
const XLSX = require('@e965/xlsx');

/** pages: [[ [x, y, 'text'], ... ]] -> a valid PDF with the words at those positions */
function makePdf(pages, size = 8) {
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>', '', '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
  const kids = pages.map((words) => {
    const stream = words.map(([x, y, text]) => `BT /F1 ${size} Tf ${x} ${y} Td (${text.replace(/[\\()]/g, '\\$&')}) Tj ET`).join('\n');
    objects.push(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents ${objects.length} 0 R >>`);
    return `${objects.length} 0 R`;
  });
  objects[1] = `<< /Type /Pages /Kids [${kids.join(' ')}] /Count ${kids.length} >>`;
  let pdf = '%PDF-1.4\n';
  const offsets = objects.map((body, i) => { const at = pdf.length; pdf += `${i + 1} 0 obj\n${body}\nendobj\n`; return at; });
  const start = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
  return Buffer.from(`${pdf}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${start}\n%%EOF`, 'latin1');
}

function makeExcel(rows, bookType = 'xlsx') {
  const sheet = XLSX.utils.aoa_to_sheet(rows, { cellDates: false });
  for (const cell of Object.values(sheet)) if (cell?.date) { cell.t = 'n'; cell.z = 'dd/mm/yyyy'; }
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, 'Statement');
  return XLSX.write(book, { type: 'buffer', bookType });
}

// The day number Excel stores for a date, with its date format
const excelDate = (iso) => ({ t: 'n', v: Date.parse(`${iso}T00:00:00Z`) / 86_400_000 + 25569, z: 'dd/mm/yyyy' });

const csv = (...lines) => lines.join('\n');

module.exports = { makePdf, makeExcel, excelDate, csv };
