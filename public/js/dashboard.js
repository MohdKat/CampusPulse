var USE_MOCK = false;
var DASHBOARD_URL = USE_MOCK ? "mock/dashboard.json" : "/api/dashboard";
var REFRESH_EVERY_MS = 30000;

var STATUS_COLORS = { 1: "#0aac23", 0: "#fbb315", "-1": "#dc3c3d" };
var lastData = null;

window.onload = function () {
  var canvas = document.getElementById("statusChart");
  setupChartTooltip(canvas, document.getElementById("chartTooltip"));

  loadDashboard();
  setInterval(loadDashboard, REFRESH_EVERY_MS);

  document.addEventListener("visibilitychange", function () {
    if (!document.hidden) {
      loadDashboard();
    }
  });

  if (window.BroadcastChannel) {
    var channel = new BroadcastChannel("campus-pulse");
    channel.onmessage = function () {
      loadDashboard();
    };
  }

  window.addEventListener("resize", function () {
    if (lastData !== null) {
      drawStatusChart(canvas, lastData.statusMix);
    }
  });
};

function loadDashboard() {
  fetch(DASHBOARD_URL)
    .then(function (response) {
      if (!response.ok) {
        throw new Error("server answered " + response.status);
      }
      return response.json();
    })
    .then(function (data) {
      lastData = data;
      showTiles(data);
      drawStatusChart(document.getElementById("statusChart"), data.statusMix);
      fillTable(data.statusMix);
      showList("favorableList", data.favorable, false);
      showList("unfavorableList", data.unfavorable, false);
      showList("recentList", data.recentlyObserved, true);
      setStatus("Updated at " + new Date().toLocaleTimeString(), false);
    })
    .catch(function (error) {
      setStatus("Could not load the dashboard (" + error.message + "). Trying again in 30 seconds.", true);
    });
}

function setStatus(text, isError) {
  var status = document.getElementById("dashStatus");
  status.textContent = text;
  status.className = isError ? "dash-status error" : "dash-status";
}

function showTiles(data) {
  document.getElementById("tileResources").textContent = data.activeResources;
  document.getElementById("tileReports").textContent = data.activeReports;
  document.getElementById("tileRecent").textContent = data.recentlyObserved.length;
}

function fillTable(rows) {
  var body = document.querySelector("#mixTable tbody");
  body.textContent = "";
  for (var i = 0; i < rows.length; i++) {
    var tr = document.createElement("tr");
    var cells = [rows[i].category, rows[i].favorable, rows[i].neutral, rows[i].unfavorable, rows[i].unknown];
    for (var c = 0; c < cells.length; c++) {
      var td = document.createElement("td");
      td.textContent = cells[c];
      tr.appendChild(td);
    }
    body.appendChild(tr);
  }
}

function showList(listId, items, showTime) {
  var list = document.getElementById(listId);
  list.textContent = "";

  if (items.length === 0) {
    var empty = document.createElement("li");
    empty.className = "empty";
    empty.textContent = "Nothing to show right now.";
    list.appendChild(empty);
    return;
  }

  for (var i = 0; i < items.length; i++) {
    var item = items[i];
    var li = document.createElement("li");

    var name = document.createElement("a");
    name.className = "res-name";
    name.href = "resource.html?id=" + encodeURIComponent(item.id);
    name.textContent = item.name;

    var meta = document.createElement("span");
    meta.className = "res-meta";
    var dot = document.createElement("span");
    dot.className = "status-dot";
    dot.style.background = colorForList(listId);
    meta.appendChild(dot);

    var text = item.status + " · " + item.category + " · " + item.building;
    if (showTime) {
      text = text + " · " + timeAgo(item.lastReportAt);
    }
    meta.appendChild(document.createTextNode(text));

    li.appendChild(name);
    li.appendChild(meta);
    list.appendChild(li);
  }
}

function colorForList(listId) {
  if (listId === "favorableList") return STATUS_COLORS[1];
  if (listId === "unfavorableList") return STATUS_COLORS[-1];
  return "#257de0";
}

function timeAgo(isoDate) {
  var minutes = Math.round((Date.now() - new Date(isoDate).getTime()) / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return minutes + " min ago";
  var hours = Math.floor(minutes / 60);
  if (hours < 24) return hours + " h ago";
  return Math.floor(hours / 24) + " days ago";
}
