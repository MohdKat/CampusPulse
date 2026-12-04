import { fetchJson, withFeedback } from "./js/api.js";
import { setFieldError } from "./js/ui.js";

const form = document.querySelector("[data-auth]");
const button = form.querySelector("button");
const message = form.querySelector(".feedback:not(#password-error)");
const password = form.elements.password;
const action = form.dataset.auth;

function returnPath() {
    const next = new URLSearchParams(location.search).get("next");
    if (!next?.startsWith("/")) return "/";
    let destination;
    try {
        destination = new URL(next, location.origin);
    } catch {
        return "/";
    }
    if (destination.pathname.startsWith("//")) return "/";
    if (destination.origin !== location.origin || destination.pathname.startsWith("/api/")) return "/";
    return destination.pathname + destination.search + destination.hash;
}

const destination = returnPath();
const otherPage = action === "login" ? "/register.html" : "/login.html";
form.parentElement.querySelector("p > a").href = `${otherPage}?next=${encodeURIComponent(destination)}`;

password.addEventListener("input", () => setFieldError(password));
password.addEventListener("invalid", () => setFieldError(password, password.validationMessage));

form.addEventListener("submit", async event => {
    event.preventDefault();
    if (button.disabled) return;
    if (action === "register" && new TextEncoder().encode(password.value).length > 72) {
        setFieldError(password, "Password must be 72 bytes or fewer.");
        password.focus();
        return;
    }
    button.disabled = true;
    const body = Object.fromEntries(new FormData(form));
    try {
        await withFeedback(message, action === "login" ? "Signing in…" : "Creating your account…",
            () => fetchJson(`/api/auth/${action}`, { method: "POST", body }));
        location.assign(action === "login" ? destination : `/login.html?next=${encodeURIComponent(destination)}`);
    } catch {
        button.disabled = false;
    }
});
