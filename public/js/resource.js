// Resource page (resource.html?id=N), spec 4: information, estimated status, latest reports
// and the report form. Everything is loaded with Fetch and drawn with the DOM; comments
// and names are always set with textContent, so nobody can inject HTML.
//
// The status and the history refresh without reloading the page when:
//   - this user submits a report (report form) or votes (vote buttons),
//   - another open tab reports or votes (BroadcastChannel 'campus-pulse'),
//   - a minute passes (so "6 min ago" stays true and old reports expire on screen).
window.addEventListener('load', () => {
    const resourceId = new URLSearchParams(window.location.search).get('id');
    const heading = document.getElementById('resourceName');
    const body = document.getElementById('resourceBody');
    const pageMessage = document.getElementById('pageMessage');
    const historyList = document.getElementById('historyList');

    let formReady = false;
    let refreshTimer = null;

    function showNotFound() {
        heading.textContent = 'Resource not found';
        document.getElementById('resourceMeta').textContent = '';
        body.hidden = true;
        pageMessage.textContent = 'Open a resource from the directory.';
    }

    if (!resourceId || !/^\d+$/.test(resourceId)) {
        showNotFound();
        return;
    }

    function load() {
        fetch('/api/resources/' + encodeURIComponent(resourceId))
            .then(response => response.json().then(data => {
                if (response.status === 404) return null;
                if (!response.ok) throw new Error(data.error || 'Could not load this resource.');
                return data;
            }))
            .then(resource => {
                if (resource === null) {
                    showNotFound();
                    return;
                }
                pageMessage.textContent = '';
                renderInfo(resource);
                renderStatus(resource.status, resource.serverTime);
                renderHistory(resource.reports, resource.serverTime);
                body.hidden = false;
                if (!formReady) {
                    formReady = true;
                    setupReportForm(document.getElementById('reportFormSlot'), resourceId, refreshSoon);
                }
            })
            .catch(error => {
                pageMessage.textContent = error.message;
            });
    }

    // Several signals can arrive together (a vote fires an event and a broadcast), so
    // they are gathered into a single request.
    function refreshSoon() {
        clearTimeout(refreshTimer);
        refreshTimer = setTimeout(load, 300);
    }

    historyList.addEventListener('vote-changed', refreshSoon);
    if (window.BroadcastChannel) {
        new BroadcastChannel('campus-pulse').addEventListener('message', refreshSoon);
    }
    setInterval(load, 60000);

    load();
});

function renderInfo(resource) {
    document.getElementById('resourceName').textContent = resource.name;
    document.title = resource.name + ' | Campus Pulse';
    document.getElementById('resourceMeta').textContent = resource.category + ' · ' + resource.building;
    document.getElementById('resourceDescription').textContent = resource.description || '';

    const facts = document.getElementById('resourceFacts');
    facts.textContent = '';
    addFact(facts, 'Building', resource.building);
    addFact(facts, 'Category', resource.category);
    if (resource.capacity !== null) addFact(facts, 'Capacity', resource.capacity + ' people');
    if (resource.features) addFact(facts, 'Features', resource.features);
}

function addFact(list, name, value) {
    const term = document.createElement('dt');
    term.textContent = name;
    const detail = document.createElement('dd');
    detail.textContent = value;
    list.appendChild(term);
    list.appendChild(detail);
}

function renderStatus(status, serverTime) {
    const label = document.getElementById('statusLabel');
    const summary = document.getElementById('statusSummary');
    const breakdown = document.getElementById('statusBreakdown');

    label.textContent = status.status;
    label.className = 'status-label ' + favorabilityClass(status.favorability);
    breakdown.textContent = '';

    if (status.status === 'Unknown') {
        summary.textContent = 'No reports in the last 2 hours, so the status is unknown. Be the first to report.';
        return;
    }

    const count = status.activeReports;
    summary.textContent =
        'Confidence ' + Math.round(status.confidence * 100) + '% · based on ' + count +
        ' report' + (count === 1 ? '' : 's') + ' from the last 2 hours · last report ' +
        timeAgo(status.lastReportAt, serverTime);

    // When reports disagree, show how the weight is shared between the conditions.
    if (status.breakdown.length > 1) {
        const total = status.breakdown.reduce((sum, part) => sum + part.weight, 0);
        status.breakdown.forEach(part => {
            const share = total > 0 ? Math.round(part.weight / total * 100) : 0;

            const row = document.createElement('div');
            row.className = 'breakdown-row';

            const name = document.createElement('span');
            name.className = 'breakdown-name';
            name.textContent = part.condition;

            const bar = document.createElement('span');
            bar.className = 'breakdown-bar';
            const fill = document.createElement('span');
            fill.style.width = share + '%';
            bar.appendChild(fill);

            const value = document.createElement('span');
            value.className = 'breakdown-value';
            value.textContent = share + '%';

            row.appendChild(name);
            row.appendChild(bar);
            row.appendChild(value);
            breakdown.appendChild(row);
        });
    }
}

function renderHistory(reports, serverTime) {
    const list = document.getElementById('historyList');
    list.textContent = '';

    if (reports.length === 0) {
        const empty = document.createElement('li');
        empty.className = 'history-empty';
        empty.textContent = 'No reports yet.';
        list.appendChild(empty);
        return;
    }

    reports.forEach(report => {
        const item = document.createElement('li');
        item.className = report.expired ? 'history-item expired' : 'history-item';

        const top = document.createElement('div');
        top.className = 'history-top';

        const chip = document.createElement('span');
        chip.className = 'condition-chip ' + favorabilityClass(report.favorability);
        chip.textContent = report.label;
        top.appendChild(chip);

        const meta = document.createElement('span');
        meta.className = 'history-meta';
        meta.textContent = report.author + ' · ' + timeAgo(report.createdAt, serverTime);
        top.appendChild(meta);

        if (report.expired) {
            const tag = document.createElement('span');
            tag.className = 'expired-tag';
            tag.textContent = 'Expired · not counted';
            top.appendChild(tag);
        }
        item.appendChild(top);

        if (report.comment) {
            const comment = document.createElement('p');
            comment.className = 'history-comment';
            comment.textContent = report.comment; // never innerHTML: comments are user text
            item.appendChild(comment);
        }

        const votes = document.createElement('div');
        item.appendChild(votes);
        renderVotes(votes, report);

        list.appendChild(item);
    });
}

// Ahmed's vote buttons (js/votes.js) when they are loaded; otherwise just the totals.
// Nobody can vote on their own report, so those show the totals only.
function renderVotes(slot, report) {
    const totals = report.confirms + ' confirmed · ' + report.disputes + ' disputed';
    if (report.isMine) {
        slot.className = 'vote-slot vote-mine';
        slot.textContent = 'Your report · ' + totals;
    } else if (typeof setupVoteButtons === 'function') {
        setupVoteButtons(slot, {
            reportId: report.id,
            confirms: report.confirms,
            disputes: report.disputes,
            myVote: report.myVote,
            isMine: report.isMine
        });
    } else {
        slot.className = 'vote-slot';
        slot.textContent = totals;
    }
}

function favorabilityClass(favorability) {
    if (favorability === 1) return 'good';
    if (favorability === 0) return 'neutral';
    if (favorability === -1) return 'bad';
    return 'unknown';
}

// "just now", "6 min ago", "2 h 5 min ago", measured on the server's clock.
function timeAgo(dateText, serverTime) {
    const minutes = Math.floor((new Date(serverTime) - new Date(dateText)) / 60000);
    if (minutes < 1) return 'just now';
    if (minutes < 60) return minutes + ' min ago';
    if (minutes < 24 * 60) {
        const hours = Math.floor(minutes / 60);
        const rest = minutes % 60;
        return hours + ' h ' + (rest > 0 ? rest + ' min ' : '') + 'ago';
    }
    return new Date(dateText).toLocaleString();
}
