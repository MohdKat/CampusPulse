// Resource details (spec 4). Push 3 adds the estimated status and the report history here.
//
//   GET /api/resources/:id   -> { id, name, category, building, description, capacity, features }
//        400 invalid id      404 no such (active) resource
const express = require('express');
const pool = require('../db');

const router = express.Router();

router.get('/resources/:id', async (req, res, next) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ error: 'Invalid resource id.' });
    }
    try {
        const [rows] = await pool.execute(
            'SELECT id, name, category, building, description, capacity, features ' +
            'FROM resources WHERE id = ? AND is_active = 1', [id]);
        if (rows.length === 0) {
            return res.status(404).json({ error: 'Resource not found.' });
        }
        res.json(rows[0]);
    } catch (err) {
        next(err);
    }
});

module.exports = router;
