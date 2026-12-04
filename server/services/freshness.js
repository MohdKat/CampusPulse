// Report freshness and conflicting observations (spec 7) with community votes (spec 8).
// Pure functions with no database, so they can be tested with fixed times
// (see tests/estimate-test.js). estimate.js loads the reports and calls computeStatus().
//
// Every active report gets a weight:
//     weight     = freshness x voteFactor
//     freshness  = 1 - ageMinutes / 120     (1 when new, 0 at 120 minutes)
//     voteFactor = (1 + confirms) / (1 + disputes)
// Reports 120 minutes old or older count for nothing; they stay in the history only.
// The weights are added up per condition. The condition with the largest total is the
// status, and its share of all the weight is the confidence. A tie goes to the
// condition with the most recent report. With no active report the status is 'Unknown'.

const WINDOW_MINUTES = 120;

function ageInMinutes(createdAt, now) {
    return (now.getTime() - new Date(createdAt).getTime()) / 60000;
}

// Weight of one report: 0 when it is expired (or dated in the future).
function reportWeight(report, now) {
    const age = ageInMinutes(report.created_at, now);
    if (age < 0 || age >= WINDOW_MINUTES) return 0;
    const freshness = 1 - age / WINDOW_MINUTES;
    const voteFactor = (1 + Number(report.confirms || 0)) / (1 + Number(report.disputes || 0));
    return freshness * voteFactor;
}

function round2(value) {
    return Math.round(value * 100) / 100;
}

// reports: [{ label, favorability, created_at, confirms, disputes }]
function computeStatus(reports, now) {
    const byCondition = new Map();
    let totalWeight = 0;
    let activeReports = 0;
    let lastReportAt = null;

    for (const report of reports) {
        const weight = reportWeight(report, now);
        if (weight === 0) continue;

        const createdAt = new Date(report.created_at);
        activeReports++;
        totalWeight += weight;
        if (lastReportAt === null || createdAt > lastReportAt) lastReportAt = createdAt;

        const entry = byCondition.get(report.label) ||
            { label: report.label, favorability: Number(report.favorability), weight: 0, newest: createdAt };
        entry.weight += weight;
        if (createdAt > entry.newest) entry.newest = createdAt;
        byCondition.set(report.label, entry);
    }

    if (activeReports === 0) {
        return { status: 'Unknown', favorability: null, confidence: 0, activeReports: 0, lastReportAt: null, breakdown: [] };
    }

    // Largest total weight first; on a tie, the condition with the newest report.
    const ranked = [...byCondition.values()].sort((a, b) => b.weight - a.weight || b.newest - a.newest);
    const winner = ranked[0];

    return {
        status: winner.label,
        favorability: winner.favorability,
        confidence: round2(winner.weight / totalWeight),
        activeReports,
        lastReportAt,
        breakdown: ranked.map(c => ({ condition: c.label, weight: Math.round(c.weight * 1000) / 1000 }))
    };
}

module.exports = { WINDOW_MINUTES, reportWeight, computeStatus };