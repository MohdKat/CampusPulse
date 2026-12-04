require("dotenv").config({ quiet: true });

const { existsSync } = require("node:fs");
const path = require("node:path");
const express = require("express");
const pool = require("./db");
const session = require("express-session");
const MySQLStore = require("express-mysql-session")(session);
const { requireAuth, requireAdmin } = require("./middleware/auth");
const { apiNotFound, errorHandler } = require("./middleware/errors");
const accountsDirectoryRouter = require("./routes/accounts-directory");

const isProduction = process.env.NODE_ENV === "production";
if (!process.env.SESSION_SECRET) throw new Error("SESSION_SECRET is missing");

const app = express();
app.disable("x-powered-by");
if (process.env.TRUST_PROXY) {
    app.set("trust proxy", process.env.TRUST_PROXY);
} else if (isProduction) {
    app.set("trust proxy", 1);
}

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

app.use("/api", express.json({ limit: "16kb" }));
app.use("/api", express.urlencoded({ extended: false, limit: "16kb" }));
app.use("/api", session({
    name: "sessionId",
    secret: process.env.SESSION_SECRET,
    store: new MySQLStore({ createDatabaseTable: false }, pool),
    resave: false,
    saveUninitialized: false,
    cookie: {
        httpOnly: true,
        sameSite: "lax",
        secure: isProduction,
        maxAge: 30 * 60 * 1000
    }
}));

app.post("/api/resources/:id/reports", requireAuth);
app.use("/api/admin", requireAdmin);
app.use("/api", accountsDirectoryRouter);

// Each teammate router defines paths relative to /api.
const featureRouters = [
    "reports", "resource-details",
    "votes", "dashboard", "recommendations",
    "admin", "buildings"
];
if (!isProduction) featureRouters.push("dev");

for (const name of featureRouters) {
    const file = path.join(__dirname, "routes", name + ".js");
    if (existsSync(file)) app.use("/api", require(file));
}

app.use("/api", apiNotFound);
app.get("/directory.html", (req, res) => {
    const query = req.originalUrl.indexOf("?");
    res.redirect(query === -1 ? "/" : "/" + req.originalUrl.slice(query));
});
app.use(express.static(path.join(__dirname, "..", "public")));
app.use(errorHandler);

const port = Number(process.env.PORT || 3000);
const server = app.listen(port, () => console.log(`Server running on port ${server.address().port}`));
