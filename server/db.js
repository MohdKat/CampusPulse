require('dotenv').config({ quiet: true });
const fs = require('node:fs');
const mysql = require('mysql2/promise');

const pool = mysql.createPool({
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'campus_pulse',
    waitForConnections: true,
    connectionLimit: 10,
    // Read and write DATETIME values as UTC so times do not shift with the
    // computer's time zone. The app always passes JavaScript Date objects.
    timezone: 'Z',
    // Amazon RDS: connect over TLS using Amazon's certificate bundle (see .env.example).
    ssl: process.env.DB_SSL_CA ? { ca: fs.readFileSync(process.env.DB_SSL_CA) } : undefined,
    // Railway's private network has no TLS: let MySQL 8 send its RSA key there (opt-in).
    allowPublicKeyRetrieval: process.env.DB_ALLOW_PUBLIC_KEY === 'true'
});

// Make NOW() and CURRENT_TIMESTAMP use UTC as well, so a window such as
// "created_at >= NOW() - INTERVAL 120 MINUTE" matches the stored UTC times.
pool.on('connection', connection => {
    connection.query("SET time_zone = '+00:00'");
});

module.exports = pool;