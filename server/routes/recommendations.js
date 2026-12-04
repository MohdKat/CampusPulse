var express = require("express");
var pool = require("../db");
var estimate = require("../services/estimate");
var recommend = require("../services/recommend");

var router = express.Router();

function loadResources(category, building) {
  var sql = "SELECT id, name, building FROM resources WHERE is_active = 1 AND category = ?";
  var params = [category];
  if (building !== "Any") {
    sql = sql + " AND building = ?";
    params.push(building);
  }
  return pool.query(sql, params).then(function (result) {
    return result[0];
  });
}

function loadConfirmations(resourceIds) {
  if (resourceIds.length === 0) {
    return Promise.resolve({});
  }
  var sql = "SELECT r.resource_id, COUNT(v.id) AS confirmations " +
    "FROM reports r JOIN votes v ON v.report_id = r.id AND v.type = 'confirm' " +
    "WHERE r.is_hidden = 0 AND r.created_at >= NOW() - INTERVAL 120 MINUTE " +
    "AND r.resource_id IN (?) GROUP BY r.resource_id";
  return pool.query(sql, [resourceIds]).then(function (result) {
    var byId = {};
    for (var i = 0; i < result[0].length; i++) {
      byId[result[0][i].resource_id] = Number(result[0][i].confirmations);
    }
    return byId;
  });
}

router.get("/recommendations", function (req, res, next) {
  var category = req.query.category;
  var building = req.query.building || "Any";
  var preference = req.query.preference;
  var now = new Date();

  if (!recommend.isValidChoice(category, preference)) {
    return res.status(400).json({ error: "Please choose a valid category and preference." });
  }

  loadResources(category, building)
    .then(function (resources) {
      var ids = resources.map(function (r) { return r.id; });
      var estimates = resources.map(function (r) {
        return Promise.resolve(estimate.estimateStatus(r.id, now));
      });
      return Promise.all([loadConfirmations(ids), Promise.all(estimates)])
        .then(function (loaded) {
          var confirmations = loaded[0];
          var statuses = loaded[1];
          var items = resources.map(function (r, i) {
            return { resource: r, estimate: statuses[i], confirmations: confirmations[r.id] || 0 };
          });
          res.json({
            category: category,
            building: building,
            preference: preference,
            results: recommend.rankResources(items, category, preference, now)
          });
        });
    })
    .catch(function (error) {
      next(error);
    });
});

module.exports = router;
