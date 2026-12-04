var CHART_PARTS = [
  { key: "favorable",   label: "Favorable",   color: "#0aac23" },
  { key: "neutral",     label: "Neutral",     color: "#fbb315" },
  { key: "unfavorable", label: "Unfavorable", color: "#dc3c3d" },
  { key: "unknown",     label: "Unknown",     color: "#a0a0a0" }
];

var chartBars = [];

function rowTotal(row) {
  var total = 0;
  for (var p = 0; p < CHART_PARTS.length; p++) {
    total = total + row[CHART_PARTS[p].key];
  }
  return total;
}

function drawStatusChart(canvas, rows) {
  var ctx = canvas.getContext("2d");

  var width = canvas.parentElement.clientWidth;
  var height = 260;
  var ratio = window.devicePixelRatio || 1;
  canvas.width = width * ratio;
  canvas.height = height * ratio;
  canvas.style.width = width + "px";
  canvas.style.height = height + "px";
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.clearRect(0, 0, width, height);

  var left = 36, right = 10, top = 10, bottom = 30;
  var plotW = width - left - right;
  var plotH = height - top - bottom;
  var baseY = top + plotH;

  var maxTotal = 1;
  for (var i = 0; i < rows.length; i++) {
    if (rowTotal(rows[i]) > maxTotal) {
      maxTotal = rowTotal(rows[i]);
    }
  }

  ctx.font = "12px Arial, sans-serif";
  ctx.lineWidth = 1;
  var steps = Math.min(maxTotal, 5);
  for (var s = 0; s <= steps; s++) {
    var value = Math.round(maxTotal * s / steps);
    var y = baseY - (value / maxTotal) * plotH;
    ctx.strokeStyle = "#e5e5e5";
    ctx.beginPath();
    ctx.moveTo(left, y);
    ctx.lineTo(width - right, y);
    ctx.stroke();
    ctx.fillStyle = "#666666";
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    ctx.fillText(value, left - 8, y);
  }

  chartBars = [];
  var slot = plotW / rows.length;
  var barW = Math.min(56, slot * 0.5);

  for (var b = 0; b < rows.length; b++) {
    var row = rows[b];
    var x = left + slot * b + (slot - barW) / 2;

    var lastPart = -1;
    for (var k = 0; k < CHART_PARTS.length; k++) {
      if (row[CHART_PARTS[k].key] > 0) {
        lastPart = k;
      }
    }

    var currentY = baseY;
    var firstDrawn = true;
    for (var p = 0; p < CHART_PARTS.length; p++) {
      var count = row[CHART_PARTS[p].key];
      if (count === 0) {
        continue;
      }
      var h = (count / maxTotal) * plotH;
      var gap = firstDrawn ? 0 : 2;
      ctx.fillStyle = CHART_PARTS[p].color;
      ctx.beginPath();
      if (p === lastPart && ctx.roundRect) {
        ctx.roundRect(x, currentY - h, barW, h - gap, [4, 4, 0, 0]);
      } else {
        ctx.rect(x, currentY - h, barW, h - gap);
      }
      ctx.fill();
      currentY = currentY - h;
      firstDrawn = false;
    }

    ctx.font = slot < 90 ? "10px Arial, sans-serif" : "12px Arial, sans-serif";
    ctx.fillStyle = "#191919";
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.fillText(row.category, left + slot * b + slot / 2, baseY + 8);

    chartBars.push({ start: left + slot * b, end: left + slot * (b + 1), row: row });
  }

  ctx.strokeStyle = "#999999";
  ctx.beginPath();
  ctx.moveTo(left, baseY);
  ctx.lineTo(width - right, baseY);
  ctx.stroke();
}

function setupChartTooltip(canvas, tooltip) {
  canvas.addEventListener("mousemove", function (event) {
    var box = canvas.getBoundingClientRect();
    var mouseX = event.clientX - box.left;
    var mouseY = event.clientY - box.top;

    var found = null;
    for (var i = 0; i < chartBars.length; i++) {
      if (mouseX >= chartBars[i].start && mouseX < chartBars[i].end) {
        found = chartBars[i];
      }
    }

    if (found === null) {
      tooltip.hidden = true;
      return;
    }

    tooltip.textContent = "";
    var title = document.createElement("strong");
    title.textContent = found.row.category + " (" + rowTotal(found.row) + ")";
    tooltip.appendChild(title);
    for (var p = 0; p < CHART_PARTS.length; p++) {
      var line = document.createElement("div");
      line.textContent = CHART_PARTS[p].label + ": " + found.row[CHART_PARTS[p].key];
      tooltip.appendChild(line);
    }

    tooltip.hidden = false;
    var tipX = Math.min(mouseX + 12, box.width - tooltip.offsetWidth - 4);
    tooltip.style.left = tipX + "px";
    tooltip.style.top = Math.max(mouseY - 20, 0) + "px";
  });

  canvas.addEventListener("mouseleave", function () {
    tooltip.hidden = true;
  });
}
