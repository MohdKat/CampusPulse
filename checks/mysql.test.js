const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const { randomBytes } = require("node:crypto");
const { once } = require("node:events");
const { readFileSync } = require("node:fs");
const { readFile } = require("node:fs/promises");
const path = require("node:path");
const { test } = require("node:test");
const mysql = require("mysql2/promise");

const root = path.resolve(__dirname, "..");
require("dotenv").config({ path: path.join(root, ".env"), quiet: true });

test("CampusPulse HTTP and MySQL integration", { timeout: 30000 }, async t => {
    const database = `campus_check_${randomBytes(8).toString("hex")}`;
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
    let cookie = "";
    const env = {
        ...process.env, DB_NAME: database, NODE_ENV: "test", PORT: "0",
        SESSION_SECRET: randomBytes(32).toString("hex")
    };

    async function stop() {
        if (!child || child.exitCode !== null || child.signalCode !== null) return;
        const exited = once(child, "exit");
        child.kill();
        await exited;
    }

    async function start(overrides = {}) {
        child = spawn(process.execPath, ["server/app.js"], { cwd: root, env: { ...env, ...overrides } });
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
            child.once("error", error => {
                clearTimeout(timer);
                reject(error);
            });
        });
    }

    async function request(route, status, { body, method, signedIn = false, headers = {} } = {}) {
        if (signedIn) headers.Cookie = cookie;
        if (body !== undefined) headers["Content-Type"] = "application/json";
        const response = await fetch(base + route, { headers, method, body: JSON.stringify(body) });
        assert.equal(response.status, status, route);
        return response;
    }

    async function applyFixture(file) {
        const sql = await readFile(path.join(root, "db", file), "utf8");
        const [, statements] = sql.split(/^USE campus_pulse;\r?$/m);
        assert.ok(statements, "Expected the shared SQL to select its database");
        await connection.query(statements);
    }

    try {
        await connection.query("CREATE DATABASE ?? CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci", [database]);
        created = true;
        await connection.query("USE ??", [database]);
        await connection.query("SET time_zone = '+00:00'");
        await applyFixture("schema.sql");
        await connection.execute(
            "INSERT INTO resources (name, description, category, building) VALUES (?, ?, ?, ?), (?, ?, ?, ?), (?, ?, ?, ?)",
            ["Quiet Room", "Study desks", "Study area", "Jafet",
                "Media Room", "Editing stations", "Computer lab", "Jafet",
                "Study Hall", "Quiet desks", "Study area", "Fisk"]
        );
        await connection.execute("INSERT INTO resources (name, description, category, building, is_active) VALUES (?, ?, ?, ?, 0)", ["Closed Room", "Closed desks", "Study area", "Bechtel"]);
        await start();

        await t.test("health, static pages, and JSON errors", async () => {
            assert.deepEqual(await (await request("/api/health", 200)).json(), { ok: true });
            for (const page of ["login.html", "register.html", "", "resource.html", "js/api.js", "js/ui.js", "css/styles.css"]) {
                await request("/" + page, 200);
            }
            assert.deepEqual(await (await request("/api/nonexistent", 404)).json(), { error: "API route not found" });
            const response = await fetch(base + "/api/auth/login", {
                method: "POST", headers: { "Content-Type": "application/json" }, body: "{"
            });
            assert.equal(response.status, 400);
            assert.deepEqual(await response.json(), { error: "Invalid JSON" });
        });

        const credentials = { username: "test_student", password: "example-password" };
        await t.test("registration, password hash, invalid login, and server roles", async () => {
            assert.deepEqual(await (await request("/api/auth/me", 200)).json(), { user: null });
            await request("/api/auth/logout", 401, { method: "POST" });
            await request("/api/resources/1/reports", 401, { method: "POST" });
            await request("/api/admin/resources", 401, { method: "POST" });
            const registration = await request("/api/auth/register", 201, {
                method: "POST", body: { ...credentials, role: "admin" }
            });
            const { user: registered } = await registration.json();
            assert.equal(registered.username, credentials.username);
            assert.equal(registered.role, "user");
            assert.equal(Object.hasOwn(registered, "password_hash"), false);
            const [[user]] = await connection.execute("SELECT password_hash FROM users WHERE username = ?", [credentials.username]);
            assert.match(user.password_hash, /^\$2b\$12\$/);
            await request("/api/auth/register", 409, {
                method: "POST", body: { ...credentials, username: credentials.username.toUpperCase() }
            });
            for (const invalid of [
                { ...credentials, password: "wrong" },
                { ...credentials, username: "unknown_student" }
            ]) {
                const denied = await request("/api/auth/login", 401, { method: "POST", body: invalid });
                assert.deepEqual(await denied.json(), { error: "Invalid username or password" });
                assert.equal(denied.headers.has("set-cookie"), false);
            }
            const login = await request("/api/auth/login", 200, { method: "POST", body: credentials });
            cookie = login.headers.get("set-cookie").split(";")[0];
            assert.match(cookie, /^sessionId=/);
            const secondLogin = await request("/api/auth/login", 200, { method: "POST", body: credentials, signedIn: true });
            const oldCookie = cookie;
            cookie = secondLogin.headers.get("set-cookie").split(";")[0];
            assert.notEqual(cookie, oldCookie);
            assert.deepEqual(await (await fetch(base + "/api/auth/me", { headers: { Cookie: oldCookie } })).json(), { user: null });
            await request("/api/admin/resources", 403, { method: "POST", signedIn: true });
            await connection.execute("UPDATE users SET role = 'admin' WHERE username = ?", [credentials.username]);
            await request("/api/admin/nonexistent", 404, { signedIn: true });
            const listing = await request("/api/resources?building=Bechtel", 200, { signedIn: true });
            assert.equal(listing.headers.get("cache-control"), "private, no-store");
            assert.equal((await listing.json()).resources[0].name, "Closed Room");
            await connection.execute("UPDATE users SET role = 'user' WHERE username = ?", [credentials.username]);
            await request("/api/admin/resources", 403, { method: "POST", signedIn: true });
            const filtered = await request("/api/resources?building=Bechtel", 200, { signedIn: true });
            assert.deepEqual((await filtered.json()).resources, []);
        });

        await t.test("session survives a process restart and logout invalidates it", async () => {
            await stop();
            await start();
            const me = await request("/api/auth/me", 200, { signedIn: true });
            assert.equal((await me.json()).user.username, credentials.username);
            const logout = await request("/api/auth/logout", 200, { method: "POST", signedIn: true });
            assert.match(logout.headers.get("set-cookie"), /^sessionId=;/);
            assert.deepEqual(await (await request("/api/auth/me", 200, { signedIn: true })).json(), { user: null });
        });

        await t.test("search, category, building, and combined filters", async () => {
            for (const [query, names] of [
                ["", ["Media Room", "Quiet Room", "Study Hall"]],
                ["?q=desks", ["Quiet Room", "Study Hall"]],
                ["?category=Study%20area", ["Quiet Room", "Study Hall"]],
                ["?building=Jafet", ["Media Room", "Quiet Room"]],
                ["?q=quiet&category=Study%20area&building=Jafet", ["Quiet Room"]],
                ["?q=%25", []]
            ]) {
                const data = await (await request("/api/resources" + query, 200)).json();
                assert.deepEqual(data.resources.map(resource => resource.name), names);
                assert.deepEqual(data.categories, ["Computer lab", "Study area"]);
                assert.deepEqual(data.buildings, ["Fisk", "Jafet"]);
            }
            await request("/api/resources?category=Study%20area&category=Computer%20lab", 400);
            const data = await (await request("/api/resources?q=Quiet%20Room", 200)).json();
            assert.equal(data.resources[0].name, "Quiet Room");
            assert.deepEqual(data.resources[0].status, { status: "Unknown", favorability: null, confidence: 0, activeReports: 0, lastReportAt: null, breakdown: [] });
        });

        await t.test("team dev sign-in shares the account session", async () => {
            const dev = await request("/api/dev/login-as", 200, {
                method: "POST", body: { username: credentials.username }
            });
            cookie = dev.headers.get("set-cookie").split(";")[0];
            const me = await request("/api/auth/me", 200, { signedIn: true });
            assert.equal((await me.json()).user.username, credentials.username);
            await request("/api/auth/logout", 200, { method: "POST", signedIn: true });
        });

        await t.test("production uses secure sessions and disables dev sign-in", async () => {
            await stop();
            await start({ NODE_ENV: "production", TRUST_PROXY: "loopback" });
            const login = await request("/api/auth/login", 200, {
                method: "POST", body: credentials, headers: { "X-Forwarded-Proto": "https" }
            });
            await request("/api/dev/login-as", 404, {
                method: "POST", body: { username: credentials.username }
            });
            const cookieHeader = login.headers.get("set-cookie");
            for (const flag of ["Secure", "HttpOnly", "SameSite=Lax"]) assert.ok(cookieHeader.includes("; " + flag));
        });

        await t.test("team seed accounts can use the real sign-in", async () => {
            await applyFixture("seed.sql");
            const login = await request("/api/auth/login", 200, {
                method: "POST", body: { username: "sara", password: "sara278" },
                headers: { "X-Forwarded-Proto": "https" }
            });
            assert.equal((await login.json()).user.username, "sara");
        });
    } finally {
        await stop();
        try {
            if (created) await connection.query("DROP DATABASE ??", [database]);
        } finally {
            await connection.end();
        }
    }
});
