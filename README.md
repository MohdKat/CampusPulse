# Campus Pulse

Campus Pulse is a website where AUB students report how campus places are **right now**: study areas, computer labs, printers and cafeterias. Other students use these reports to choose where to go.

CMPS 278 (Web Programming & Design) group project.

- **Live site:** https://campuspulse-production-7d73d16d.up.railway.app/
- **Demo video:** https://drive.google.com/file/d/1ix0R0-3zyNmRvhtOd_HnlojXjtes9tMH/view
- **GitHub:** https://github.com/MohdKat/CampusPulse

## Features

- **Accounts:** sign up, sign in and sign out. Passwords are stored as bcrypt hashes, and sessions are kept in MySQL.
- **Resource directory:** every campus place, with search and filters.
- **Reports:** a signed-in user reports a place's condition (for example "Quiet" or "Out of order") with an optional comment. Each category has its own choices, and the same user can report the same place only once every 10 minutes.
- **Status estimate:** only reports from the last 120 minutes count. Each report's weight is
  `freshness x (1 + confirms) / (1 + disputes)`, where freshness goes from 1 (new) to 0 (120 minutes old). The condition with the largest total weight is the status. With no recent report, the status is **Unknown**. Old reports stay visible as history.
- **Confirm / dispute votes:** one vote per user per report. A user can change their vote, but can't vote on their own report.
- **Dashboard:** live counts, the best places and the places to avoid right now, and a chart of the status mix per category, drawn by hand on a `<canvas>`. It refreshes every 30 seconds, and right away after a vote or a new report.
- **Recommendations:** the user picks a category, a building and a preference. Each place gets `score = match x confidence x freshness`, with a short explanation. Unknown places score 0 and always come last.
- **Admin:** hide reports, add, edit or deactivate places. Admin rights are checked on the server, and a normal user gets 403.
- **Campus map:** a schematic map of the buildings, each coloured by the status mix of its resources. Clicking a building opens the directory filtered to that building.

## Tech

- **Front end:** HTML5, CSS3 and plain JavaScript (DOM + Fetch). No frameworks and no Bootstrap.
- **Back end:** Node.js with Express.
- **Database:** MySQL 8 (hosted on Railway for the online version), with the `mysql2` driver and `express-mysql-session`.

## Run it on your computer

You need **Node.js** (18 or newer) and **MySQL 8**.

1. Install the packages:
   ```
   npm ci
   ```
2. Copy `.env.example` to `.env`. Fill in your MySQL user and password, and a long random `SESSION_SECRET` (the server won't start without one).
   - For MySQL over TLS (Amazon RDS), set `DB_SSL_CA` to the CA bundle path.
   - If the hosted MySQL has no TLS and uses MySQL 8 sign-in (Railway), set `DB_ALLOW_PUBLIC_KEY=true`.
   - If the host has a different proxy setup, set `TRUST_PROXY` (the default in production is one proxy hop).
3. Create the database and load the demo data:
   ```
   npm run db:init -- seed
   ```
   Run this again right before a demo: it resets the data, so the report times are fresh.
4. Start the server:
   ```
   npm start
   ```
5. Open http://localhost:3000

## Test accounts (demo data)

| Username | Password | Role |
|---|---|---|
| admin | admin278 | Administrator |
| sara | sara278 | User |
| omar | omar278 | User |
| lina | lina278 | User |
| karim | karim278 | User |

## Tests

```
npm test
```
This runs every test: the status engine, the recommendation ranking, and the HTTP + MySQL checks. The HTTP checks create a temporary database, so the MySQL account in `.env` needs permission to create and drop databases.

## Project structure

```
db/                 schema.sql (tables), seed.sql (demo data)
scripts/            init-db.js (creates the database)
server/app.js       Express app, sessions, loads every router in server/routes
server/db.js        MySQL connection pool
server/middleware/  requireAuth, requireAdmin
server/routes/      one file per feature (the API, under /api)
server/services/    status engine (estimate.js, freshness.js), recommendations (recommend.js)
public/             the pages, with their CSS and JavaScript
tests/              tests for the status engine and the recommendations
checks/             HTTP + MySQL integration test
```

## Security

- Passwords are stored only as bcrypt hashes.
- Every SQL query uses placeholders (`?`), so user input can't change the query.
- Comments and other user text are shown with `textContent`, never `innerHTML`, so HTML in a comment shows as plain text.
- Sign-in and admin rights are checked on the server for every protected route.
- The server sets each report's time and author; the browser never chooses them.

## Team

| Member | Part |
|---|---|
| Mohamad Katergi | Database and demo data, server setup, status engine, report submission, resource details page, deployment (Railway), merge and integration |
| Ali Zein | Accounts (sign up / sign in), resource directory, layout and responsive design |
| Ahmad Al Hariri | Confirm / dispute votes, dashboard and chart, recommendation engine |
| Mohamad Attar | Admin functions, campus map, acceptance checklist |
