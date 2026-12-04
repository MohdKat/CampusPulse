const { existsSync } = require("node:fs");
const path = require("node:path");

const servicePath = path.join(__dirname, "estimate.js");
const unknown = Object.freeze({
    status: "Unknown",
    favorability: null,
    confidence: 0,
    activeReports: 0,
    lastReportAt: null,
    breakdown: Object.freeze([])
});

module.exports = existsSync(servicePath)
    ? require(servicePath).estimateStatus
    : () => unknown;
