var assert = require("assert");
var recommend = require("../server/services/recommend");

var now = new Date("2026-12-02T12:00:00Z");

function minutesAgo(minutes) {
  return new Date(now.getTime() - minutes * 60000);
}

function item(id, name, status, favorability, confidence, minutes) {
  return {
    resource: { id: id, name: name, building: "Jafet" },
    estimate: {
      status: status,
      favorability: favorability,
      confidence: confidence,
      activeReports: favorability === null ? 0 : 1,
      lastReportAt: favorability === null ? null : minutesAgo(minutes)
    },
    confirmations: 0
  };
}

var passed = 0;

function test(name, fn) {
  fn();
  passed++;
  console.log("PASS  " + name);
}

test("Unknown is always last, even when others score 0", function () {
  var results = recommend.rankResources([
    item(1, "A", "Unknown", null, 0, 0),
    item(2, "B", "Crowded", -1, 1, 5),
    item(3, "C", "Quiet", 1, 1, 5)
  ], "Study area", "quiet", now);
  assert.strictEqual(results[0].name, "C");
  assert.strictEqual(results[2].status, "Unknown");
  assert.strictEqual(results[2].score, 0);
});

test("A fresher report beats an older one with the same status", function () {
  var results = recommend.rankResources([
    item(1, "Old", "Quiet", 1, 1, 90),
    item(2, "New", "Quiet", 1, 1, 10)
  ], "Study area", "quiet", now);
  assert.strictEqual(results[0].name, "New");
});

test("Score = match x confidence x freshness", function () {
  var results = recommend.rankResources([
    item(1, "A", "Moderate", 0, 0.8, 30)
  ], "Study area", "quiet", now);
  assert.strictEqual(results[0].score, 0.3);
});

test("Freshness is 1 now, 0.5 at 60 min, 0 at 120 min and after", function () {
  assert.strictEqual(recommend.freshnessScore(minutesAgo(0), now), 1);
  assert.strictEqual(recommend.freshnessScore(minutesAgo(60), now), 0.5);
  assert.strictEqual(recommend.freshnessScore(minutesAgo(120), now), 0);
  assert.strictEqual(recommend.freshnessScore(minutesAgo(150), now), 0);
});

test("The preference changes the ranking (quiet vs free seats)", function () {
  var items = [
    item(1, "Moderate room", "Moderate", 0, 1, 10),
    item(2, "Crowded room", "Crowded", -1, 1, 10)
  ];
  var seats = recommend.rankResources(items, "Study area", "seats", now);
  assert.ok(seats[1].score > 0);
  var quiet = recommend.rankResources(items, "Study area", "quiet", now);
  assert.strictEqual(quiet[1].score, 0);
});

test("Invalid category or preference is rejected", function () {
  assert.strictEqual(recommend.isValidChoice("Printer", "working"), true);
  assert.strictEqual(recommend.isValidChoice("Printer", "quiet"), false);
  assert.strictEqual(recommend.isValidChoice("Library", "quiet"), false);
});

console.log(passed + " tests passed");
