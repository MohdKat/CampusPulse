var USE_MOCK = false;

var PREFERENCES = {
  "Study area":   [ { value: "quiet", label: "A quiet place" }, { value: "seats", label: "Free seats" } ],
  "Computer lab": [ { value: "machines", label: "Free computers" } ],
  "Printer":      [ { value: "working", label: "A working printer" } ],
  "Cafeteria":    [ { value: "short-wait", label: "A short wait" } ]
};

window.onload = function () {
  var categorySelect = document.getElementById("category");

  fillPreferences(categorySelect.value);

  categorySelect.addEventListener("change", function () {
    fillPreferences(categorySelect.value);
  });

  document.getElementById("recoForm").addEventListener("submit", function (event) {
    event.preventDefault();
    loadRecommendations();
  });
};

function fillPreferences(category) {
  var select = document.getElementById("preference");
  select.textContent = "";
  var choices = PREFERENCES[category];
  for (var i = 0; i < choices.length; i++) {
    var option = document.createElement("option");
    option.value = choices[i].value;
    option.textContent = choices[i].label;
    select.appendChild(option);
  }
}

function loadRecommendations() {
  var category = document.getElementById("category").value;
  var building = document.getElementById("building").value;
  var preference = document.getElementById("preference").value;

  var url;
  if (USE_MOCK) {
    url = "mock/recommendations.json";
  } else {
    url = "/api/recommendations?category=" + encodeURIComponent(category) +
          "&building=" + encodeURIComponent(building) +
          "&preference=" + encodeURIComponent(preference);
  }

  setStatus("Looking...", false);

  fetch(url)
    .then(function (response) {
      return response.json().then(function (data) {
        if (!response.ok) {
          throw new Error(data.error || "server answered " + response.status);
        }
        return data;
      });
    })
    .then(function (data) {
      showResults(data.results);
      if (data.results.length === 0) {
        setStatus("No places found for this choice.", false);
      } else {
        setStatus(data.results.length + " places, best first.", false);
      }
    })
    .catch(function (error) {
      document.getElementById("recoResults").textContent = "";
      setStatus("Could not load recommendations (" + error.message + ").", true);
    });
}

function showResults(results) {
  var list = document.getElementById("recoResults");
  list.textContent = "";

  for (var i = 0; i < results.length; i++) {
    var r = results[i];
    var li = document.createElement("li");
    li.className = r.status === "Unknown" ? "reco-item unknown" : "reco-item";

    var top = document.createElement("div");
    top.className = "reco-top";

    var name = document.createElement("a");
    name.className = "reco-name";
    name.href = "resource.html?id=" + encodeURIComponent(r.id);
    name.textContent = r.name;

    var score = document.createElement("span");
    score.className = "reco-score";
    score.textContent = Math.round(r.score * 100) + "%";

    top.appendChild(name);
    top.appendChild(score);

    var bar = document.createElement("div");
    bar.className = "score-bar";
    var fill = document.createElement("div");
    fill.className = "score-fill";
    fill.style.width = Math.round(r.score * 100) + "%";
    bar.appendChild(fill);

    var why = document.createElement("p");
    why.className = "reco-why";
    why.textContent = r.building + " · " + r.explanation;

    li.appendChild(top);
    li.appendChild(bar);
    li.appendChild(why);
    list.appendChild(li);
  }
}

function setStatus(text, isError) {
  var status = document.getElementById("recoStatus");
  status.textContent = text;
  status.className = isError ? "reco-status error" : "reco-status";
}
