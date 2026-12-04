# CampusPulse

Run `npm ci`, then copy `.env.example` to `.env`. Fill in your local MySQL connection and a stable, randomly generated session secret. The app creates the session table on startup. For production behind an HTTPS proxy, set `TRUST_PROXY` to the proxy?s trusted IP address or CIDR.

Until the shared schema is available, create a dedicated local MySQL database, select it, and apply `local-schema.sql`. Set `DB_NAME` to that database and run `npm start`. Open `http://localhost:3000/` to browse resources or sign in.

Run `npm test` to check the HTTP endpoints against local MySQL. The checks use the configured database account, which needs permission to create and drop a temporary database. The checks seed and remove their own database.

The local schema is a development fixture pending the shared SQL. The directory uses `server/services/estimate.js` when available and otherwise displays Unknown. The server discovers the teammate route modules when their branches land. Add `data-auth-required` to the Submit report link to send signed-out visitors through sign-in and back to the report link, including its anchor.
