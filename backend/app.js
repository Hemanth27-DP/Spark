/**
 * The Express app: middleware, routes and error handling.
 * Kept apart from server.js so tests can use it without starting the real server.
 */
const path = require('path');
const express = require('express');
const authRoutes = require('./routes/authRoutes');
const profileRoutes = require('./routes/profileRoutes');
const transactionRoutes = require('./routes/transactionRoutes');
const dashboardRoutes = require('./routes/dashboardRoutes');
const accountRoutes = require('./routes/accountRoutes');
const importRoutes = require('./routes/importRoutes');
const historyRoutes = require('./routes/historyRoutes');
const memoryRoutes = require('./routes/memoryRoutes');
const categoryRoutes = require('./routes/categoryRoutes');
const errorHandler = require('./middleware/errorHandler');

const app = express();

// Second line of defence against injected HTML: block inline event handlers, frames and plugins
app.use((req, res, next) => {
  res.setHeader('Content-Security-Policy', "script-src-attr 'none'; frame-src 'none'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'");
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  next();
});

// No CORS headers: only Spark's own pages may read answers from this server, not other websites
app.use('/api', (req, res, next) => {
  res.setHeader('Cache-Control', 'no-store'); // browsers and proxies must not keep copies of financial data
  next();
});
app.use(express.json());
app.use(express.static(path.join(__dirname, '../frontend')));

// API Routes (auth is public; rest require JWT)
app.use('/api', authRoutes);
app.use('/api', profileRoutes);
app.use('/api', transactionRoutes);
app.use('/api', dashboardRoutes);
app.use('/api', accountRoutes);
app.use('/api', importRoutes);
app.use('/api', categoryRoutes);
app.use('/api', memoryRoutes);
app.use('/api', historyRoutes);

// Health check
app.get('/health', (req, res) => {
  res.json({ status: 'ok', message: 'Spark API is running' });
});

app.use((req, res) => {
  res.status(404).json({ success: false, message: 'Not found' });
});
app.use(errorHandler);

module.exports = app;
