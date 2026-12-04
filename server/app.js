// Campus Pulse server: Express + MySQL (as in Lab 10) with server-side sessions
// (as in the class sessions demo). Start it with:  npm start
//
// Each feature lives in its own router file in server/routes/. This file mounts every
// one of them that exists, so adding a feature never means editing app.js.
require('dotenv').config({ quiet: true });
const fs = require('node:fs');
const path = require('node:path');
const express = require('express');
const session = require('express-session');
const MySQLStore = require('express-mysql-session')(session);
const pool = require('./db');

const isProduction = process.env.NODE_ENV === 'production';
if (isProduction && !process.env.SESSION_SECRET) {
    throw new Error('SESSION_SECRET must be set in production.');
}

const app = express();
if (isProduction) app.set('trust proxy', 1); // the host's HTTPS proxy sits in front of the app

app.use(express.json());
app.use(express.urlencoded({ extended: false }));

// Sessions live in the MySQL "sessions" table: the default MemoryStore loses every
// session on restart and is not for production (sessions slides).
const sessionStore = new MySQLStore({
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'campus_pulse',
    ssl: process.env.DB_SSL_CA ? { ca: fs.readFileSync(process.env.DB_SSL_CA) } : undefined,
    createDatabaseTable: false // schema.sql creates it
});

app.use(session({
    name: 'sessionId',
    secret: process.env.SESSION_SECRET || 'local-demo-secret-not-for-production',
    store: sessionStore,
    resave: false,
    saveUninitialized: false,
    cookie: {
        httpOnly: true,
        sameSite: 'lax',
        secure: isProduction, // HTTPS only once deployed
        maxAge: 30 * 60 * 1000
    }
}));

app.use(express.static(path.join(__dirname, '..', 'public')));

app.get('/api/health', async (req, res, next) => {
    try {
        await pool.query('SELECT 1');
        res.json({ ok: true });
    } catch (err) {
        next(err);
    }
});

// One router per feature; a file that does not exist yet is simply skipped.
const FEATURE_ROUTERS = [
    'auth', 'resources',                          // Ali
    'reports', 'resource-details',                // Mohamad
    'votes', 'dashboard', 'recommendations',      // Ahmed
    'admin', 'buildings'                          // Attar
];
for (const name of FEATURE_ROUTERS) {
    const file = path.join(__dirname, 'routes', name + '.js');
    if (fs.existsSync(file)) app.use('/api', require(file));
}

// Development-only sign-in, never mounted in production. Delete routes/dev.js before submitting.
if (!isProduction && fs.existsSync(path.join(__dirname, 'routes', 'dev.js'))) {
    app.use('/api', require('./routes/dev'));
}

// Unknown API routes answer in JSON, like every other API response.
app.use('/api', (req, res) => {
    res.status(404).json({ error: 'Not found.' });
});

// Errors: a broken JSON body is the client's mistake (400); anything else is ours (500).
app.use((err, req, res, next) => {
    if (err.type === 'entity.parse.failed') {
        return res.status(400).json({ error: 'The request body is not valid JSON.' });
    }
    console.error(err);
    res.status(500).json({ error: 'Something went wrong on the server.' });
});

const PORT = Number(process.env.PORT) || 3000;
app.listen(PORT, () => {
    console.log(`Campus Pulse running at http://localhost:${PORT}`);
});