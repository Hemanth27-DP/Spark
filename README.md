# Expense Tracker (Full-Stack)

A full-stack expense and income tracking web app with user accounts, JWT authentication, and category breakdown by cash/bank and subcategory.

## Tech Stack

- **Backend:** Node.js, Express.js, MongoDB (Mongoose), JWT, bcryptjs
- **Frontend:** HTML, Tailwind CSS (CDN), Vanilla JavaScript

## Project Structure

```
├── backend/
│   ├── config/
│   │   └── db.js
│   ├── controllers/
│   │   ├── authController.js
│   │   ├── profileController.js
│   │   ├── transactionController.js
│   │   └── dashboardController.js
│   ├── middleware/
│   │   └── auth.js          # JWT verification
│   ├── models/
│   │   ├── User.js          # name, email, hashed password, cashAmount, bankAmount
│   │   ├── Transaction.js   # amount, type (income/expense), category, subcategory, paymentType, date, notes, userId
│   │   └── Balance.js       # (legacy; balances live on User)
│   ├── routes/
│   │   ├── authRoutes.js
│   │   ├── profileRoutes.js
│   │   ├── transactionRoutes.js
│   │   └── dashboardRoutes.js
│   ├── server.js
│   ├── API.md               # API documentation
│   └── package.json
├── frontend/
│   ├── css/
│   │   └── style.css
│   ├── js/
│   │   ├── api.js           # fetch helpers + token
│   │   ├── auth.js          # redirect if not logged in
│   │   ├── login.js, register.js
│   │   ├── dashboard.js, add-transaction.js, transactions.js, edit-transaction.js
│   │   ├── breakdown.js, profile.js
│   ├── index.html           # Dashboard (with month filter)
│   ├── login.html, register.html
│   ├── add-transaction.html
│   ├── transactions.html, edit-transaction.html
│   ├── breakdown.html
│   └── profile.html
└── README.md
```

## Setup

### Prerequisites

- Node.js (v16+)
- MongoDB (local or Atlas)

### Backend

```bash
cd backend
npm install
```

Create `backend/.env` (required; copy `backend/.env.example`):

- `PORT=5000`
- `MONGODB_URI=mongodb://127.0.0.1:27017/expense-tracker`
- `JWT_SECRET=` a private random value of at least 32 characters. The server will not start without it. Generate one with:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

Never commit `.env`. Changing `JWT_SECRET` signs everyone out; no other data is affected.

### Run

```bash
cd backend
npm start
```

Open **http://localhost:5000**. You’ll be redirected to **login** if not authenticated. Register a new account, then use the app.

### Test

```bash
cd backend
npm test
```

## Features

- **Auth:** Register, login, JWT. All expense/transaction data is per user.
- **Dashboard:** Cash & bank balance, total expenses, total income, monthly filter, category summary.
- **Transactions:** Add **income** or **expense** (category, subcategory, payment type, date, notes). Full CRUD; list supports month/year filter.
- **Monthly view:** Select month/year to see that month’s totals and balance.
- **Category breakdown:** Per category: Cash total, Bank total, and subcategory breakdown under each.
- **Profile:** Update name/email, change password, set cash/bank balance, delete account.

## API

See **backend/API.md** for full endpoint list (auth, profile, transactions, dashboard, breakdown).

## Database Models

- **User:** name, email, password (hashed), cashAmount, bankAmount
- **Transaction:** amount, type (income | expense), category, subcategory, paymentType (cash | bank), date, notes, userId

---

Built with a clean separation of routes, controllers, and models; JWT protects all data routes.
