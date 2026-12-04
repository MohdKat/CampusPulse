import { fetchJson, feedback, withFeedback } from "./api.js";

export function statusBadge(estimate) {
    const badge = document.createElement("span");
    badge.className = "badge";
    badge.dataset.tone = { 1: "good", 0: "neutral", "-1": "poor" }[estimate.favorability] ?? "unknown";
    badge.textContent = estimate.status;
    return badge;
}

export function signInUrl(destination = location) {
    return "/login.html?next=" + encodeURIComponent(destination.pathname + destination.search + destination.hash);
}

export function setFieldError(input, message = "") {
    const error = document.getElementById(input.getAttribute("aria-describedby"));
    if (message) input.setAttribute("aria-invalid", "true");
    else input.removeAttribute("aria-invalid");
    feedback(error, message, "error");
}

async function initializeNavigation() {
    const header = document.querySelector(".site-header");
    if (!header) return;
    header.innerHTML = `
        <nav aria-label="Main navigation">
            <a class="brand" href="/">CampusPulse</a>
            <button type="button" class="menu-toggle" aria-controls="nav-links" aria-expanded="false">Menu</button>
            <div class="nav-links" id="nav-links">
                <a href="/">Directory</a>
                <a href="/dashboard.html">Dashboard</a>
                <a href="/recommend.html">Recommend</a>
                <a href="/map.html">Map</a>
                <a href="/admin.html" data-admin hidden>Admin</a>
                <a href="/login.html" data-guest>Sign in</a>
                <a href="/register.html" data-guest>Register</a>
                <span data-account hidden></span>
                <button type="button" data-logout hidden>Sign out</button>
            </div>
        </nav>
        <p class="feedback" data-nav-feedback role="status" hidden></p>`;
    const menu = header.querySelector(".menu-toggle");
    const account = header.querySelector("[data-account]");
    const logout = header.querySelector("[data-logout]");
    const message = header.querySelector("[data-nav-feedback]");
    menu.addEventListener("click", () => {
        menu.setAttribute("aria-expanded", String(menu.getAttribute("aria-expanded") === "false"));
    });
    header.addEventListener("keydown", event => {
        if (event.key === "Escape" && menu.getAttribute("aria-expanded") === "true") {
            menu.setAttribute("aria-expanded", "false");
            menu.focus();
        }
    });

    for (const link of header.querySelectorAll(".nav-links a")) {
        if (link.pathname === location.pathname || (link.pathname === "/" && location.pathname === "/index.html")) {
            link.setAttribute("aria-current", "page");
        }
    }

    const currentUser = fetchJson("/api/auth/me").then(({ user }) => user);
    document.addEventListener("click", async event => {
        const link = event.target.closest("a[data-auth-required]");
        if (!link) return;
        const destination = new URL(link.href);
        if (destination.origin !== location.origin) return;
        event.preventDefault();
        try {
            const user = await currentUser;
            location.assign(user ? link.href : signInUrl(destination));
        } catch {
            feedback(message, "Could not check sign-in status.", "error");
        }
    });
    try {
        const user = await currentUser;
        if (user) {
            account.textContent = user.username;
            account.hidden = false;
            logout.hidden = false;
            header.querySelector("[data-admin]").hidden = user.role !== "admin";
            header.querySelectorAll("[data-guest]").forEach(link => { link.hidden = true; });
        }
    } catch {
        feedback(message, "Could not check sign-in status.", "error");
    }

    logout.addEventListener("click", async () => {
        logout.disabled = true;
        try {
            await withFeedback(message, "Signing out…", () => fetchJson("/api/auth/logout", { method: "POST" }));
            location.assign("/login.html");
        } catch {
            logout.disabled = false;
        }
    });
}

initializeNavigation();
