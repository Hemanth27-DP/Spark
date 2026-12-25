/**
 * Expense Tracker - Backend Server
 * Express + MongoDB API with JWT auth, user-scoped transactions (income/expense)
 */
require('dotenv').config();
const path = require('path');
const express = require('express');
const cors = require('cors');
const { requireJwtSecret } = require('./config/env');

// Stop here with a readable message rather than run with a guessable login secret
try {
  requireJwtSecret();
} catch (err) {
  console.error('Cannot start server: ' + err.message);
  process.exit(1);
}

const connectDB = require('./config/db');
const authRoutes = require('./routes/authRoutes');
const profileRoutes = require('./routes/profileRoutes');
const transactionRoutes = require('./routes/transactionRoutes');
const dashboardRoutes = require('./routes/dashboardRoutes');

const app = express();
const PORT = process.env.PORT || 5000;

// Second line of defence against injected HTML: block inline event handlers, frames and plugins
app.use((req, res, next) => {
  res.setHeader('Content-Security-Policy', "script-src-attr 'none'; frame-src 'none'; object-src 'none'; base-uri 'self'");
  next();
});

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, '../frontend')));

// API Routes (auth is public; rest require JWT)
app.use('/api', authRoutes);
app.use('/api', profileRoutes);
app.use('/api', transactionRoutes);
app.use('/api', dashboardRoutes);

// Health check
app.get('/health', (req, res) => {
  res.json({ status: 'ok', message: 'Expense Tracker API is running' });
});

// 404 handler
app.use((req, res) => {
  res.status(404).json({ success: false, message: 'Not found' });
});

// Error middleware
app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(500).json({ success: false, message: err.message || 'Server error' });
});

connectDB().then(() => {
  app.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}).catch(err => {
  console.error('Failed to start server:', err);
});
