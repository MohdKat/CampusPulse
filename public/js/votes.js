var VOTES_USE_MOCK = false;

function setupVoteButtons(slot, info) {
  slot.textContent = "";
  slot.className = "vote-slot";

  var confirmBtn = document.createElement("button");
  confirmBtn.type = "button";
  confirmBtn.className = "vote-btn confirm";

  var disputeBtn = document.createElement("button");
  disputeBtn.type = "button";
  disputeBtn.className = "vote-btn dispute";

  var message = document.createElement("span");
  message.className = "vote-msg";
  message.setAttribute("role", "status");

  slot.appendChild(confirmBtn);
  slot.appendChild(disputeBtn);
  slot.appendChild(message);

  showCounts(confirmBtn, disputeBtn, info);

  confirmBtn.addEventListener("click", function () {
    sendVote(slot, info, "confirm", confirmBtn, disputeBtn, message);
  });
  disputeBtn.addEventListener("click", function () {
    sendVote(slot, info, "dispute", confirmBtn, disputeBtn, message);
  });
}

function showCounts(confirmBtn, disputeBtn, info) {
  confirmBtn.textContent = "✔ Confirm (" + info.confirms + ")";
  disputeBtn.textContent = "✖ Dispute (" + info.disputes + ")";
  confirmBtn.setAttribute("aria-pressed", info.myVote === "confirm");
  disputeBtn.setAttribute("aria-pressed", info.myVote === "dispute");
}

function sendVote(slot, info, type, confirmBtn, disputeBtn, message) {
  message.textContent = "";
  message.className = "vote-msg";

  var request;
  if (VOTES_USE_MOCK) {
    request = fakeServerVote(info, type);
  } else {
    request = fetch("/api/reports/" + info.reportId + "/vote", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: type })
    }).then(function (response) {
      return response.json().then(function (data) {
        if (response.status === 401) {
          throw new Error("Please sign in to vote.");
        }
        if (!response.ok) {
          throw new Error(data.error || "Something went wrong.");
        }
        return data;
      });
    });
  }

  confirmBtn.disabled = true;
  disputeBtn.disabled = true;

  request
    .then(function (data) {
      info.confirms = data.confirms;
      info.disputes = data.disputes;
      info.myVote = data.myVote;
      showCounts(confirmBtn, disputeBtn, info);
      announceChange(slot, data);
    })
    .catch(function (error) {
      message.textContent = error.message;
      message.className = "vote-msg error";
    })
    .then(function () {
      confirmBtn.disabled = false;
      disputeBtn.disabled = false;
    });
}

function announceChange(slot, data) {
  slot.dispatchEvent(new CustomEvent("vote-changed", { bubbles: true, detail: data }));
  if (window.BroadcastChannel) {
    new BroadcastChannel("campus-pulse").postMessage("vote-changed");
  }
}

function fakeServerVote(info, type) {
  return new Promise(function (resolve, reject) {
    if (info.isMine) {
      reject(new Error("You can't vote on your own report."));
      return;
    }
    var confirms = info.confirms;
    var disputes = info.disputes;
    if (info.myVote === "confirm") confirms = confirms - 1;
    if (info.myVote === "dispute") disputes = disputes - 1;
    if (type === "confirm") confirms = confirms + 1;
    if (type === "dispute") disputes = disputes + 1;
    resolve({ confirms: confirms, disputes: disputes, myVote: type });
  });
}
