/**
 * Financial memory routes. All require auth.
 */
const express = require('express');
const c = require('../controllers/memoryController');
const { auth } = require('../middleware/auth');

const router = express.Router();

router.get('/memory', auth, c.getMemory);
router.put('/memory/people/:id', auth, c.updatePerson);
router.delete('/memory/people/:id', auth, c.removePerson);
router.post('/memory/people/:id/join', auth, c.joinPeople);
router.post('/memory/rules', auth, c.addRule);
router.delete('/memory/rules/:id', auth, c.removeRule);

module.exports = router;
