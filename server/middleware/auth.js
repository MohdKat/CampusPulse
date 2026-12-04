const pool = require("../db");
const { HttpError } = require("./errors");

async function loadUser(req, res, next) {
    if (req.session.userId && !res.locals.user) {
        const [[user]] = await pool.execute(
            "SELECT id, name, email, role FROM users WHERE id = ?",
            [req.session.userId]
        );
        res.locals.user = user;
    }
    next();
}

function requireAuth(req, res, next) {
    return loadUser(req, res, () => {
        if (!res.locals.user) throw new HttpError(401, "Sign in required");
        next();
    });
}

function requireAdmin(req, res, next) {
    return requireAuth(req, res, () => {
        if (res.locals.user.role !== "admin") throw new HttpError(403, "Admin access required");
        next();
    });
}

module.exports = { loadUser, requireAuth, requireAdmin };
