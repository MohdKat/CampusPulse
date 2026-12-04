import { feedback, fetchJson, withFeedback } from "./api.js";
import { statusBadge } from "./ui.js";

const form = document.querySelector("#filters");
const message = document.querySelector("#directory-feedback");

function updateAge(lastReportAt) {
    const time = Date.parse(lastReportAt);
    if (!Number.isFinite(time)) return "No recent reports";
    const minutes = Math.max(0, Math.floor((Date.now() - time) / 60000));
    return minutes === 0 ? "Updated just now" : `Updated ${minutes} min ago`;
}

function resourceCard(resource, detail = false) {
    const card = document.createElement("article");
    card.className = "panel";
    const heading = document.createElement("h2");
    if (detail) {
        heading.textContent = resource.name;
    } else {
        const link = document.createElement("a");
        link.href = `/resource.html?id=${encodeURIComponent(resource.id)}`;
        link.textContent = resource.name;
        heading.append(link);
    }
    const place = document.createElement("p");
    place.textContent = `${resource.category} · ${resource.building}`;
    const description = document.createElement("p");
    description.textContent = resource.description;
    const metadata = document.createElement("p");
    metadata.textContent = [
        resource.capacity == null ? "" : `Capacity ${resource.capacity}`,
        Array.isArray(resource.features) ? resource.features.join(", ") : resource.features,
        resource.is_active === 0 ? "Inactive" : ""
    ].filter(Boolean).join(" · ");
    metadata.hidden = !metadata.textContent;
    const updated = document.createElement("p");
    updated.textContent = updateAge(resource.status.lastReportAt);
    card.append(statusBadge(resource.status), heading, place, description, metadata, updated);
    return card;
}

function populateFilter(select, choices, selected) {
    if (selected && !choices.includes(selected)) choices = [...choices, selected];
    select.replaceChildren(select.options[0], ...choices.map(value => new Option(value, value)));
    select.value = selected;
}

let request;
let debounce;
async function loadDirectory(params) {
    clearTimeout(debounce);
    request?.abort();
    const controller = new AbortController();
    request = controller;
    const results = document.querySelector("#resources");
    results.setAttribute("aria-busy", "true");
    feedback(message, "Loading resources…", "loading");
    try {
        const { resources, categories, buildings } = await fetchJson(`/api/resources?${params}`, {
            signal: controller.signal
        });
        if (controller !== request) return;
        populateFilter(form.elements.category, categories, params.get("category") || "");
        populateFilter(form.elements.building, buildings, params.get("building") || "");
        results.replaceChildren(...resources.map(resource => resourceCard(resource)));
        feedback(message, resources.length ? `${resources.length} resources found.` : "No resources match these filters.", resources.length ? "" : "empty");
    } catch (error) {
        if (controller !== request) return;
        results.replaceChildren();
        feedback(message, error.message, "error");
    } finally {
        if (controller === request) results.setAttribute("aria-busy", "false");
    }
}

async function loadDetail() {
    const id = new URLSearchParams(location.search).get("id");
    if (!id) return feedback(message, "Choose a resource from the directory.", "error");
    try {
        const { resource } = await withFeedback(message, "Loading resource…",
            () => fetchJson(`/api/resources/${encodeURIComponent(id)}`));
        document.querySelector("#resource").append(resourceCard(resource, true));
    } catch {
        // The shared feedback element displays the request error.
    }
}

if (form) {
    const filters = new URLSearchParams(location.search);
    form.elements.q.value = filters.get("q") || "";
    for (const name of ["category", "building"]) {
        populateFilter(form.elements[name], [], filters.get(name) || "");
    }

    const apply = () => {
        const params = new URLSearchParams(new FormData(form));
        for (const [key, value] of [...params]) {
            if (!value.trim()) params.delete(key);
        }
        history.replaceState(null, "", params.size ? `?${params}` : location.pathname);
        loadDirectory(params);
    };
    form.addEventListener("submit", event => {
        event.preventDefault();
        apply();
    });
    form.addEventListener("change", event => {
        if (event.target.matches("select")) apply();
    });
    form.elements.q.addEventListener("input", () => {
        clearTimeout(debounce);
        debounce = setTimeout(apply, 250);
    });
    apply();
} else {
    loadDetail();
}
