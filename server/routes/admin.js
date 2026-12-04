// Administrator functions (spec 10): manage resources and moderate reports.
// app.js mounts this router under /api and already guards /api/admin with requireAdmin;
// every route below also names requireAdmin itself, so the role check stays attached
// to the route even if the mounting ever changes.
//
//   GET   /api/admin/reports                recent reports, hidden ones included
//   POST  /api/admin/resources              create a resource
//   PUT   /api/admin/resources/:id          replace a resource's editable fields
//   PATCH /api/admin/resources/:id/active   { active: true | false }
//   PATCH /api/admin/reports/:id            { hidden: true | false }
//
// The resource table on the admin page reuses GET /api/resources, which already
// includes inactive resources for admins.
const express = require("express");
const pool = require("../db");
const { requireAdmin } = require("../middleware/auth");
const { HttpError } = require("../middleware/errors");
const { readText } = require("../utils/validate");
const { estimateStatus } = require("../services/estimate");

const router = express.Router();

const CATEGORIES = ["Study area", "Computer lab", "Printer", "Cafeteria"];
const CAPACITY_MAX = 65535; // SMALLINT UNSIGNED
const RECENT_REPORTS = 30;
const WINDOW_MINUTES = 120;

function readId(value) {
    const id = Number(value);
    if (!Number.isInteger(id) || id <= 0) throw new HttpError(400, "Invalid id");
    return id;
}

function readFlag(body, name) {
    if (typeof body[name] !== "boolean") throw new HttpError(400, `${name} must be true or false`);
    return body[name];
}

function readCapacity(value) {
    if (value === undefined || value === null || value === "") return null;
    const capacity = Number(value);
    if (!Number.isInteger(capacity) || capacity < 0 || capacity > CAPACITY_MAX) {
        throw new HttpError(400, `Capacity must be a whole number from 0 to ${CAPACITY_MAX}`);
    }
    return capacity;
}

// Checks every field against the limits in db/schema.sql before touching the table,
// so bad input gets a clear 400 instead of a constraint error.
async function readResource(body) {
    const name = readText(body.name, "name (3 to 60 characters)", { min: 3, max: 60 });
    const category = body.category;
    if (!CATEGORIES.includes(category)) {
        throw new HttpError(400, "Category must be one of: " + CATEGORIES.join(", "));
    }
    const buildingInput = readText(body.building, "building", { max: 60 });
    // Store the canonical spelling from the buildings table. Its collation ignores case,
    // so "jafet" would pass the foreign key but break exact matches on the map.
    const [[building]] = await pool.execute("SELECT name FROM buildings WHERE name = ?", [buildingInput]);
    if (!building) throw new HttpError(400, "Unknown building");
    return {
        name,
        category,
        building: building.name,
        description: readText(body.description, "description (up to 300 characters)", { optional: true, min: 0, max: 300 }),
        capacity: readCapacity(body.capacity),
        features: readText(body.features, "features (up to 200 characters)", { optional: true, min: 0, max: 200 })
    };
}

async function findResource(id) {
    const [[resource]] = await pool.execute(
        `SELECT id, name, category, building, description, capacity, features, is_active
         FROM resources WHERE id = ?`, [id]);
    if (!resource) throw new HttpError(404, "Resource not found");
    return resource;
}

function duplicateAsConflict(err) {
    if (err.code === "ER_DUP_ENTRY") {
        throw new HttpError(409, "A resource with this name already exists in that building");
    }
    throw err;
}

router.get("/admin/reports", requireAdmin, async (req, res) => {
    res.set("Cache-Control", "private, no-store");
    const now = new Date();
    const [reports] = await pool.execute(
        `SELECT r.id, r.resource_id, s.name AS resource_name, s.building, c.label,
                r.comment, u.username, r.is_hidden, r.created_at
         FROM reports r
         JOIN resources s ON s.id = r.resource_id
         JOIN conditions c ON c.category = r.category AND c.code = r.condition_code
         JOIN users u ON u.id = r.user_id
         ORDER BY r.created_at DESC, r.id DESC
         LIMIT ${RECENT_REPORTS}`);
    res.json({
        reports: reports.map(r => ({
            id: r.id,
            resourceId: r.resource_id,
            resourceName: r.resource_name,
            building: r.building,
            label: r.label,
            comment: r.comment, // raw text: the page shows it with textContent
            author: r.username,
            hidden: r.is_hidden === 1,
            createdAt: r.created_at,
            expired: now - r.created_at >= WINDOW_MINUTES * 60000
        }))
    });
});

router.post("/admin/resources", requireAdmin, async (req, res) => {
    const resource = await readResource(req.body ?? {});
    const [result] = await pool.execute(
        `INSERT INTO resources (name, category, building, description, capacity, features)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [resource.name, resource.category, resource.building,
            resource.description, resource.capacity, resource.features]
    ).catch(duplicateAsConflict);
    res.status(201).json({ resource: await findResource(result.insertId) });
});

router.put("/admin/resources/:id", requireAdmin, async (req, res) => {
    const id = readId(req.params.id);
    await findResource(id);
    const resource = await readResource(req.body ?? {});
    await pool.execute(
        `UPDATE resources
         SET name = ?, category = ?, building = ?, description = ?, capacity = ?, features = ?
         WHERE id = ?`,
        [resource.name, resource.category, resource.building,
            resource.description, resource.capacity, resource.features, id]
    ).catch(err => {
        // A resource that already has reports cannot change category: each report's
        // condition belongs to the old category (composite foreign key on reports).
        if (err.code === "ER_ROW_IS_REFERENCED_2") {
            throw new HttpError(409, "This resource has reports, so its category cannot change");
        }
        duplicateAsConflict(err);
    });
    res.json({ resource: await findResource(id) });
});

router.patch("/admin/resources/:id/active", requireAdmin, async (req, res) => {
    const id = readId(req.params.id);
    const active = readFlag(req.body ?? {}, "active");
    const [result] = await pool.execute("UPDATE resources SET is_active = ? WHERE id = ?", [active, id]);
    if (result.affectedRows === 0) throw new HttpError(404, "Resource not found");
    res.json({ resource: await findResource(id) });
});

router.patch("/admin/reports/:id", requireAdmin, async (req, res) => {
    const id = readId(req.params.id);
    const hidden = readFlag(req.body ?? {}, "hidden");
    const [[report]] = await pool.execute("SELECT resource_id FROM reports WHERE id = ?", [id]);
    if (!report) throw new HttpError(404, "Report not found");
    await pool.execute("UPDATE reports SET is_hidden = ? WHERE id = ?", [hidden, id]);
    // Hiding is reversible moderation: the row stays, but estimateStatus() skips it.
    res.json({
        report: { id, hidden },
        resourceId: report.resource_id,
        status: await estimateStatus(report.resource_id, new Date())
    });
});

module.exports = router;
