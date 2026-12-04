// Crowdsourced observations (spec 5): the conditions a resource offers, and submitting a report.
// Every rule is enforced here on the server; the form only makes them friendlier.
//
//   GET  /api/resources/:id/conditions   -> { resourceId, category, conditions: [{ code, label }] }
//   POST /api/resources/:id/reports      { condition, comment } -> 201 { report, status }
//        400 invalid input or a condition from another category
//        401 not signed in            404 no such (active) resource
//        409 same user, same resource, within 10 minutes
const express = require('express');
const pool = require('../db');
const { requireAuth } = require('../middleware/auth');
const { estimateStatus } = require('../services/estimate');

const router = express.Router();

const DUPLICATE_MINUTES = 10;
const COMMENT_MAX = 300;
const CODE_PATTERN = /^[a-z_]{2,30}$/; // same rule as conditions.code in schema.sql

function parseId(value) {
    const id = Number(value);
    return Number.isInteger(id) && id > 0 ? id : null;
}

// The choices the report form offers for this resource's category.
router.get('/resources/:id/conditions', async (req, res, next) => {
    const resourceId = parseId(req.params.id);
    if (resourceId === null) {
        return res.status(400).json({ error: 'Invalid resource id.' });
    }
    try {
        const [resources] = await pool.execute(
            'SELECT category FROM resources WHERE id = ? AND is_active = 1', [resourceId]);
        if (resources.length === 0) {
            return res.status(404).json({ error: 'Resource not found.' });
        }
        const category = resources[0].category;
        const [conditions] = await pool.execute(
            'SELECT code, label FROM conditions WHERE category = ? ORDER BY sort_order', [category]);
        res.json({ resourceId, category, conditions });
    } catch (err) {
        next(err);
    }
});

router.post('/resources/:id/reports', requireAuth, async (req, res, next) => {
    const resourceId = parseId(req.params.id);
    const userId = req.session.userId;
    const body = req.body || {};
    const condition = body.condition;
    let comment = body.comment;

    // 1. Check the input itself.
    if (resourceId === null) {
        return res.status(400).json({ error: 'Invalid resource id.' });
    }
    if (typeof condition !== 'string' || !CODE_PATTERN.test(condition)) {
        return res.status(400).json({ error: 'Choose one of the listed conditions.' });
    }
    if (comment === undefined || comment === null) comment = '';
    if (typeof comment !== 'string') {
        return res.status(400).json({ error: 'The comment must be text.' });
    }
    comment = comment.trim();
    if (comment.length > COMMENT_MAX) {
        return res.status(400).json({ error: `The comment can be at most ${COMMENT_MAX} characters.` });
    }

    // 2. Check it against the database, inside one transaction.
    const now = new Date(); // the server's time, never the browser's
    let connection;
    try {
        connection = await pool.getConnection();
        await connection.beginTransaction();

        // Lock this user's row first, so two submissions sent at the same moment are
        // checked one after the other and cannot both slip past the 10-minute rule.
        await connection.execute('SELECT id FROM users WHERE id = ? FOR UPDATE', [userId]);

        const [resources] = await connection.execute(
            'SELECT category FROM resources WHERE id = ? AND is_active = 1', [resourceId]);
        if (resources.length === 0) {
            await connection.rollback();
            return res.status(404).json({ error: 'Resource not found.' });
        }
        const category = resources[0].category;

        // The condition must belong to this resource's category (a cafeteria has no "Working").
        const [conditions] = await connection.execute(
            'SELECT label FROM conditions WHERE category = ? AND code = ?', [category, condition]);
        if (conditions.length === 0) {
            await connection.rollback();
            return res.status(400).json({ error: `That condition does not apply to a ${category.toLowerCase()}.` });
        }

        const since = new Date(now.getTime() - DUPLICATE_MINUTES * 60000);
        const [recent] = await connection.execute(
            'SELECT created_at FROM reports WHERE user_id = ? AND resource_id = ? AND created_at > ? ' +
            'ORDER BY created_at DESC LIMIT 1 FOR UPDATE', // a locking read sees the newest rows
            [userId, resourceId, since]);
        if (recent.length > 0) {
            await connection.rollback();
            const waitSeconds = Math.ceil(
                (recent[0].created_at.getTime() + DUPLICATE_MINUTES * 60000 - now.getTime()) / 1000);
            const waitMinutes = Math.ceil(waitSeconds / 60);
            res.set('Retry-After', String(waitSeconds));
            return res.status(409).json({
                error: `You already reported this resource in the last ${DUPLICATE_MINUTES} minutes. ` +
                       `Try again in ${waitMinutes} minute${waitMinutes === 1 ? '' : 's'}.`,
                retryAfterSeconds: waitSeconds
            });
        }

        const savedComment = comment === '' ? null : comment;
        const [result] = await connection.execute(
            'INSERT INTO reports (user_id, resource_id, category, condition_code, comment, created_at) ' +
            'VALUES (?, ?, ?, ?, ?, ?)',
            [userId, resourceId, category, condition, savedComment, now]);
        await connection.commit();

        // Answer with the saved report and the resource's new estimated status.
        const status = await estimateStatus(resourceId, now);
        res.status(201).json({
            report: {
                id: result.insertId,
                condition,
                label: conditions[0].label,
                comment: savedComment,
                createdAt: now
            },
            status
        });
    } catch (err) {
        if (connection) await connection.rollback().catch(() => {});
        next(err);
    } finally {
        if (connection) connection.release();
    }
});

module.exports = router;