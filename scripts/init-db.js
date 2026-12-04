// Creates the database and tables from db/schema.sql using the credentials in .env (as in Lab 10).
//   npm run db:init          -> schema only
//   npm run db:init -- seed  -> schema, then db/seed.sql
require('dotenv').config({ path: require('node:path').join(__dirname, '..', '.env'), quiet: true });
const fs = require('node:fs');
const path = require('node:path');
const mysql = require('mysql2/promise');

(async () => {
    const files = ['schema.sql'];
    if (process.argv.includes('seed')) files.push('seed.sql');

    const connection = await mysql.createConnection({
        host: process.env.DB_HOST || 'localhost',
        port: Number(process.env.DB_PORT || 3306),
        user: process.env.DB_USER || 'root',
        password: process.env.DB_PASSWORD || '',
        ssl: process.env.DB_SSL_CA ? { ca: fs.readFileSync(process.env.DB_SSL_CA) } : undefined,
        allowPublicKeyRetrieval: process.env.DB_ALLOW_PUBLIC_KEY === 'true',
        multipleStatements: true // only this setup script runs several statements at once
    });
    await connection.query("SET time_zone = '+00:00'");
    for (const file of files) {
        await connection.query(fs.readFileSync(path.join(__dirname, '..', 'db', file), 'utf8'));
        console.log('Applied db/' + file);
    }
    await connection.end();
    console.log('Database ready.');
})().catch(err => {
    console.error('Could not set up the database:', err.message);
    process.exit(1);
});