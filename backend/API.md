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

Other kinds: send `kind` (`transfer`, `refund`, `reversal`, `interest`, `investment`, `loan_payment`, `credit_card_payment`) in place of `type`. Use `accountId` for an exact account in place of `paymentType`, `toAccountId` for the receiving account of a transfer or card payment, and `direction` (`in` or `out`) for a reversal.

`category` must be in the user's list for that kind (`GET /api/categories`). The names from the first version (`Groceries`, `Petrol`, `Merchant`, `People`, `Other`) are still accepted. An empty category shows as `Needs Review`.

---

## Accounts (auth required)

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/accounts` | Every account with its current balance. |
| POST | `/api/accounts` | Add one. Body: `{ name, type, balance? }`. Types: `cash`, `savings`, `salary`, `credit_card`, `other`. For a credit card, `balance` is what you owe. |

---

## Categories (auth required)

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/categories` | `{ expense, income, old }`: both lists with subcategories, and old names still in use. |
| POST | `/api/categories` | Add one. Body: `{ type: "expense" \| "income", name, parent? }`. `parent` makes it a subcategory. |
| DELETE | `/api/categories/:id` | Remove your own. Refused with 409 while transactions use it. |
| POST | `/api/categories/move` | Body: `{ type, from: { category, subcategory? }, to: { category, subcategory? } }`. Each transaction keeps its old category in its history. |

---

## Imports (auth required)

| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/api/imports` | Read a file or picture. Form data: `accountId` and `file` (10 MB at most), or `text`; `password` for a locked PDF. Saves no transactions. A locked file returns 422 with `code: "PASSWORD_NEEDED"` or `"WRONG_PASSWORD"`. |
| GET | `/api/imports` | Import history with counts per status. |
| GET | `/api/imports/:id` | One import with its rows. Each row lists its open `questions`. |
| PUT | `/api/imports/:id/rows` | Correct or answer rows. Body: `{ rowIds, change?, confirm?, skip?, remember?, personId? }`. `change` accepts `amount`, `date`, `side`, `kind`, `counterparty`, `category`, `subcategory`, `paymentMethod`, `notes`, `otherAccountId`, `linkedTransactionId`. `confirm` lists question codes answered with "it is correct". `remember: true` keeps the name and category for later imports once the row is saved. `personId` says it is someone already known. |
| PUT | `/api/imports/:id/date-order` | `{ order: "dmy" \| "mdy" }` for the whole file. |
| POST | `/api/imports/:id/save` | Save rows that have no open question. Body: `{ rowIds? }`. Safe to repeat. |
| POST | `/api/imports/:id/rows/:rowId/join-transfer` | The row is the other half of a saved payment between your accounts. |
| GET | `/api/imports/:id/rows/:rowId/originals` | Earlier payments a refund or reversal may belong to. |
| POST | `/api/imports/:id/balance` | `{ choice: "before" \| "statement" }`: which balance is right after the import. |
| DELETE | `/api/imports/:id` | Throw away unsaved rows. Saved transactions stay. |

---

## Memory (auth required)

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/memory` | Your people and shops, rules, and regular payments worked out from saved records. |
| PUT | `/api/memory/people/:id` | Correct `name`, `expenseCategory`, `expenseSubcategory`, `incomeCategory`, `incomeSubcategory`, or drop one UPI ID or name with `forgetKey`. |
| POST | `/api/memory/people/:id/join` | `{ otherId }`: both entries are the same person. |
| DELETE | `/api/memory/people/:id` | Forget the person. Their transactions stay. |
| POST | `/api/memory/rules` | `{ contains, side: "in" \| "out", counterparty?, category?, subcategory? }`. Used on new imports only. |
| DELETE | `/api/memory/rules/:id` | Remove a rule. |

---

## History and questions (auth required)

Both `GET /api/history` and `GET /api/transactions` accept the same filters. Period: `preset` (`today`, `yesterday`, `this-week`, `last-week`, `this-month`, `last-month`, `this-year`, `last-year`, `all`), or `from` and `to`, or `month` and `year`. Others: `category`, `subcategory`, `who` (a key from the report), `accountId`, `method`, `report` (`income`, `spending`, `investment`), `side` (`in`, `out`), `min`, `max`.

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/history` | Totals, the period before, and lists by month, day, year, category, subcategory, person, income source, payment method and account. |
| POST | `/api/ask` | `{ question }`. Returns `{ understood, answer, period, details, rows, count, link }`, or examples when the question is not understood. |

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
