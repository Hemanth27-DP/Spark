/**
 * The Express app: middleware, routes and error handling.
 * Kept apart from server.js so tests can use it without starting the real server.
 */
const path = require('path');
const express = require('express');
const cors = require('cors');
const authRoutes = require('./routes/authRoutes');
const profileRoutes = require('./routes/profileRoutes');
const transactionRoutes = require('./routes/transactionRoutes');
const dashboardRoutes = require('./routes/dashboardRoutes');
const accountRoutes = require('./routes/accountRoutes');
const importRoutes = require('./routes/importRoutes');
const categoryRoutes = require('./routes/categoryRoutes');
const errorHandler = require('./middleware/errorHandler');

const app = express();

// Second line of defence against injected HTML: block inline event handlers, frames and plugins
app.use((req, res, next) => {
  res.setHeader('Content-Security-Policy', "script-src-attr 'none'; frame-src 'none'; object-src 'none'; base-uri 'self'");
  next();
});

app.use(cors());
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

// Health check
app.get('/health', (req, res) => {
  res.json({ status: 'ok', message: 'Spark API is running' });
});

app.use((req, res) => {
  res.status(404).json({ success: false, message: 'Not found' });
});
app.use(errorHandler);

module.exports = app;
