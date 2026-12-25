/**
 * Reads the words in a picture on this computer, with Tesseract. Nothing is sent to an outside service.
 */
const path = require('node:path');
const { createCanvas, loadImage } = require('@napi-rs/canvas');
const { createWorker } = require('tesseract.js');
const { findRupee } = require('./rupeeSign');

const MAX_PIXELS = 40_000_000;
const MAX_SIDE = 12_000;
const GOOD_WIDTH = 1000; // small pictures are enlarged to about this width, which reads better
const LANGUAGE_DATA = path.join(path.dirname(require.resolve('@tesseract.js-data/eng/package.json')), '4.0.0_best_int');

const fail = (code) => Object.assign(new Error(code), { code });

/** Width and height from the file header, so a hostile picture is refused before it is unpacked. */
function imageSize(bytes) {
  const latin = (from, to) => bytes.subarray(from, to).toString('latin1');
  if (latin(1, 4) === 'PNG' && bytes.length > 24) return [bytes.readUInt32BE(16), bytes.readUInt32BE(20)];
  if (bytes[0] === 0xff && bytes[1] === 0xd8) {
    for (let i = 2; i + 9 < bytes.length;) {
      if (bytes[i] !== 0xff) { i++; continue; }
      const marker = bytes[i + 1];
      if (marker === 0xff) { i++; continue; }
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) return [bytes.readUInt16BE(i + 7), bytes.readUInt16BE(i + 5)];
      i += marker >= 0xd0 && marker <= 0xd9 ? 2 : 2 + bytes.readUInt16BE(i + 2);
    }
  }
  if (latin(0, 4) === 'RIFF' && latin(8, 12) === 'WEBP' && bytes.length > 30) {
    const type = latin(12, 16);
    if (type === 'VP8 ') return [bytes.readUInt16LE(26) & 0x3fff, bytes.readUInt16LE(28) & 0x3fff];
    if (type === 'VP8X') return [bytes.readUIntLE(24, 3) + 1, bytes.readUIntLE(27, 3) + 1];
    if (type === 'VP8L') { const bits = bytes.readUInt32LE(21); return [(bits & 0x3fff) + 1, ((bits >> 14) & 0x3fff) + 1]; }
  }
  return null;
}

async function decode(bytes) {
  const size = imageSize(bytes);
  if (!size) throw fail('IMAGE_TYPE');
  if (size[0] * size[1] > MAX_PIXELS || Math.max(...size) > MAX_SIDE) throw fail('IMAGE_TOO_LARGE');
  try {
    const image = await loadImage(bytes);
    const scale = Math.min(3, Math.max(1, GOOD_WIDTH / image.width));
    const canvas = createCanvas(Math.round(image.width * scale), Math.round(image.height * scale));
    canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas;
  } catch {
    throw fail('UNREADABLE');
  }
}

/** Grey, with dark text on a light background (dark-mode screenshots are inverted). */
function simplify(canvas) {
  const context = canvas.getContext('2d');
  const picture = context.getImageData(0, 0, canvas.width, canvas.height);
  const { data } = picture;
  let sum = 0;
  for (let i = 0; i < data.length; i += 4) {
    const grey = Math.round(0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]);
    data[i] = data[i + 1] = data[i + 2] = grey;
    data[i + 3] = 255;
    sum += grey;
  }
  if (sum / (data.length / 4) < 110) for (let i = 0; i < data.length; i += 4) data[i] = data[i + 1] = data[i + 2] = 255 - data[i];
  context.putImageData(picture, 0, 0);
  return { data, width: canvas.width, height: canvas.height };
}

/** Reads only the digits after a ₹, at the size the recogniser is best at. */
async function readDigits(worker, canvas, box) {
  const width = box.x1 - box.x0 + 6;
  const height = box.y1 - box.y0;
  const scale = 40 / height;
  const crop = createCanvas(Math.ceil(width * scale) + 40, 80);
  const context = crop.getContext('2d');
  context.fillStyle = '#fff';
  context.fillRect(0, 0, crop.width, crop.height);
  context.drawImage(canvas, box.x0, box.y0, width, height, 20, 20, width * scale, 40);
  const { data } = await worker.recognize(crop.toBuffer('image/png'));
  return data.text.replace(/\s/g, '');
}

const NUMBER_ONLY = /^\d{1,3}(?:,\d{2,3})*(?:\.\d{1,2})?$|^\d+(?:\.\d{1,2})?$/;
const digitsIn = (text) => text.replace(/\D/g, '').length;
const signBefore = (text) => (/^\W{0,2}\+/.test(text) ? 'in' : /^\W?[-−–]/.test(text) ? 'out' : null);

/**
 * Returns the words of each picture with their positions, in the same shape the PDF reader uses
 * (y grows upwards). An amount written with ₹ also gets:
 *   rupee: true, amount: '2,500.50' or null when the digits could not be read for certain
 */
async function readWords(canvases) {
  const worker = await createWorker('eng', 1, { langPath: LANGUAGE_DATA, cacheMethod: 'none', logger: () => {}, errorHandler: () => {} });
  try {
    const pages = [];
    for (const canvas of canvases) {
      const picture = simplify(canvas);
      // 11 = find words anywhere on the page
      await worker.setParameters({ tessedit_pageseg_mode: '11', tessedit_char_whitelist: '', user_defined_dpi: '300' });
      const { data } = await worker.recognize(canvas.toBuffer('image/png'), {}, { blocks: true, text: false });
      const words = (data.blocks || []).flatMap((b) => b.paragraphs).flatMap((p) => p.lines).flatMap((l) => l.words)
        .filter((w) => w.text.trim());

      // 7 = one line of text
      await worker.setParameters({ tessedit_pageseg_mode: '7', tessedit_char_whitelist: '0123456789,.' });
      const page = [];
      for (const word of words) {
        const text = word.text.trim();
        const { x0, x1, y0, y1 } = word.bbox;
        const found = text.length <= 16 ? findRupee(picture, word.bbox) : null;
        if (!found && word.confidence <= 20) continue;
        const read = { text, x0, x1, y: canvas.height - y1, h: y1 - y0 };
        if (found) {
          const digits = await readDigits(worker, canvas, found.box);
          read.rupee = true;
          read.sign = signBefore(text);
          // Two independent checks must agree: the digits read, and the shapes counted
          read.amount = NUMBER_ONLY.test(digits) && digitsIn(digits) === found.digits ? digits : null;
        }
        if (read.rupee && !read.amount && !/\d/.test(text)) delete read.rupee; // a letter that only looked like ₹
        page.push(read);
      }
      pages.push(page);
    }
    return pages;
  } finally {
    await worker.terminate();
  }
}

module.exports = { decode, readWords, imageSize };
