// Report form (spec 5). Loads this resource's choices from the server, sends the report
// with Fetch, and shows the server's answer without reloading the page. Every rule
// (valid condition, 300 characters, one report per 10 minutes) is checked again on the server.
//
// Usage: setupReportForm(container, resourceId, onReported)
//   onReported(result) is called after a successful report with { report, status }.

const COMMENT_LIMIT = 300;

function setupReportForm(container, resourceId, onReported) {
    container.textContent = 'Loading report options…';

    fetch('/api/resources/' + encodeURIComponent(resourceId) + '/conditions')
        .then(response => response.json().then(data => {
            if (!response.ok) throw new Error(data.error || 'Could not load the report form.');
            return data;
        }))
        .then(data => buildReportForm(container, resourceId, data.conditions, onReported))
        .catch(error => {
            container.textContent = error.message;
        });
}

function buildReportForm(container, resourceId, conditions, onReported) {
    container.textContent = '';

    const form = document.createElement('form');
    form.className = 'report-form';
    form.noValidate = true;

    // One radio button per condition, each with its own label.
    const fieldset = document.createElement('fieldset');
    const legend = document.createElement('legend');
    legend.textContent = 'What is it like right now?';
    fieldset.appendChild(legend);

    conditions.forEach(condition => {
        const option = document.createElement('div');
        option.className = 'report-option';

        const input = document.createElement('input');
        input.type = 'radio';
        input.name = 'condition';
        input.id = 'condition-' + condition.code;
        input.value = condition.code;

        const label = document.createElement('label');
        label.htmlFor = input.id;
        label.textContent = condition.label;

        option.appendChild(input);
        option.appendChild(label);
        fieldset.appendChild(option);
    });
    form.appendChild(fieldset);

    const commentLabel = document.createElement('label');
    commentLabel.htmlFor = 'report-comment';
    commentLabel.textContent = 'Comment (optional)';

    const comment = document.createElement('textarea');
    comment.id = 'report-comment';
    comment.name = 'comment';
    comment.rows = 3;
    comment.maxLength = COMMENT_LIMIT;

    const counter = document.createElement('span');
    counter.className = 'report-counter';
    const updateCounter = () => {
        counter.textContent = comment.value.length + ' / ' + COMMENT_LIMIT;
    };
    updateCounter();
    comment.addEventListener('input', updateCounter);

    const button = document.createElement('button');
    button.type = 'submit';
    button.textContent = 'Submit report';

    const message = document.createElement('p');
    message.className = 'report-message';
    message.setAttribute('role', 'status');

    form.appendChild(commentLabel);
    form.appendChild(comment);
    form.appendChild(counter);
    form.appendChild(button);
    form.appendChild(message);
    container.appendChild(form);

    form.addEventListener('submit', event => {
        event.preventDefault();

        const chosen = form.querySelector('input[name="condition"]:checked');
        if (!chosen) {
            showReportMessage(message, 'Choose a condition first.', true);
            return;
        }

        button.disabled = true;
        showReportMessage(message, 'Sending…', false);

        fetch('/api/resources/' + encodeURIComponent(resourceId) + '/reports', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ condition: chosen.value, comment: comment.value })
        })
            .then(response => response.json().then(data => {
                if (response.status === 401) {
                    // Visitors are sent to sign in, then back to this page (spec 2).
                    const back = window.location.pathname + window.location.search;
                    window.location.href = 'login.html?next=' + encodeURIComponent(back);
                    return null;
                }
                if (!response.ok) throw new Error(data.error || 'Could not save your report.');
                return data;
            }))
            .then(data => {
                if (data === null) return;
                form.reset();
                updateCounter();
                showReportMessage(message, 'Thanks! Your report was saved.', false);
                // Tell other open pages (the dashboard) that something changed.
                if (window.BroadcastChannel) {
                    new BroadcastChannel('campus-pulse').postMessage('report-added');
                }
                if (typeof onReported === 'function') onReported(data);
            })
            .catch(error => {
                showReportMessage(message, error.message, true);
            })
            .then(() => {
                button.disabled = false;
            });
    });
}

function showReportMessage(element, text, isError) {
    element.textContent = text;
    element.className = isError ? 'report-message error' : 'report-message';
}