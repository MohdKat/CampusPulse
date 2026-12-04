// PLACEHOLDER from the day-1 baseline. The real freshness/conflict engine replaces this
// file on feat/reports-engine; it keeps exactly the same function name and return shape.
//
// estimateStatus(resourceId, now) -> Promise of
//   { status, favorability, confidence, activeReports, lastReportAt, breakdown }
//   status:        condition label ('Quiet', 'Working', ...) or 'Unknown'
//   favorability:  1 | 0 | -1, or null when Unknown
//   confidence:    0 to 1
//   activeReports: number of reports in the last 120 minutes
//   lastReportAt:  Date of the newest active report, or null
//   breakdown:     [{ condition, weight }]

function estimateStatus(resourceId, now) {
    return Promise.resolve({
        status: 'Unknown',
        favorability: null,
        confidence: 0,
        activeReports: 0,
        lastReportAt: null,
        breakdown: []
    });
}

module.exports = { estimateStatus };