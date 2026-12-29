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
  security/         encryption: the key, and the lock between models and database
  importing/        reads files into transactions, in a separate thread
  utils/            exact money and calendar dates
  scripts/          npm run setup, backup, restore, encrypt and migrate
  test/             npm test
frontend/           pages, scripts and styles
```

## How money is kept accurate

- **Amounts are whole paise.** ₹850.50 is stored as 85050, because computers cannot store many decimals exactly.
- **Balances are never stored.** They are worked out as opening balance + money in - money out, so they always match the records.
- **Dates are calendar days** such as `2025-11-15`. A time zone cannot move a transaction to another day or month.
- **Nothing is silently lost.** An edit keeps the previous values, and a deleted transaction is hidden and no longer counted, not erased.
- **Correcting a balance** adds a visible "Balance adjustment" once the account has transactions.
- **Everything private is encrypted** before it is saved. See [Keeping your data private](#keeping-your-data-private).

## How importing works

Upload a PDF, Excel or CSV statement, a payment screenshot, or a scanned statement, or paste text such as a bank SMS.

1. **Read.** The file is recognised by its contents and its columns by their meaning ("Withdrawal" and "Debit" both mean money out), so no bank is hardcoded. Reading happens in a separate thread with a time and memory limit.
2. **Check.** Where the statement prints a running balance, each amount is checked against it.
3. **Ask.** Spark asks about anything unclear: a missing amount, 05/11 that could be November or May, a possible duplicate, ATM cash, refunds, card bills. It never fills a gap itself.
4. **Name.** "Who and what" groups payments to the same UPI ID or exact name, so one answer covers all of them. Without an answer, spending is saved under Needs Review.
   Tick "Remember this for next time" and Spark suggests the same name and category on the next import.
5. **Save.** After the last answer Spark asks to save. Nothing counts until you do, and the Transactions page reminds you of anything still waiting. Each transaction keeps the date it happened; the upload date is stored separately.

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

You need [Node.js](https://nodejs.org) 22.13 or newer (check with `node --version`).

**1. Create a free database** with [MongoDB Atlas](https://www.mongodb.com/cloud/atlas/register):

1. Sign up and create a cluster of the **Free** size. Choose the region nearest to you.
2. Click **Connect**. Add your current IP address, and create a database user. Copy its password.
3. Choose **Drivers** and copy the connection string. It starts with `mongodb+srv://`.

**2. Set up Spark:**

```bash
cd backend
npm install
npm run setup     # asks for the connection string and creates your private keys
npm start
```

**3. Save a copy of your key.** Open `backend/.env` and keep the `DATA_KEY` line in a password manager. It unlocks everything you save. **If it is lost, nobody can read your data again.**

Open **http://localhost:5000** and sign up. Without a mail service, the 6-digit code is printed in the window where Spark runs.

Always use this address: pages opened as a file or through an editor's preview cannot reach the server.

### If it does not start

| Message | What to do |
|---|---|
| `Could not connect to any servers` or a timeout | Your internet address changed. In Atlas, open **Network Access** and add the current one |
| `bad auth` | The user name or password is wrong. Correct `MONGODB_URI` in `backend/.env`; special characters in a password must be [escaped](https://www.mongodb.com/docs/atlas/troubleshoot-connection/) |
| `DATA_KEY is not the key ...` | Put back the key you saved. Do not create a new one |

### Free size limits

The free Atlas size holds [0.5 GB](https://www.mongodb.com/docs/atlas/reference/free-shared-limitations/). 10,000 transactions take about 10 MB. It pauses after 30 days without use, and you can resume it in Atlas. It has no regular backups, so [make your own](#back-up-and-restore).

### Back up and restore

Nothing extra to install. Back up after every import, or once a week:

```bash
cd backend
npm run backup
```

This saves everything to one file in the `spark-backup` folder and reads it back to check it. Then keep two things in **two different places**:

- **The file:** copy it to a USB drive or cloud storage. It is encrypted, and Git ignores the folder.
- **The key:** the `DATA_KEY` line from `backend/.env`, in a password manager. The backup cannot be opened without it.

To put a backup back, for example after losing the database or the computer:

1. On a new computer, run `npm install` and `npm run setup` first. Then replace the new `DATA_KEY` in `backend/.env` with **the one you saved**.
2. Choose an empty database: in `MONGODB_URI`, change the name after the last `/`, for example from `/spark` to `/spark2`. Spark never restores over existing records.
3. Run:

```bash
npm run restore -- ../spark-backup/<your file>
npm start
```

Sign in with your usual email and password and compare the balances. Try this once before you rely on it; your original database stays untouched, and you can change the name back afterwards.

### A database on your own computer instead

```bash
docker run -d --name spark-mongo --restart unless-stopped -p 127.0.0.1:27017:27017 -v spark-data:/data/db mongo:8
```

Or [install MongoDB](https://www.mongodb.com/docs/manual/installation/). Then press Enter when `npm run setup` asks for the connection string.

### Keeping your data private

Your records live in your MongoDB database, never in this repository.

| What | How it is protected |
|---|---|
| Uploaded files and their passwords | Read in memory and dropped. Never stored or sent to an outside service |
| Transactions, imports and accounts | Encrypted before they are saved. Every request needs a login and only ever finds that user's own records |
| Your password | Stored as a one-way bcrypt hash, which is encrypted too. Wrong guesses are limited |
| The server | Accepts connections from this computer only, and no other website can read its answers |
| Statements and pictures in this folder | Ignored by Git, so they cannot be published by accident |

**What someone sees who opens the database or steals a backup**

Spark encrypts each value on your computer before it goes to the database (AES-256-GCM, a new random nonce every time). MongoDB, and Atlas if you use it, only ever receives the locked values.

| Encrypted | Still visible |
|---|---|
| Amounts, dates, income or spending, categories, notes, people, UPI IDs, references, the bank's own words | How many records there are, and when they were added to Spark |
| Account names, types and opening balances | Which records belong to the same account, person or import (random ids only) |
| Statement file names and rows waiting for review | Whether a record was typed in or imported, and whether it was deleted |
| Your name, email and the password hash | |

- **The key** is `DATA_KEY` in `backend/.env`. Never commit it, share it or change it. With a different key Spark refuses to start and changes nothing.
- **Encryption cannot help** if someone gets into your computer: the key is there, and Spark has to open the data to show it to you. Lock your screen and turn on disk encryption: BitLocker (Windows), FileVault (Mac) or LUKS (Linux).
- **Keep the database closed as well.** In Atlas, allow only your own IP address.
- **Set `HOST=0.0.0.0` only behind HTTPS.** Without it, others on the network could read your password and data on the way.

**For developers:** `security/protect.js` locks and unlocks values between the models and the database, so the rest of the code uses ordinary values. The database cannot search or add up encrypted fields. Read them with `services/ledger.js` and calculate there; a query that names one stops with an error. Emails, UPI IDs and other unique values also have a keyed fingerprint, so they can be found.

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
npm run setup                                             # 2. create DATA_KEY, then save a copy of it
npm run migrate                                           # 3. preview, changes nothing
npm run migrate -- --apply                                # 4. convert and encrypt
npm start
```

For a database that already has the ledger but is not encrypted, run `npm run encrypt` instead of the two `migrate` commands. Backups from before encryption stay readable, so store them safely or delete them once you have checked the result.

The old records stay, encrypted, in the `transactions` collection; the new ones are in `ledger_transactions`. Displayed balances do not change. Older versions could store a wrong balance, so check yours and correct it on the Profile page if needed.

### Test

A MongoDB on your computer must be running (see above); do not use your Atlas database. Tests use a temporary database with a random name and drop it afterwards.

```bash
cd backend
npm test
```

To use another MongoDB, set `TEST_MONGODB_URI`.

## Features

- **Auth:** Sign-up with an emailed code, login, JWT. All expense/transaction data is per user.
- **Dashboard:** What you have in every account, then one month at a time: income, spending, saved, a month-by-month graph and where the money went.
- **Transactions:** Search and filters, totals, and a graph that follows them. Select a month, then a day, to see its payments. Add **income** or **expense** (category, subcategory, payment type, date, notes). Edit or delete any of them.
- **Import:** PDF (also locked or scanned), .xlsx, .xls, CSV, payment screenshots and pasted text, with review, duplicate warnings and history.
- **Categories:** 12 spending and 10 income categories with subcategories, plus your own. Names from the first version stay on old records until you move them.
- **Accounts:** Add more bank accounts and credit cards for imports.
- **Monthly view:** Select month/year to see that month’s totals and balance.
- **Spending by category:** Each category with its share, cash and bank totals, and subcategories.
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
