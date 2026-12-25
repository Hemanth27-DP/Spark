# Spark

A full-stack expense and income tracking web app with user accounts, JWT authentication, and category breakdown by cash/bank and subcategory.

## Tech Stack

- **Backend:** Node.js, Express.js, MongoDB (Mongoose), JWT, bcryptjs
- **Frontend:** HTML, Tailwind CSS (CDN), Vanilla JavaScript

## Project Structure

```
backend/
  server.js         starts the app: checks settings, database and migration
  app.js            the Express app: middleware, routes, errors
  config/           settings, database connection, meaning of each transaction kind
  routes/           web addresses -> controllers
  middleware/       sign-in check, sign-up limits, error handling
  validators/       check and convert what the browser sends
  controllers/      read the request, call a service, send the answer
  services/         the money rules: recording, balances, reports, migration
  models/           database structure (User, Account, Transaction)
  importing/        reads files into transactions, in a separate thread
  utils/            exact money and calendar dates
  scripts/          npm run migrate
  test/             npm test
frontend/           pages, scripts and styles
```

## How money is kept accurate

- **Amounts are whole paise.** ₹850.50 is stored as 85050, because computers cannot store many decimals exactly.
- **Balances are never stored.** They are worked out as opening balance + money in - money out, so they always match the records.
- **Dates are calendar days** such as `2025-11-15`. A time zone cannot move a transaction to another day or month.
- **Nothing is silently lost.** An edit keeps the previous values, and a deleted transaction is hidden and no longer counted, not erased.
- **Correcting a balance** adds a visible "Balance adjustment" once the account has transactions.

## How importing works

Upload a PDF, Excel or CSV statement, a payment screenshot, or a scanned statement, or paste text such as a bank SMS.

1. **Read.** The file is recognised by its contents and its columns by their meaning ("Withdrawal" and "Debit" both mean money out), so no bank is hardcoded. Reading happens in a separate thread with a time and memory limit.
2. **Check.** Where the statement prints a running balance, each amount is checked against it.
3. **Ask.** Spark asks about anything unclear: a missing amount, 05/11 that could be November or May, a possible duplicate, ATM cash, refunds, card bills. It never fills a gap itself.
4. **Name.** "Who and what" groups payments to the same UPI ID or exact name, so one answer covers all of them. Without an answer, spending is saved under Needs Review.
   Tick "Remember this for next time" and Spark suggests the same name and category on the next import.
5. **Approve.** Nothing counts until you save it. Each transaction keeps the date it happened; the upload date is stored separately.

**Memory** (the People & Rules page) holds only what you confirmed and asked to be remembered, and only for you. A person is recognised by UPI ID. The same name with a new UPI ID is always asked about, never joined automatically. Suggestions carry a "Remembered" label and still need saving. The bank's own words stay visible next to them. You can correct, join or forget people, and forgetting one does not touch your transactions. Regular payments are worked out from saved records each time, not stored.

**Pictures** (JPG, PNG, WebP) are read by [Tesseract](https://github.com/naptha/tesseract.js) on your own server, with its language data installed by `npm install`. It does not know the ₹ sign and reads ₹850 as 3850, so Spark finds the sign by its shape, reads the digits again without it, and compares their number with what is drawn. If the two disagree, you type the amount. Every amount and date from a picture needs your confirmation. A date without a year, or "Yesterday", is asked.

Files and their passwords are used once in memory. They are not written to disk, stored, logged or sent anywhere. The text of the transactions found is stored so you can review it; "Throw away what is not saved" deletes it.

**Balances.** Importing old payments changes the calculated balance. After saving, choose the balance that is right: the one from before the import, or the one printed on the statement.

## How History and questions work

- **History** shows income, spending, savings, categories, people, payment methods and balances for any day, week, month, year or range you choose. Every bar opens the transactions behind it.
- **Dates:** always the day the payment happened. A statement from last November counts in last November. A month that is still running is compared with the same number of days before it.
- **What counts:** transfers between your accounts and credit card bills are neither income nor spending. Refunds lower spending. Investments are shown on their own.
- **Questions** such as "How much did I spend last November?" are read by plain rules in `services/questionParser.js`. Nothing is sent to an AI service. The answer always names the period it used. A word Spark does not know is pointed out, never skipped, and two people with similar names are never added together.
- "Last November" means the latest one that has finished. For the year before, say "November last year" or "November 2025".

## Setup

### Prerequisites

- Node.js 22.13 or newer (the PDF reader needs it; check with `node --version`)
- A MongoDB database. If you have none yet, pick one:

| Choice | What to do | Good to know |
|---|---|---|
| **MongoDB Atlas** (online, has a free size) | [Create a cluster](https://www.mongodb.com/docs/atlas/getting-started/), add a database user, allow only your own IP address, and copy the connection string into `MONGODB_URI` | Nothing to install. Your data is stored on MongoDB's servers |
| **Docker** | `docker run -d --name spark-mongo --restart unless-stopped -p 127.0.0.1:27017:27017 -v spark-data:/data/db mongo:7` | Your data stays on your computer. The default `MONGODB_URI` works |
| **Installed** | Follow the [installation guide](https://www.mongodb.com/docs/manual/installation/) for your system | Same as Docker |

A new database needs no preparation: Spark creates what it needs at the first start. The upgrade steps further down are only for people who already used an older version.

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

Open **http://localhost:5000**. Always use this address: pages opened as a file or through an editor's preview cannot reach the server. You’ll be redirected to **login** if not authenticated. Register a new account, then use the app.

### Keeping your data private

Your records live in your MongoDB database, never in this repository.

| What | How it is protected |
|---|---|
| Uploaded files and their passwords | Read in memory and dropped. Never stored or sent to an outside service |
| Transactions, imports and accounts | Every request needs a login and only ever finds that user's own records |
| Your password | Stored as a one-way bcrypt hash. Wrong guesses are limited |
| The server | Accepts connections from this computer only, and no other website can read its answers |
| Statements and pictures in this folder | Ignored by Git, so they cannot be published by accident |

**Not encrypted by Spark:** transactions, names and descriptions are readable text inside MongoDB, so anyone who can open
the database or a backup can read them. To protect that:

1. Turn on disk encryption: BitLocker (Windows), FileVault (Mac) or LUKS (Linux).
2. Keep MongoDB on `127.0.0.1` (its default), or require a user name and password. With MongoDB Atlas, allow only your own IP address.
3. Treat `mongodump` backups like bank statements.
4. Set `HOST=0.0.0.0` only behind HTTPS. Without HTTPS, others on the network could read your password and data on the way.

### Sign-up email

New people get a 6-digit code by email, and their profile is created once they enter it. People who already have a profile sign in as before.

Without a mail service, Spark still works for trying out: the code is printed in the window where the server runs. To send real emails, fill in these lines in `backend/.env` and restart:

```bash
SMTP_HOST=smtp.gmail.com
SMTP_PORT=465
SMTP_USER=you@gmail.com
SMTP_PASS=                # an app password, written without spaces
```

For Gmail, turn on 2-Step Verification and create an [app password](https://support.google.com/accounts/answer/185833). Your normal password will not work. Other mail services give you their own host, port, user and password.

At startup Spark prints `Email is ready`, or says what is wrong. On a live site, set `NODE_ENV=production` so codes are never printed.

### Upgrading from the version without a ledger

Skip this with a new, empty database. Otherwise the server refuses to start until old data is converted. `mongodump` is part of the [MongoDB Database Tools](https://www.mongodb.com/docs/database-tools/installation/). Stop Spark, then:

```bash
mongodump --uri="<your MONGODB_URI>" --out=spark-backup   # 1. back up
cd backend
npm install
npm run migrate                                           # 2. preview, changes nothing
npm run migrate -- --apply                                # 3. convert
npm start
```

The old records stay in the `transactions` collection; the new ones are in `ledger_transactions`. Displayed balances do not change. Older versions could store a wrong balance, so check yours and correct it on the Profile page if needed.

### Test

MongoDB must be running. Tests use a temporary database with a random name and drop it afterwards.

```bash
cd backend
npm test
```

To use another MongoDB, set `TEST_MONGODB_URI`.

## Features

- **Auth:** Sign-up with an emailed code, login, JWT. All expense/transaction data is per user.
- **Dashboard:** Cash & bank balance, total expenses, total income, monthly filter, category summary.
- **Transactions:** Add **income** or **expense** (category, subcategory, payment type, date, notes). Full CRUD; list supports month/year filter.
- **Import:** PDF (also locked or scanned), .xlsx, .xls, CSV, payment screenshots and pasted text, with review, duplicate warnings and history.
- **Categories:** 12 spending and 10 income categories with subcategories, plus your own. Names from the first version stay on old records until you move them.
- **Accounts:** Add more bank accounts and credit cards for imports.
- **Monthly view:** Select month/year to see that month’s totals and balance.
- **Category breakdown:** Per category: Cash total, Bank total, and subcategory breakdown under each.
- **Profile:** Update name/email, change password, set cash/bank balance, delete account.

## API

See **backend/API.md** for full endpoint list (auth, profile, transactions, dashboard, breakdown).

## Database Models

- **User:** name, email, password (hashed)
- **PendingSignup:** a sign-up waiting for its emailed code. MongoDB deletes it after 24 hours.
- **Account:** name, type, opening balance. Every user starts with Cash and Bank.
- **Transaction:** kind, amount in paise, date, account, category, subcategory, person or merchant, notes, source, history
- **Person:** a person or shop you named, their UPI IDs and usual categories
- **Rule:** "when the description contains AIRTEL, it is Housing & Utilities"
- **Category:** a category or subcategory you added
- **Import:** one uploaded file: name, account, what was found. Not the file itself.
- **ImportRow:** one transaction waiting for approval, with the values read and your corrections
