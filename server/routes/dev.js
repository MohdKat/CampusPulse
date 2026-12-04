// DEVELOPMENT ONLY. Sign in as a seeded user without a password, so features can be
// tested before the real sign-in is merged. app.js never mounts this in production.
// Delete this file at the merge session, before submitting.
//
//   POST /api/dev/login-as  { "username": "sara" }
//   POST /api/dev/logout
const express = require('express');
const pool = require('../db');

const router = express.Router();

router.post('/dev/login-as', async (req, res, next) => {
    const username = req.body.username;
    if (typeof username !== 'string' || !/^[A-Za-z0-9_]{1,30}$/.test(username)) {
        return res.status(400).json({ error: 'Invalid username.' });
    }
    try {
        const [rows] = await pool.execute('SELECT id, username, role FROM users WHERE username = ?', [username]);
        if (rows.length === 0) {
            return res.status(404).json({ error: 'No such user.' });
        }
        const user = rows[0];
        // New session id on sign-in, as in the class login demo.
        req.session.regenerate(err => {
            if (err) return next(err);
            req.session.userId = user.id;
            req.session.username = user.username;
            req.session.role = user.role;
            req.session.save(err2 => {
                if (err2) return next(err2);
                res.json({ id: user.id, username: user.username, role: user.role });
            });
        });
    } catch (err) {
        next(err);
    }
});

router.post('/dev/logout', (req, res, next) => {
    req.session.destroy(err => {
        if (err) return next(err);
        res.clearCookie('sessionId', { httpOnly: true, sameSite: 'lax' });
        res.json({ ok: true });
    });
});

module.exports = router;