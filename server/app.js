require("dotenv").config({ quiet: true });

const express = require("express");
const pool = require("./db");
const session = require("express-session");
const MySQLStore = require("express-mysql-session")(session);
const { existsSync } = require("node:fs");
const { requireAuth, requireAdmin } = require("./middleware/auth");
const path = require("node:path");
const { apiNotFound, errorHandler } = require("./middleware/errors");
const accountsDirectoryRouter = require("./routes/accounts-directory");

const app = express();
app.disable("x-powered-by");
if (process.env.TRUST_PROXY) app.set("trust proxy", process.env.TRUST_PROXY);
app.get("/api/ping", (req, res) => res.json({ ok: true }));

app.get("/api/health", async (req, res) => {
    try {
        await pool.query("SELECT 1");
        res.json({ ok: true });
    } catch (err) {
        console.error("MySQL health check failed:", err.code);
        res.status(503).json({ error: "Database unavailable" });
    }
});

if (!process.env.SESSION_SECRET) {
    throw new Error("SESSION_SECRET is missing");
}

const sessionStore = new MySQLStore({ createDatabaseTable: true }, pool);
app.use("/api", express.json({ limit: "16kb" }));
app.use("/api", session({
    name: "campus.sid",
    secret: process.env.SESSION_SECRET,
    store: sessionStore,
    resave: false,
    saveUninitialized: false,
    cookie: {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        maxAge: 8 * 60 * 60 * 1000
    }
}));

// Teammate routers can land independently and use API-relative paths.
function featureRouter(...names) {
    const router = express.Router();
    for (const name of names) {
        const modulePath = path.join(__dirname, "routes", name + ".js");
        if (existsSync(modulePath)) router.use(require(modulePath));
    }
    return router;
}

app.post("/api/resources/:id/reports", requireAuth);
app.use("/api/admin", requireAdmin);
app.use("/api", featureRouter("reports", "resource-details"));
app.use("/api", accountsDirectoryRouter);
app.use("/api", featureRouter("votes", "dashboard", "recommendations"));
app.use("/api", featureRouter("admin", "buildings"));
app.use("/api", apiNotFound);
app.get("/directory.html", (req, res) => {
    const query = req.originalUrl.indexOf("?");
    res.redirect(query === -1 ? "/" : "/" + req.originalUrl.slice(query));
});
app.use(express.static(path.join(__dirname, "..", "public")));
app.use(errorHandler);

const port = Number(process.env.PORT || 3000);
const server = app.listen(port, () => console.log("Server running on port", server.address().port));
