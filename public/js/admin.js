import { feedback, fetchJson } from "./api.js";
import { signInUrl, statusBadge } from "./ui.js";

const page = document.querySelector("#admin-feedback");
const tools = document.querySelector("#admin-tools");
const form = document.querySelector("#resource-form");
const formMessage = document.querySelector("#form-feedback");
const saveButton = document.querySelector("#save-button");
const cancelButton = document.querySelector("#cancel-edit");
const resourceRows = document.querySelector("#resource-rows");
const reportRows = document.querySelector("#report-rows");

let resources = [];

// Other open pages (dashboard, details, map) refresh when they hear this.
function announceChange(kind) {
    if (window.BroadcastChannel) new BroadcastChannel("campus-pulse").postMessage(kind);
}

function cell(content, className) {
    const td = document.createElement("td");
    if (className) td.className = className;
    if (content instanceof Node) td.append(content);
    else td.textContent = content ?? "";
    return td;
}

function button(label, onClick, accessibleName) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "small secondary";
    b.textContent = label;
    if (accessibleName) b.setAttribute("aria-label", accessibleName);
    b.addEventListener("click", onClick);
    return b;
}

function minutesAgo(time) {
    const minutes = Math.max(0, Math.round((Date.now() - Date.parse(time)) / 60000));
    if (minutes < 1) return "just now";
    if (minutes < 120) return `${minutes} min ago`;
    return `${Math.round(minutes / 60)} h ago`;
}

// ---- Resources ----

async function loadResources() {
    ({ resources } = await fetchJson("/api/resources"));
    resourceRows.replaceChildren(...resources.map(resource => {
        const row = document.createElement("tr");
        const active = resource.is_active === 1;
        if (!active) row.dataset.inactive = "";
        const state = document.createElement("span");
        state.className = "state";
        state.textContent = active ? "Active" : "Inactive";
        const actions = cell(null, "actions");
        actions.append(
            button("Edit", () => startEdit(resource), `Edit ${resource.name}`),
            button(active ? "Deactivate" : "Activate", event => setActive(resource, !active, event.currentTarget),
                `${active ? "Deactivate" : "Activate"} ${resource.name}`)
        );
        row.append(cell(resource.name), cell(resource.category), cell(resource.building),
            cell(statusBadge(resource.status)), cell(state), actions);
        return row;
    }));
}

async function loadBuildingChoices() {
    const { buildings } = await fetchJson("/api/buildings");
    const select = form.elements.building;
    select.replaceChildren(select.options[0], ...buildings.map(b => new Option(b.name, b.name)));
}

function startEdit(resource) {
    form.elements.id.value = resource.id;
    for (const name of ["name", "category", "building", "description", "features"]) {
        form.elements[name].value = resource[name] ?? "";
    }
    form.elements.capacity.value = resource.capacity ?? "";
    document.querySelector("#form-heading").textContent = `Edit “${resource.name}”`;
    saveButton.textContent = "Save changes";
    cancelButton.hidden = false;
    feedback(formMessage);
    form.elements.name.focus();
}

function resetForm() {
    form.reset();
    form.elements.id.value = "";
    document.querySelector("#form-heading").textContent = "Add a resource";
    saveButton.textContent = "Add resource";
    cancelButton.hidden = true;
}

function readForm() {
    const values = Object.fromEntries(new FormData(form));
    return {
        id: values.id,
        body: {
            name: values.name,
            category: values.category,
            building: values.building,
            description: values.description,
            features: values.features,
            capacity: values.capacity === "" ? null : Number(values.capacity)
        }
    };
}

form.addEventListener("submit", async event => {
    event.preventDefault();
    const { id, body } = readForm();
    saveButton.disabled = true;
    feedback(formMessage, id ? "Saving changes…" : "Adding resource…", "loading");
    try {
        const { resource } = id
            ? await fetchJson(`/api/admin/resources/${encodeURIComponent(id)}`, { method: "PUT", body })
            : await fetchJson("/api/admin/resources", { method: "POST", body });
        resetForm();
        feedback(formMessage, `${id ? "Saved" : "Added"} “${resource.name}” in ${resource.building}.`, "success");
        announceChange("resource-changed");
        await loadResources();
    } catch (error) {
        feedback(formMessage, error.message, "error");
    } finally {
        saveButton.disabled = false;
    }
});

cancelButton.addEventListener("click", () => {
    resetForm();
    feedback(formMessage);
});

async function setActive(resource, active, control) {
    control.disabled = true;
    feedback(page, active ? "Activating…" : "Deactivating…", "loading");
    try {
        await fetchJson(`/api/admin/resources/${resource.id}/active`, { method: "PATCH", body: { active } });
        feedback(page, `“${resource.name}” is now ${active ? "active" : "inactive"}.`, "success");
        announceChange("resource-changed");
        await loadResources();
    } catch (error) {
        feedback(page, error.message, "error");
        control.disabled = false;
    }
}

// ---- Report moderation ----

async function loadReports() {
    const { reports } = await fetchJson("/api/admin/reports");
    reportRows.replaceChildren(...reports.map(report => {
        const row = document.createElement("tr");
        if (report.hidden) row.dataset.hidden = "";
        const state = document.createElement("span");
        state.className = "state";
        state.textContent = report.hidden ? "Hidden" : report.expired ? "Expired" : "Counting";
        const action = cell(null, "actions");
        action.append(button(report.hidden ? "Unhide" : "Hide",
            event => setHidden(report, !report.hidden, event.currentTarget),
            `${report.hidden ? "Unhide" : "Hide"} report ${report.id} on ${report.resourceName}`));
        row.append(cell(minutesAgo(report.createdAt)), cell(report.resourceName), cell(report.label),
            cell(report.comment ?? "—", "comment"), cell(report.author), cell(state), action);
        return row;
    }));
}

async function setHidden(report, hidden, control) {
    control.disabled = true;
    feedback(page, hidden ? "Hiding report…" : "Unhiding report…", "loading");
    try {
        const { status } = await fetchJson(`/api/admin/reports/${report.id}`, { method: "PATCH", body: { hidden } });
        feedback(page, `Report ${report.id} ${hidden ? "hidden" : "visible again"}. ` +
            `${report.resourceName} is now: ${status.status}.`, "success");
        announceChange("report-moderated");
        await Promise.all([loadReports(), loadResources()]);
    } catch (error) {
        feedback(page, error.message, "error");
        control.disabled = false;
    }
}

// ---- Start ----

async function start() {
    feedback(page, "Loading…", "loading");
    try {
        const { user } = await fetchJson("/api/auth/me");
        if (!user) {
            location.assign(signInUrl());
            return;
        }
        if (user.role !== "admin") {
            feedback(page, "This page is for administrators only.", "error");
            return;
        }
        await Promise.all([loadBuildingChoices(), loadResources(), loadReports()]);
        tools.hidden = false;
        feedback(page);
    } catch (error) {
        feedback(page, error.message, "error");
    }
}

start();
