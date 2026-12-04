const { HttpError } = require("../middleware/errors");

function readText(value, name, { optional = false, min = 1, max, trim = true }) {
    if (optional && value === undefined) return "";
    if (typeof value === "string") {
        const normalized = trim ? value.trim() : value;
        if (normalized.length >= min && normalized.length <= max) return normalized;
    }
    throw new HttpError(400, `Invalid ${name}`);
}

module.exports = { readText };
