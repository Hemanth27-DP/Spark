/**
 * Category routes. All require auth.
 */
const express = require('express');
const { getCategories, addCategory, removeCategory, moveCategory } = require('../controllers/categoryController');
const { auth } = require('../middleware/auth');

const router = express.Router();

router.get('/categories', auth, getCategories);
router.post('/categories', auth, addCategory);
router.post('/categories/move', auth, moveCategory);
router.delete('/categories/:id', auth, removeCategory);

module.exports = router;
