fetch("mock/votes.json")
  .then(function (response) { return response.json(); })
  .then(function (reports) {
    var box = document.getElementById("reports");
    for (var i = 0; i < reports.length; i++) {
      var r = reports[i];
      var card = document.createElement("div");
      card.className = "report";

      var title = document.createElement("strong");
      title.textContent = r.condition;
      var meta = document.createElement("div");
      meta.className = "report-meta";
      meta.textContent = "by " + r.author + " · " + r.minutesAgo + " min ago" + (r.comment ? " · " + r.comment : "");
      var slot = document.createElement("div");

      card.appendChild(title);
      card.appendChild(meta);
      card.appendChild(slot);
      box.appendChild(card);

      setupVoteButtons(slot, r);
    }
  });
