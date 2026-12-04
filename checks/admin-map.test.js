// Admin functions (#15) and the campus map API (#16) against a real MySQL database.
// Same approach as checks/mysql.test.js: a throwaway database, the shared schema and
// seed, and the real server started as a child process. Needs the MySQL settings in .env.
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const { randomBytes } = require("node:crypto");
const { once } = require("node:events");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");
const mysql = require("mysql2/promise");

const root = path.resolve(__dirname, "..");
require("dotenv").config({ path: path.join(root, ".env"), quiet: true });

test("admin functions and campus map API", { timeout: 60000 }, async t => {
    const database = `campus_check_admin_${randomBytes(8).toString("hex")}`;
    const connection = await mysql.createConnection({
        host: process.env.DB_HOST || "localhost",
        port: Number(process.env.DB_PORT || 3306),
        user: process.env.DB_USER || "root",
        password: process.env.DB_PASSWORD || "",
        ssl: process.env.DB_SSL_CA ? { ca: readFileSync(process.env.DB_SSL_CA) } : undefined,
        multipleStatements: true
    }).catch(error => { throw new Error("MySQL connection failed: " + error.code); });
    let child;
    let created = false;
    let base;
    const cookies = {};

    async function startServer() {
        child = spawn(process.execPath, ["server/app.js"], {
            cwd: root,
            env: { ...process.env, DB_NAME: database, NODE_ENV: "test", PORT: "0", SESSION_SECRET: randomBytes(32).toString("hex") }
        });
        base = await new Promise((resolve, reject) => {
            const timer = setTimeout(() => reject(new Error("Server startup timed out")), 5000);
            let output = "";
            child.stdout.on("data", chunk => {
                output += chunk;
                const match = output.match(/Server running on port (\d+)/);
                if (match) {
                    clearTimeout(timer);
                    resolve("http://127.0.0.1:" + match[1]);
                }
            });
            child.once("exit", () => {
                clearTimeout(timer);
                reject(new Error("Server exited during startup"));
            });
        });
    }

    async function applyFixture(file) {
        const sql = readFileSync(path.join(root, "db", file), "utf8");
        const [, statements] = sql.split(/^USE campus_pulse;\r?$/m);
        await connection.query(statements);
    }

    // call("POST", "/api/...", 201, { as: "admin", body: {...} }) -> parsed JSON
    async function call(method, route, status, { as, body } = {}) {
        const headers = {};
        if (as) headers.Cookie = cookies[as];
        if (body !== undefined) headers["Content-Type"] = "application/json";
        const response = await fetch(base + route, {
            method, headers, body: body === undefined ? undefined : JSON.stringify(body)
        });
        const data = await response.json();
        assert.equal(response.status, status, `${method} ${route} -> ${JSON.stringify(data)}`);
        return data;
    }

    async function signIn(username) {
        const response = await fetch(base + "/api/auth/login", {
            method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username, password: username + "278" })
        });
        assert.equal(response.status, 200);
        cookies[username] = response.headers.get("set-cookie").split(";")[0];
    }

    async function row(sql, params) {
        const [[result]] = await connection.execute(sql, params);
        return result;
    }

    const visibleIds = async () => (await call("GET", "/api/resources", 200)).resources.map(r => r.id);
    const statusOf = async id => (await call("GET", `/api/resources/${id}`, 200)).status;
    const building = async name => (await call("GET", "/api/buildings", 200)).buildings.find(b => b.name === name);

    try {
        await connection.query("CREATE DATABASE ?? CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci", [database]);
        created = true;
        await connection.query("USE ??", [database]);
        await connection.query("SET time_zone = '+00:00'");
        await applyFixture("schema.sql");
        await applyFixture("seed.sql");
        await startServer();
        await signIn("admin");
        await signIn("sara");

        const valid = {
            name: "Jafet Group Room", category: "Study area", building: "Jafet",
            description: "Bookable room for group work.", capacity: 8, features: "Whiteboard, Screen"
        };

        await t.test("visitors get 401 and regular users get 403 on every admin route", async () => {
            const routes = [
                ["GET", "/api/admin/reports"],
                ["POST", "/api/admin/resources", valid],
                ["PUT", "/api/admin/resources/1", valid],
                ["PATCH", "/api/admin/resources/1/active", { active: false }],
                ["PATCH", "/api/admin/reports/1", { hidden: true }]
            ];
            for (const [method, route, body] of routes) {
                await call(method, route, 401, { body });
                await call(method, route, 403, { as: "sara", body });
            }
            assert.equal((await row("SELECT COUNT(*) AS n FROM resources WHERE name = ?", [valid.name])).n, 0);
            assert.equal((await row("SELECT is_active FROM resources WHERE id = 1")).is_active, 1);
            assert.equal((await row("SELECT is_hidden FROM reports WHERE id = 1")).is_hidden, 0);
        });

        let createdId;
        await t.test("an admin creates a resource", async () => {
            const { resource } = await call("POST", "/api/admin/resources", 201, { as: "admin", body: valid });
            createdId = resource.id;
            assert.deepEqual(
                await row("SELECT name, category, building, description, capacity, features, is_active FROM resources WHERE id = ?", [createdId]),
                { ...valid, is_active: 1 });
            assert.ok((await visibleIds()).includes(createdId), "new resource is in the directory");
        });

        await t.test("invalid input is rejected with 400 and nothing is stored", async () => {
            const before = (await row("SELECT COUNT(*) AS n FROM resources")).n;
            const cases = [
                undefined,                                   // no body at all
                { ...valid, name: "ab" },                    // too short
                { ...valid, name: "x".repeat(61) },          // too long
                { ...valid, name: undefined },               // missing
                { ...valid, category: "Gym" },               // not one of the four
                { ...valid, building: "Library Tower" },     // not a campus building
                { ...valid, description: "d".repeat(301) },
                { ...valid, features: "f".repeat(201) },
                { ...valid, capacity: -1 },
                { ...valid, capacity: 2.5 },
                { ...valid, capacity: 70000 }
            ];
            for (const body of cases) {
                const { error } = await call("POST", "/api/admin/resources", 400, { as: "admin", body });
                assert.ok(error);
            }
            assert.equal((await row("SELECT COUNT(*) AS n FROM resources")).n, before);
        });

        await t.test("building names are stored with the canonical spelling", async () => {
            const { resource } = await call("POST", "/api/admin/resources", 201, {
                as: "admin", body: { name: "Van Dyck Annex", category: "Printer", building: "van dyck" }
            });
            assert.equal(resource.building, "Van Dyck");
            assert.equal(resource.capacity, null);
        });

        await t.test("duplicate resources get 409", async () => {
            await call("POST", "/api/admin/resources", 409, { as: "admin", body: valid });
            await call("POST", "/api/admin/resources", 409, { as: "admin", body: { ...valid, name: "JAFET GROUP ROOM" } });
            await call("PUT", `/api/admin/resources/${createdId}`, 409, {
                as: "admin", body: { ...valid, name: "Jafet Main Reading Room" }
            });
        });

        await t.test("an admin edits a resource", async () => {
            const edited = { ...valid, name: "Jafet Group Room B", capacity: 10, features: "Whiteboard" };
            const { resource } = await call("PUT", `/api/admin/resources/${createdId}`, 200, { as: "admin", body: edited });
            assert.equal(resource.name, "Jafet Group Room B");
            assert.equal((await row("SELECT capacity FROM resources WHERE id = ?", [createdId])).capacity, 10);
            await call("PUT", "/api/admin/resources/99999", 404, { as: "admin", body: edited });
            await call("PUT", "/api/admin/resources/abc", 400, { as: "admin", body: edited });
            // Resource 1 has reports, so moving it to another category would orphan their conditions.
            const [[one]] = await connection.execute("SELECT name, building FROM resources WHERE id = 1");
            await call("PUT", "/api/admin/resources/1", 409, {
                as: "admin", body: { ...valid, name: one.name, building: one.building, category: "Printer" }
            });
        });

        await t.test("deactivating hides a resource from visitors; activating brings it back", async () => {
            const fiskBefore = await building("Fisk");
            await call("PATCH", "/api/admin/resources/4/active", 200, { as: "admin", body: { active: false } });
            assert.ok(!(await visibleIds()).includes(4), "visitor directory");
            const forSara = (await call("GET", "/api/resources?building=Fisk", 200, { as: "sara" })).resources.map(r => r.id);
            assert.ok(!forSara.includes(4), "regular user directory");
            await call("GET", "/api/resources/4", 404);
            const admins = (await call("GET", "/api/resources", 200, { as: "admin" })).resources;
            assert.equal(admins.find(r => r.id === 4).is_active, 0, "admins still see it, marked inactive");
            assert.equal((await building("Fisk")).resourceCount, fiskBefore.resourceCount - 1);

            await call("PATCH", "/api/admin/resources/4/active", 400, { as: "admin", body: { active: "no" } });
            await call("PATCH", "/api/admin/resources/99999/active", 404, { as: "admin", body: { active: true } });
            await call("PATCH", "/api/admin/resources/4/active", 200, { as: "admin", body: { active: true } });
            assert.ok((await visibleIds()).includes(4));
        });

        await t.test("hiding a report removes it from the status; unhiding restores it", async () => {
            // West Hall Cafeteria (11): 12-min "Long wait" (report 13) vs 100-min "Short wait".
            assert.equal((await statusOf(11)).status, "Long wait");
            const hidden = await call("PATCH", "/api/admin/reports/13", 200, { as: "admin", body: { hidden: true } });
            assert.equal(hidden.status.status, "Short wait");
            assert.equal((await statusOf(11)).status, "Short wait");
            const history = (await call("GET", "/api/resources/11", 200)).reports.map(r => r.id);
            assert.ok(!history.includes(13), "hidden report leaves the public history");
            const listed = (await call("GET", "/api/admin/reports", 200, { as: "admin" })).reports.find(r => r.id === 13);
            assert.equal(listed.hidden, true, "admins still see it");

            const shown = await call("PATCH", "/api/admin/reports/13", 200, { as: "admin", body: { hidden: false } });
            assert.equal(shown.status.status, "Long wait");
            await call("PATCH", "/api/admin/reports/13", 400, { as: "admin", body: { hidden: 1 } });
            await call("PATCH", "/api/admin/reports/99999", 404, { as: "admin", body: { hidden: true } });
        });

        await t.test("GET /api/buildings returns every building with its status mix", async () => {
            const { buildings } = await call("GET", "/api/buildings", 200);
            const [names] = await connection.query("SELECT name FROM buildings ORDER BY name");
            assert.deepEqual(buildings.map(b => b.name), names.map(n => n.name));
            for (const empty of ["Nicely", "College Hall"]) {
                assert.deepEqual(buildings.find(b => b.name === empty),
                    { name: empty, resourceCount: 0, favorable: 0, neutral: 0, unfavorable: 0, unknown: 0 });
            }
            const [active] = await connection.query("SELECT building, COUNT(*) AS n FROM resources WHERE is_active = 1 GROUP BY building");
            for (const b of buildings) {
                assert.equal(b.favorable + b.neutral + b.unfavorable + b.unknown, b.resourceCount, b.name);
                assert.equal(b.resourceCount, Number(active.find(a => a.building === b.name)?.n ?? 0), b.name);
            }
            // Fisk: printer "Low paper/toner" is neutral; the snack bar and study corner have no
            // recent report, so they are Unknown. Neutral and Unknown stay separate.
            const fisk = buildings.find(b => b.name === "Fisk");
            assert.equal(fisk.neutral, 1);
            assert.equal(fisk.unknown, 2);
        });

        await t.test("a new report changes the building's status mix", async () => {
            const before = await building("Fisk");
            await call("POST", "/api/resources/13/reports", 201, { as: "sara", body: { condition: "short_wait" } });
            const after = await building("Fisk");
            assert.equal(after.unknown, before.unknown - 1);
            assert.equal(after.favorable, before.favorable + 1);
        });
    } finally {
        if (child && child.exitCode === null) {
            const exited = once(child, "exit");
            child.kill();
            await exited;
        }
        try {
            if (created) await connection.query("DROP DATABASE ??", [database]);
        } finally {
            await connection.end();
        }
    }
});
