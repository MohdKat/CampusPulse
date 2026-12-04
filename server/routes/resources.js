const express = require("express");
const pool = require("../db");
const { loadUser } = require("../middleware/auth");
const { readText } = require("../utils/validate");
const estimateStatus = require("../services/directory-status");

const router = express.Router();

router.get("/", loadUser, async (req, res) => {
    res.set("Cache-Control", "private, no-store");
    const search = readText(req.query.q, "search", { optional: true, min: 0, max: 150 });
    const category = readText(req.query.category, "category", { optional: true, min: 0, max: 100 });
    const building = readText(req.query.building, "building", { optional: true, min: 0, max: 100 });

    const pattern = "%" + search.replace(/[!%_]/g, "!$&") + "%";
    const showInactive = res.locals.user?.role === "admin" ? 1 : 0;
    const [resources] = await pool.execute(
        `SELECT id, name, description, category, building, capacity, features, is_active
         FROM resources
         WHERE (? = 1 OR is_active = 1)
           AND (? = '' OR name LIKE ? ESCAPE '!' OR description LIKE ? ESCAPE '!')
           AND (? = '' OR category = ?)
           AND (? = '' OR building = ?)
         ORDER BY name, id`,
        [showInactive, search, pattern, pattern, category, category, building, building]
    );
    const [options] = await pool.execute(
        "SELECT DISTINCT category, building FROM resources WHERE ? = 1 OR is_active = 1",
        [showInactive]
    );
    const now = new Date();
    const entries = await Promise.all(resources.map(async resource => ({
        ...resource, status: await estimateStatus(resource.id, now)
    })));
    res.json({
        resources: entries,
        categories: [...new Set(options.map(row => row.category))].sort(),
        buildings: [...new Set(options.map(row => row.building))].sort()
    });
});

module.exports = router;
