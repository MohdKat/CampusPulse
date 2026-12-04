// Resource page (resource.html?id=N). Shows the resource's name and the report form;
// the estimated status and report history are added in the next push.
window.addEventListener('load', () => {
    const resourceId = new URLSearchParams(window.location.search).get('id');
    const heading = document.getElementById('resourceName');
    const slot = document.getElementById('reportFormSlot');

    function showNotFound() {
        heading.textContent = 'Resource not found';
        slot.textContent = 'Open a resource from the directory.';
    }

    if (!resourceId || !/^\d+$/.test(resourceId)) {
        showNotFound();
        return;
    }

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
            heading.textContent = resource.name;
            document.title = resource.name + ' | Campus Pulse';
            setupReportForm(slot, resourceId);
        })
        .catch(error => {
            slot.textContent = error.message;
        });
});
