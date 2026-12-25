/**
 * Import routes. All require auth, checked before any file is accepted.
 */
const express = require('express');
const multer = require('multer');
const c = require('../controllers/importController');
const { auth } = require('../middleware/auth');

const router = express.Router();

// Files stay in memory and are gone when the request ends. They never touch the disk.
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 1, fields: 5, fieldSize: 1024 * 1024 },
  defParamCharset: 'utf8'
}).single('file');

router.post('/imports', auth, upload, c.createImport);
router.get('/imports', auth, c.listImports);
router.get('/imports/:id', auth, c.getImport);
router.put('/imports/:id/rows', auth, c.changeRows);
router.put('/imports/:id/date-order', auth, c.answerDateOrder);
router.post('/imports/:id/save', auth, c.saveImport);
router.post('/imports/:id/rows/:rowId/join-transfer', auth, c.joinTransfer);
router.get('/imports/:id/rows/:rowId/originals', auth, c.getOriginals);
router.post('/imports/:id/balance', auth, c.chooseBalance);
router.delete('/imports/:id', auth, c.discardImport);

module.exports = router;
