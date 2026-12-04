import { feedback, fetchJson } from "./api.js";

const SVG_NS = "http://www.w3.org/2000/svg";
const REFRESH_MS = 30000;
const BAR_WIDTH = 120;
const BAR_HEIGHT = 8;
const SEGMENTS = [["favorable", "good"], ["neutral", "neutral"], ["unfavorable", "poor"], ["unknown", "unknown"]];
const TONE_TEXT = {
    good: "mostly favorable", neutral: "mixed or neutral",
    poor: "mostly unfavorable", unknown: "no recent reports"
};

const message = document.querySelector("#map-feedback");
const rows = document.querySelector("#building-rows");
const shapes = document.querySelectorAll("#campus-map .building");

// The overall color of a building. Unknown resources never count as favorable.
export function toneOf(b) {
    const known = b.favorable + b.neutral + b.unfavorable;
    if (known === 0) return "unknown";
    if (b.favorable > b.unfavorable && b.favorable >= b.neutral) return "good";
    if (b.unfavorable > b.favorable && b.unfavorable >= b.neutral) return "poor";
    return "neutral";
}

function plural(n, word) {
    return `${n} ${word}${n === 1 ? "" : "s"}`;
}

// Directory links always carry the exact building name, encoded.
for (const shape of shapes) {
    shape.setAttribute("href", "/?building=" + encodeURIComponent(shape.dataset.building));
}

function drawMix(group, b) {
    group.replaceChildren();
    if (b.resourceCount === 0) return;
    let x = 0;
    for (const [key, tone] of SEGMENTS) {
        if (!b[key]) continue;
        const width = BAR_WIDTH * b[key] / b.resourceCount;
        const rect = document.createElementNS(SVG_NS, "rect");
        rect.setAttribute("class", tone);
        rect.setAttribute("x", x.toFixed(1));
        rect.setAttribute("width", width.toFixed(1));
        rect.setAttribute("height", BAR_HEIGHT);
        group.append(rect);
        x += width;
    }
}

function paint(buildings) {
    const byName = new Map(buildings.map(b => [b.name, b]));
    for (const shape of shapes) {
        const b = byName.get(shape.dataset.building);
        if (!b) {
            console.warn(`Map building "${shape.dataset.building}" is not in /api/buildings`);
            continue;
        }
        const tone = toneOf(b);
        shape.dataset.tone = tone;
        shape.querySelector(".detail").textContent = plural(b.resourceCount, "resource");
        drawMix(shape.querySelector(".mix"), b);
        shape.setAttribute("aria-label",
            `${b.name}: ${TONE_TEXT[tone]}. ${plural(b.resourceCount, "active resource")}: ` +
            `${b.favorable} favorable, ${b.neutral} neutral, ${b.unfavorable} unfavorable, ${b.unknown} unknown. ` +
            "Opens the directory for this building.");
    }

    rows.replaceChildren(...buildings.map(b => {
        const row = document.createElement("tr");
        for (const value of [b.name, b.resourceCount, b.favorable, b.neutral, b.unfavorable, b.unknown]) {
            const td = document.createElement("td");
            td.textContent = value;
            row.append(td);
        }
        return row;
    }));
}

let loading = null;
async function load() {
    if (loading) return loading;
    loading = fetchJson("/api/buildings")
        .then(({ buildings }) => {
            paint(buildings);
            feedback(message);
            document.querySelector("#campus-map").dataset.updated = new Date().toISOString();
        })
        .catch(error => feedback(message, `${error.message} The map links still work.`, "error"))
        .finally(() => { loading = null; });
    return loading;
}

load();
setInterval(load, REFRESH_MS);
document.addEventListener("visibilitychange", () => {
    if (!document.hidden) load();
});
// Reports, votes and moderation in other tabs announce themselves on this channel.
if (window.BroadcastChannel) {
    new BroadcastChannel("campus-pulse").addEventListener("message", () => load());
}
