// Estimated status of one resource (spec 7, 8). Used by the details page, the directory,
// the dashboard, the recommendations and the campus map.
// Loads the resource's active, visible reports with their vote totals, then lets
// freshness.js weigh them.
//
// estimateStatus(resourceId, now) -> Promise of
//   { status, favorability, confidence, activeReports, lastReportAt, breakdown }
//   status:        condition label ('Quiet', 'Working', ...) or 'Unknown'
//   favorability:  1 | 0 | -1, or null when Unknown
//   confidence:    0 to 1
//   activeReports: number of reports in the last 120 minutes
//   lastReportAt:  Date of the newest active report, or null
//   breakdown:     [{ condition, weight }], largest weight first
const pool = require('../db');
const { WINDOW_MINUTES, computeStatus } = require('./freshness');

async function estimateStatus(resourceId, now = new Date()) {
    const since = new Date(now.getTime() - WINDOW_MINUTES * 60000);
    const [reports] = await pool.execute(
        `SELECT c.label, c.favorability, r.created_at,
                COALESCE(SUM(v.type = 'confirm'), 0) AS confirms,
                COALESCE(SUM(v.type = 'dispute'), 0) AS disputes
         FROM reports r
         JOIN conditions c ON c.category = r.category AND c.code = r.condition_code
         LEFT JOIN votes v ON v.report_id = r.id
         WHERE r.resource_id = ? AND r.is_hidden = 0 AND r.created_at > ? AND r.created_at <= ?
         GROUP BY r.id, c.label, c.favorability, r.created_at`,
        [resourceId, since, now]);
    return computeStatus(reports, now);
}

module.exports = { estimateStatus };