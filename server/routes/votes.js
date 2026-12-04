var express = require("express");
var pool = require("../db");
var auth = require("../middleware/auth");

var router = express.Router();

function getTotals(reportId) {
  var sql = "SELECT " +
    "COALESCE(SUM(type = 'confirm'), 0) AS confirms, " +
    "COALESCE(SUM(type = 'dispute'), 0) AS disputes " +
    "FROM votes WHERE report_id = ?";
  return pool.query(sql, [reportId]).then(function (result) {
    var row = result[0][0];
    return { confirms: Number(row.confirms), disputes: Number(row.disputes) };
  });
}

router.put("/reports/:id/vote", auth.requireAuth, function (req, res, next) {
  var reportId = Number(req.params.id);
  var type = req.body ? req.body.type : undefined;
  var userId = req.session.userId;

  if (!Number.isInteger(reportId) || reportId < 1) {
    return res.status(400).json({ error: "Invalid report id." });
  }
  if (type !== "confirm" && type !== "dispute") {
    return res.status(400).json({ error: "Vote type must be confirm or dispute." });
  }

  pool.query("SELECT user_id, is_hidden FROM reports WHERE id = ?", [reportId])
    .then(function (result) {
      var rows = result[0];
      if (rows.length === 0 || rows[0].is_hidden) {
        res.status(404).json({ error: "Report not found." });
        return;
      }
      if (rows[0].user_id === userId) {
        res.status(403).json({ error: "You can't vote on your own report." });
        return;
      }

      var sql = "INSERT INTO votes (user_id, report_id, type) VALUES (?, ?, ?) " +
        "ON DUPLICATE KEY UPDATE type = ?, updated_at = CURRENT_TIMESTAMP";

      return pool.query(sql, [userId, reportId, type, type])
        .then(function () {
          return getTotals(reportId);
        })
        .then(function (totals) {
          res.json({
            reportId: reportId,
            confirms: totals.confirms,
            disputes: totals.disputes,
            myVote: type
          });
        });
    })
    .catch(function (error) {
      next(error);
    });
});

module.exports = router;
