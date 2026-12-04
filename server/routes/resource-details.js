// Resource details (spec 4): the resource's information, its estimated status and its
// latest reports. Reports older than 120 minutes stay in the history but are marked
// expired, because the status no longer counts them (spec 7).
//
//   GET /api/resources/:id   -> {
//        id, name, category, building, description, capacity, features,
//        status:     { status, favorability, confidence, activeReports, lastReportAt, breakdown },
//        reports:    [{ id, condition, label, favorability, comment, author, createdAt,
//                       expired, confirms, disputes, myVote, isMine }]   newest first
//        signedIn:   true when a user is signed in
//        serverTime: the server's clock, so the page can say "6 min ago" without trusting
//                    the visitor's clock
//      }
//        400 invalid id      404 no such (active) resource
const express = require('express');
const pool = require('../db');
const { estimateStatus } = require('../services/estimate');
const { WINDOW_MINUTES } = require('../services/freshness');

const router = express.Router();

const HISTORY_LIMIT = 20;

router.get('/resources/:id', async (req, res, next) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ error: 'Invalid resource id.' });
    }
    const userId = req.session.userId || null;
    const now = new Date();

    try {
        const [rows] = await pool.execute(
            'SELECT id, name, category, building, description, capacity, features ' +
            'FROM resources WHERE id = ? AND is_active = 1', [id]);
        if (rows.length === 0) {
            return res.status(404).json({ error: 'Resource not found.' });
        }

        // Hidden (moderated) reports are left out. my_vote is this user's vote, if any.
        const [reports] = await pool.execute(
            `SELECT r.id, r.user_id, r.condition_code, c.label, c.favorability, r.comment,
                    r.created_at, u.username,
                    COALESCE(SUM(v.type = 'confirm'), 0) AS confirms,
                    COALESCE(SUM(v.type = 'dispute'), 0) AS disputes,
                    MAX(CASE WHEN v.user_id = ? THEN v.type END) AS my_vote
             FROM reports r
             JOIN conditions c ON c.category = r.category AND c.code = r.condition_code
             JOIN users u ON u.id = r.user_id
             LEFT JOIN votes v ON v.report_id = r.id
             WHERE r.resource_id = ? AND r.is_hidden = 0 AND r.created_at <= ?
             GROUP BY r.id, r.user_id, r.condition_code, c.label, c.favorability, r.comment,
                      r.created_at, u.username
             ORDER BY r.created_at DESC, r.id DESC
             LIMIT ${HISTORY_LIMIT}`,
            [userId, id, now]);

        const status = await estimateStatus(id, now);

        res.json({
            ...rows[0],
            status,
            reports: reports.map(r => ({
                id: r.id,
                condition: r.condition_code,
                label: r.label,
                favorability: r.favorability,
                comment: r.comment, // raw text: the page shows it with textContent
                author: r.username,
                createdAt: r.created_at,
                expired: now - r.created_at >= WINDOW_MINUTES * 60000,
                confirms: Number(r.confirms),
                disputes: Number(r.disputes),
                myVote: r.my_vote || null,
                isMine: userId !== null && r.user_id === userId
            })),
            signedIn: userId !== null,
            serverTime: now
        });
    } catch (err) {
        next(err);
    }
});

module.exports = router;
