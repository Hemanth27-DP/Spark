/**
 * The safe way into the readers: one file at a time per slot, with a time and memory limit.
 * Files are held in memory only. Nothing is written to disk and nothing leaves this computer.
 */
const path = require('node:path');
const { Worker } = require('node:worker_threads');
const { AppError } = require('../utils/errors');

const TIME_LIMIT_MS = 60_000;
const MAX_WORKERS = 2;
const MAX_WAITING = 10;

const MESSAGES = {
  PASSWORD_NEEDED: [422, 'This file is locked. Enter its password to open it.'],
  WRONG_PASSWORD: [422, 'That password did not open the file. Check it and try again.'],
  EXCEL_PASSWORD: [422, 'This Excel file is locked. Open it in Excel, save a copy without a password, and upload the copy.'],
  UNREADABLE: [422, 'This file could not be read. It may be damaged. Try downloading it again.'],
  UNSUPPORTED: [415, 'This type of file is not supported. Use a PDF, Excel or CSV file.'],
  IMAGE: [415, 'Photos and screenshots are not supported yet. Use a PDF, Excel or CSV file, or paste the text.'],
  SCANNED: [422, 'This PDF is a scanned picture with no readable text. Download the original statement from your bank instead.'],
  TOO_LONG: [413, 'This file is too large to read at once. Split it into shorter periods.'],
  TIMEOUT: [422, 'This file took too long to read. Try a shorter period.']
};

function toAppError(code) {
  const [status, message] = MESSAGES[code] || MESSAGES.UNREADABLE;
  return Object.assign(new AppError(status, message), { code });
}

let running = 0;
const waiting = [];

async function takeSlot() {
  if (running < MAX_WORKERS) { running++; return; }
  if (waiting.length >= MAX_WAITING) throw new AppError(503, 'Spark is busy reading other files. Try again in a minute.');
  await new Promise((resolve) => waiting.push(resolve));
}

function freeSlot() {
  const next = waiting.shift();
  if (next) next();
  else running--;
}

async function extract(input) {
  await takeSlot();
  try {
    return await new Promise((resolve, reject) => {
      const worker = new Worker(path.join(__dirname, 'worker.js'), {
        workerData: input,
        resourceLimits: { maxOldGenerationSizeMb: 512 },
        env: {}, // the reader has no use for the database address or the login secret
        stdout: true, stderr: true
      });
      const timer = setTimeout(() => finish(reject, toAppError('TIMEOUT')), TIME_LIMIT_MS);
      const finish = (settle, value) => { clearTimeout(timer); worker.terminate(); settle(value); };
      worker.once('message', ({ result, error, where }) => {
        if (where) console.error(`Import reader failed\n${where}`);
        if (error) finish(reject, toAppError(error));
        else finish(resolve, result);
      });
      worker.once('error', () => finish(reject, toAppError('UNREADABLE')));
      worker.once('exit', () => finish(reject, toAppError('UNREADABLE')));
    });
  } finally {
    freeSlot();
  }
}

module.exports = { extract };
