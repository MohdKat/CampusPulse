var express = require("express");
var pool = require("../db");
var estimate = require("../services/estimate");

var router = express.Router();

var ACTIVE_WINDOW = "NOW() - INTERVAL 120 MINUTE";
var CATEGORIES = ["Study area", "Computer lab", "Printer", "Cafeteria"];

function countActiveResources() {
  return pool.query("SELECT COUNT(*) AS total FROM resources WHERE is_active = 1")
    .then(function (result) {
      return Number(result[0][0].total);
    });
}

function countActiveReports() {
  var sql = "SELECT COUNT(*) AS total FROM reports r " +
    "JOIN resources s ON s.id = r.resource_id " +
    "WHERE r.is_hidden = 0 AND s.is_active = 1 AND r.created_at >= " + ACTIVE_WINDOW;
  return pool.query(sql).then(function (result) {
    return Number(result[0][0].total);
  });
}

function getRecentlyObserved() {
  var sql = "SELECT s.id, s.name, s.category, s.building, MAX(r.created_at) AS lastReportAt " +
    "FROM resources s JOIN reports r ON r.resource_id = s.id " +
    "WHERE r.is_hidden = 0 AND s.is_active = 1 AND r.created_at >= " + ACTIVE_WINDOW + " " +
    "GROUP BY s.id, s.name, s.category, s.building " +
    "ORDER BY lastReportAt DESC LIMIT 5";
  return pool.query(sql).then(function (result) {
    return result[0];
  });
}

function getActiveResourcesWithStatus(now) {
  return pool.query("SELECT id, name, category, building FROM resources WHERE is_active = 1 ORDER BY name")
    .then(function (result) {
      var resources = result[0];
      var promises = [];
      for (var i = 0; i < resources.length; i++) {
        promises.push(Promise.resolve(estimate.estimateStatus(resources[i].id, now)));
      }
      return Promise.all(promises).then(function (statuses) {
        for (var j = 0; j < resources.length; j++) {
          resources[j].status = statuses[j].status;
          resources[j].favorability = statuses[j].favorability;
          resources[j].confidence = statuses[j].confidence;
        }
        return resources;
      });
    });
}

function pickByFavorability(resources, favorability) {
  var picked = [];
  for (var i = 0; i < resources.length; i++) {
    if (resources[i].favorability === favorability) {
      picked.push(resources[i]);
    }
  }
  picked.sort(function (a, b) {
    return b.confidence - a.confidence;
  });
  return picked.slice(0, 5).map(function (r) {
    return { id: r.id, name: r.name, category: r.category, building: r.building, status: r.status };
  });
}

function buildStatusMix(resources) {
  var mix = [];
  for (var c = 0; c < CATEGORIES.length; c++) {
    var row = { category: CATEGORIES[c], favorable: 0, neutral: 0, unfavorable: 0, unknown: 0 };
    for (var i = 0; i < resources.length; i++) {
      if (resources[i].category !== CATEGORIES[c]) {
        continue;
      }
      if (resources[i].favorability === 1) row.favorable++;
      else if (resources[i].favorability === 0) row.neutral++;
      else if (resources[i].favorability === -1) row.unfavorable++;
      else row.unknown++;
    }
    mix.push(row);
  }
  return mix;
}

router.get("/dashboard", function (req, res, next) {
  var now = new Date();

  Promise.all([
    countActiveResources(),
    countActiveReports(),
    getRecentlyObserved(),
    getActiveResourcesWithStatus(now)
  ])
    .then(function (results) {
      var withStatus = results[3];
      var statusById = {};
      for (var i = 0; i < withStatus.length; i++) {
        statusById[withStatus[i].id] = withStatus[i].status;
      }

      var recent = results[2].map(function (r) {
        return {
          id: r.id,
          name: r.name,
          category: r.category,
          building: r.building,
          status: statusById[r.id] || "Unknown",
          lastReportAt: r.lastReportAt
        };
      });

      res.json({
        activeResources: results[0],
        activeReports: results[1],
        recentlyObserved: recent,
        favorable: pickByFavorability(withStatus, 1),
        unfavorable: pickByFavorability(withStatus, -1),
        statusMix: buildStatusMix(withStatus)
      });
    })
    .catch(function (error) {
      next(error);
    });
});

module.exports = router;
