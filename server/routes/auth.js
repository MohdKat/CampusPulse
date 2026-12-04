const express = require("express");
const bcrypt = require("bcrypt");
const { randomBytes, scrypt, timingSafeEqual } = require("node:crypto");
const { promisify } = require("node:util");
const pool = require("../db");
const { HttpError } = require("../middleware/errors");
const { readText } = require("../utils/validate");
const { loadUser, requireAuth } = require("../middleware/auth");

const router = express.Router();
const cost = 12;
const dummyHash = bcrypt.hashSync(randomBytes(32).toString("hex"), cost);
const deriveKey = promisify(scrypt);

function credentials(body, minimumPasswordLength) {
    const email = readText(body?.email, "email", { max: 254 }).toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, "Invalid email");
    const password = readText(body?.password, "password", {
        min: minimumPasswordLength, max: 128, trim: false
    });
    return { email, password };
}

async function matchesPassword(password, hash) {
    const legacy = /^([a-f0-9]{32}):([a-f0-9]{128})$/.exec(hash);
    if (legacy) {
        const key = await deriveKey(password, legacy[1], 64);
        return timingSafeEqual(key, Buffer.from(legacy[2], "hex"));
    }
    if (Buffer.byteLength(password, "utf8") > 72) return false;
    return bcrypt.compare(password, hash);
}

router.use((req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
});

router.post("/register", async (req, res) => {
    const { email, password } = credentials(req.body, 8);
    const name = readText(req.body?.name, "name", { max: 100 });
    if (Buffer.byteLength(password, "utf8") > 72) throw new HttpError(400, "Password exceeds 72 bytes");
    const hash = await bcrypt.hash(password, cost);
    try {
        const [result] = await pool.execute(
            "INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, 'user')",
            [name, email, hash]
        );
        res.status(201).json({ user: { id: result.insertId, name, email, role: "user" } });
    } catch (err) {
        if (err.code === "ER_DUP_ENTRY") throw new HttpError(409, "Email already registered");
        throw err;
    }
});

router.post("/login", async (req, res) => {
    const { email, password } = credentials(req.body, 1);
    const [[row]] = await pool.execute(
        "SELECT id, name, email, role, password_hash FROM users WHERE email = ?",
        [email]
    );
    const { password_hash: hash = dummyHash, ...user } = row || {};
    if (!await matchesPassword(password, hash) || !row) {
        throw new HttpError(401, "Invalid email or password");
    }

    await new Promise((resolve, reject) => req.session.regenerate(err => err ? reject(err) : resolve()));
    req.session.userId = user.id;
    req.session.role = user.role;
    await new Promise((resolve, reject) => req.session.save(err => err ? reject(err) : resolve()));
    res.json({ user });
});

router.post("/logout", requireAuth, async (req, res) => {
    await new Promise((resolve, reject) => req.session.destroy(err => err ? reject(err) : resolve()));
    res.clearCookie("campus.sid");
    res.json({ ok: true });
});

router.get("/me", loadUser, (req, res) => res.json({ user: res.locals.user ?? null }));

module.exports = router;
