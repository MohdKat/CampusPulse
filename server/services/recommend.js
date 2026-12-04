var PREFERENCES = {
  "Study area": {
    "quiet": { "Quiet": 1, "Moderate": 0.5, "Crowded": 0, "Full": 0 },
    "seats": { "Quiet": 1, "Moderate": 0.8, "Crowded": 0.3, "Full": 0 }
  },
  "Computer lab": {
    "machines": { "Many free PCs": 1, "Few free PCs": 0.5, "Full": 0 }
  },
  "Printer": {
    "working": { "Working": 1, "Low paper/toner": 0.5, "Out of order": 0 }
  },
  "Cafeteria": {
    "short-wait": { "Short wait": 1, "Moderate wait": 0.5, "Long wait": 0 }
  }
};

var WINDOW_MINUTES = 120;

function isValidChoice(category, preference) {
  return PREFERENCES[category] !== undefined && PREFERENCES[category][preference] !== undefined;
}

function matchScore(category, preference, status, favorability) {
  var table = PREFERENCES[category][preference];
  if (table[status] !== undefined) {
    return table[status];
  }
  if (favorability === 1) return 1;
  if (favorability === 0) return 0.5;
  return 0;
}

function minutesSince(date, now) {
  return Math.max(0, Math.round((now.getTime() - new Date(date).getTime()) / 60000));
}

function freshnessScore(lastReportAt, now) {
  if (!lastReportAt) {
    return 0;
  }
  return Math.max(0, 1 - minutesSince(lastReportAt, now) / WINDOW_MINUTES);
}

function plural(count, word) {
  return count + " " + word + (count === 1 ? "" : "s");
}

function explain(item, now) {
  if (item.estimate.favorability === null) {
    return "Unknown - no reports in the last 2 hours";
  }
  return item.estimate.status + " - " +
    plural(item.estimate.activeReports, "report") + ", newest " +
    minutesSince(item.estimate.lastReportAt, now) + " min ago, " +
    plural(item.confirmations, "confirmation");
}

function rankResources(items, category, preference, now) {
  var results = items.map(function (item) {
    var est = item.estimate;
    var score = 0;
    if (est.favorability !== null) {
      score = matchScore(category, preference, est.status, est.favorability) *
        est.confidence *
        freshnessScore(est.lastReportAt, now);
    }
    return {
      id: item.resource.id,
      name: item.resource.name,
      building: item.resource.building,
      status: est.status,
      score: Math.round(score * 100) / 100,
      explanation: explain(item, now)
    };
  });

  results.sort(function (a, b) {
    var aUnknown = a.status === "Unknown" ? 1 : 0;
    var bUnknown = b.status === "Unknown" ? 1 : 0;
    if (aUnknown !== bUnknown) return aUnknown - bUnknown;
    if (b.score !== a.score) return b.score - a.score;
    return a.name.localeCompare(b.name);
  });

  return results;
}

module.exports = {
  PREFERENCES: PREFERENCES,
  isValidChoice: isValidChoice,
  matchScore: matchScore,
  freshnessScore: freshnessScore,
  rankResources: rankResources
};
