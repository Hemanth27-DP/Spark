# Spark – API Documentation

Base URL: `http://localhost:5000` (or your `PORT` env).

All protected routes require header: `Authorization: Bearer <token>`.

---

## Auth (no token required, except for `me`)

| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/api/auth/register` | Sign-up step 1: emails a 6-digit code. No profile exists yet. Body: `{ name?, email, password }`. Returns 202 and `{ data: { signupId, email, delivery, codeMinutes, resendInSeconds } }`. `delivery` is `email`, or `console` when no mail service is set up. |
| POST | `/api/auth/verify` | Sign-up step 2: creates the profile and signs in. Body: `{ signupId, code }`. Returns 201 and `{ data: { user, token } }`. |
| POST | `/api/auth/resend` | Sends a new code; the old one stops working. Body: `{ signupId }`. Returns the same data as `register`. |
| POST | `/api/auth/login` | Login. Body: `{ email, password }`. Returns `{ data: { user, token } }`. |
| GET | `/api/auth/me` | Current user (auth required). Returns `{ data: { user } }`. |

A code works for 15 minutes and 5 tries. After too many requests the sign-up endpoints return 429. An unfinished sign-up returns 410 after 24 hours and must be started again.

---

## Profile (auth required)

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/profile` | Get profile. Returns `{ data: { user } }`. |
| PUT | `/api/profile` | Update name/email. Body: `{ name?, email? }`. |
| PUT | `/api/profile/password` | Change password. Body: `{ currentPassword, newPassword }`. |
| DELETE | `/api/profile` | Delete account and all user transactions. |
| PUT | `/api/balance` | State the real cash/bank balance. Body: `{ cashAmount?, bankAmount?, password }`. Sets the opening balance if the account has no transactions, otherwise adds a visible `adjustment`. |

---

## Transactions (auth required)

| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/api/transactions` | Create. Body: **Expense** `{ amount, type: "expense", category, subcategory?, paymentType, date, notes? }`. **Income** `{ amount, type: "income", senderName, paymentType, date, notes? }`. |
| GET | `/api/transactions` | List (latest first). Query: `?month=MM&year=YYYY` or `?year=YYYY` optional. Returns `{ data: { transactions } }`. |
| GET | `/api/transactions/:id` | Get one. |
| PUT | `/api/transactions/:id` | Update (same body as create; partial ok). Recalculates balances. |
| DELETE | `/api/transactions/:id` | Remove from lists, balances and totals. The record and its history stay in the database. |

`amount` is in rupees with at most 2 decimals. `date` is the day it happened, `YYYY-MM-DD`; it is required and never guessed. Create, update and delete also return `cashAmount`, `bankAmount` and, if a balance is below zero, a `warning`. If someone else changed the record first, an update or delete returns 409.

Categories: `Groceries`, `Petrol`, `Merchant`, `People`, `Other`.

---

## Dashboard & breakdown (auth required)

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/dashboard` | Query: `?month=MM&year=YYYY` or `?year=YYYY` optional. Returns `{ data: { cashBalance, bankBalance, totalExpenses, totalIncome, monthlyBalance?, categorySummary, month?, year? } }`. |
| GET | `/api/category-summary` | Query: `?month=MM&year=YYYY` or `?year=YYYY` optional. Returns `{ data: { [category]: total } }`. |
| GET | `/api/breakdown/:category` | Query: `?month=MM&year=YYYY` or `?year=YYYY` optional. Returns `{ data: { category, total, byPaymentType: { cash: { total, subcategories: [{ name, amount }] }, bank: { ... } } } }`. |

---

## Health

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/health` | Returns `{ status: "ok" }`. |
