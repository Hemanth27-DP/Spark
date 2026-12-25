/**
 * Money is stored as whole paise (₹850.50 -> 85050), because computers
 * cannot represent most decimals exactly (0.1 + 0.2 is not 0.3).
 * Rupees exist only at the edges: what the user types and what the API returns.
 */
const { AppError } = require('./errors');

const MAX_PAISE = 1e12; // ₹1,000 crore; keeps sums far inside the safe integer range

function parseRupees(value, label = 'Amount', { allowZero = false } = {}) {
  const text = typeof value === 'number' || typeof value === 'string' ? String(value).trim() : '';
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(text);
  if (!match) throw new AppError(400, `${label} must be a positive number with at most 2 decimals`);

  const paise = Number(match[1]) * 100 + Number((match[2] || '').padEnd(2, '0'));
  if (paise > MAX_PAISE) throw new AppError(400, `${label} is too large`);
  if (paise === 0 && !allowZero) throw new AppError(400, `${label} must be more than zero`);
  return paise;
}

const toRupees = (paise) => paise / 100;

const formatRupees = (paise) => '₹' + toRupees(paise).toLocaleString('en-IN', { minimumFractionDigits: paise % 100 ? 2 : 0 });

// Only for old records, which were stored as decimal rupees
const legacyRupeesToPaise = (rupees) => Math.round(Number(rupees || 0) * 100);

module.exports = { parseRupees, toRupees, formatRupees, legacyRupeesToPaise };
