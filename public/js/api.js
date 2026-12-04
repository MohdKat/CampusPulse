export async function fetchJson(url, { method = "GET", body, signal } = {}) {
    const headers = { Accept: "application/json" };
    if (body !== undefined) headers["Content-Type"] = "application/json";
    let response;
    try {
        response = await fetch(url, {
            method, headers, signal, credentials: "same-origin", body: JSON.stringify(body)
        });
    } catch (error) {
        if (error.name === "AbortError") throw error;
        throw new Error("Could not connect to CampusPulse. Try again.");
    }
    const data = await response.json().catch(() => null);
    if (!response.ok || !data) {
        const error = new Error(data?.error || "Could not load the requested information.");
        error.status = response.status;
        throw error;
    }
    return data;
}

export function feedback(element, message = "", state = "") {
    element.textContent = message;
    element.dataset.state = state;
    element.hidden = !message;
}

export async function withFeedback(element, loading, action) {
    feedback(element, loading, "loading");
    try {
        const result = await action();
        feedback(element);
        return result;
    } catch (error) {
        feedback(element, error.message, "error");
        throw error;
    }
}
