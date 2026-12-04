// Campus map API (spec 11, creative extension).
//
//   GET /api/buildings -> { buildings: [{ name, resourceCount, favorable, neutral,
//                                         unfavorable, unknown }] }
//
// Every row of the buildings table is returned, including buildings with no active
// resources (all counts 0). Each active resource is estimated with the shared
// estimateStatus(), the same call the directory and dashboard make, and counted by
// its favorability: 1 -> favorable, 0 -> neutral, -1 -> unfavorable, null -> unknown.
// Neutral ("Moderate", "Few free PCs") and Unknown (no report in 120 minutes) stay apart.
const express = require("express");
const pool = require("../db");
const { estimateStatus } = require("../services/estimate");

const router = express.Router();

const BUCKETS = { 1: "favorable", 0: "neutral", "-1": "unfavorable" };

router.get("/buildings", async (req, res) => {
    res.set("Cache-Control", "no-store");
    const [rows] = await pool.execute(
        `SELECT b.name AS building, r.id AS resource_id
         FROM buildings b
         LEFT JOIN resources r ON r.building = b.name AND r.is_active = 1
         ORDER BY b.name, r.id`);

    const byName = new Map();
    for (const row of rows) {
        if (!byName.has(row.building)) {
            byName.set(row.building, {
                name: row.building, resourceCount: 0,
                favorable: 0, neutral: 0, unfavorable: 0, unknown: 0
            });
        }
    }

    const now = new Date();
    const resources = rows.filter(row => row.resource_id !== null);
    const estimates = await Promise.all(resources.map(row => estimateStatus(row.resource_id, now)));
    resources.forEach((row, i) => {
        const building = byName.get(row.building);
        building.resourceCount += 1;
        building[BUCKETS[estimates[i].favorability] ?? "unknown"] += 1;
    });

    res.json({ buildings: [...byName.values()], generatedAt: now });
});

module.exports = router;
