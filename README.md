# CampusPulse

1. Run `npm ci`, copy `.env.example` to `.env`, and enter your MySQL settings and a stable, randomly generated session secret.
2. Run `npm run db:init` to create the shared `campus_pulse` schema, including its sessions table. For a disposable database, `npm run db:init -- seed` also loads the demo accounts and resources. Seeding replaces existing accounts, resources, reports, votes, and sessions.
3. Run `npm start` and open `http://localhost:3000/`. Sign in or register with a username.

Set `DB_SSL_CA` to the CA bundle path for MySQL over TLS. Set `TRUST_PROXY` to the trusted proxy IP addresses or CIDRs if deployment differs from the production default of one proxy hop.

Run `npm test` to exercise the HTTP endpoints against the shared schema in a temporary MySQL database. The configured database account needs permission to create and drop that temporary database.

The server mounts teammate router modules as they land. The directory uses `server/services/estimate.js`, which currently supplies the baseline Unknown status. The resource cards open the teammate details page at `/resource.html?id=N`. A protected report link can use `data-auth-required` to send signed-out visitors through sign-in and back to the link.
