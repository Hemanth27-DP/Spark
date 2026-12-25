# Spark – API Documentation

Base URL: `http://localhost:5000` (or your `PORT` env).

All protected routes require header: `Authorization: Bearer <token>`.

---

## Auth (no token required for register/login)

| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/api/auth/register` | Register. Body: `{ name?, email, password }`. Returns `{ data: { user, token } }`. |
| POST | `/api/auth/login` | Login. Body: `{ email, password }`. Returns `{ data: { user, token } }`. |
| GET | `/api/auth/me` | Current user (auth required). Returns `{ data: { user } }`. |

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
