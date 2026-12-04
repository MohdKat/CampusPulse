// Tests for the status engine (server/services/freshness.js). No database needed:
//     node tests/estimate-test.js
const assert = require('assert');
const { computeStatus, reportWeight } = require('../server/services/freshness');

const now = new Date('2026-12-04T12:00:00Z');

function minutesAgo(minutes) {
    return new Date(now.getTime() - minutes * 60000);
}

function report(label, favorability, minutes, confirms = 0, disputes = 0) {
    return { label, favorability, created_at: minutesAgo(minutes), confirms, disputes };
}

let passed = 0;

function test(name, fn) {
    fn();
    passed++;
    console.log('PASS  ' + name);
}

test('Spec example: a 5-minute "Quiet" outweighs an 80-minute "Crowded"', () => {
    const result = computeStatus([report('Quiet', 1, 5), report('Crowded', -1, 80)], now);
    assert.strictEqual(result.status, 'Quiet');
    assert.strictEqual(result.favorability, 1);
    assert.strictEqual(result.activeReports, 2);
});

test('No reports -> Unknown, never favorable', () => {
    const result = computeStatus([], now);
    assert.strictEqual(result.status, 'Unknown');
    assert.strictEqual(result.favorability, null);
    assert.strictEqual(result.confidence, 0);
    assert.strictEqual(result.lastReportAt, null);
});

test('A 121-minute-old report is excluded from the score -> Unknown', () => {
    const result = computeStatus([report('Working', 1, 121)], now);
    assert.strictEqual(result.status, 'Unknown');
    assert.strictEqual(result.activeReports, 0);
});

test('Exactly 120 minutes counts for nothing; 119 still counts', () => {
    assert.strictEqual(reportWeight(report('Quiet', 1, 120), now), 0);
    assert.ok(reportWeight(report('Quiet', 1, 119), now) > 0);
});

test('Newer reports weigh more: weight is 1 when new and 0.5 at 60 minutes', () => {
    assert.strictEqual(reportWeight(report('Quiet', 1, 0), now), 1);
    assert.strictEqual(reportWeight(report('Quiet', 1, 60), now), 0.5);
});

test('Disputes lower a report: a disputed "Quiet" loses to an equally fresh "Crowded"', () => {
    const result = computeStatus([report('Quiet', 1, 10, 0, 3), report('Crowded', -1, 10)], now);
    assert.strictEqual(result.status, 'Crowded');
});

test('Confirmations raise a report: a confirmed 60-minute "Quiet" beats a 20-minute "Crowded"', () => {
    const result = computeStatus([report('Quiet', 1, 60, 3, 0), report('Crowded', -1, 20)], now);
    assert.strictEqual(result.status, 'Quiet');
});

test('Reports of the same condition add up: two "Full" beat one fresher "Moderate"', () => {
    const result = computeStatus([report('Full', -1, 30), report('Full', -1, 40), report('Moderate', 0, 10)], now);
    assert.strictEqual(result.status, 'Full');
    assert.strictEqual(result.breakdown[0].condition, 'Full');
});

test('A tie goes to the condition with the most recent report', () => {
    const result = computeStatus([report('Short wait', 1, 30), report('Long wait', -1, 30)], now);
    assert.strictEqual(result.breakdown[0].weight, result.breakdown[1].weight);
    const newer = computeStatus([report('Short wait', 1, 30), { ...report('Long wait', -1, 30), created_at: new Date(minutesAgo(30).getTime() + 1) }], now);
    assert.strictEqual(newer.status, 'Long wait');
});

test('Confidence is the winning share: 1 for a single report, below 1 when reports conflict', () => {
    assert.strictEqual(computeStatus([report('Working', 1, 6)], now).confidence, 1);
    const conflict = computeStatus([report('Quiet', 1, 5), report('Crowded', -1, 80)], now);
    assert.ok(conflict.confidence > 0.5 && conflict.confidence < 1);
});

test('lastReportAt is the newest active report, ignoring expired ones', () => {
    const result = computeStatus([report('Quiet', 1, 40), report('Quiet', 1, 15), report('Crowded', -1, 200)], now);
    assert.strictEqual(result.lastReportAt.getTime(), minutesAgo(15).getTime());
    assert.strictEqual(result.activeReports, 2);
});

console.log(`\n${passed} tests passed`);