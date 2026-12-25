/**
 * Opens one uploaded file in a separate thread with its own memory limit.
 * A damaged or hostile file can then stop only this thread, not Spark.
 */
const { parentPort, workerData } = require('node:worker_threads');
const { readImport } = require('./readImport');

readImport(workerData).then(
  (result) => parentPort.postMessage({ result }),
  // Only a code leaves the thread. The original message could quote the statement.
  (err) => parentPort.postMessage({ error: err.code || 'UNREADABLE', where: err.code ? undefined : String(err.stack).split('\n').filter((l) => /^\s+at /.test(l)).slice(0, 4).join('\n') })
);
