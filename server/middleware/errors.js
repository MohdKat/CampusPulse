class HttpError extends Error {
    constructor(status, message) {
        super(message);
        this.status = status;
    }
}

function apiNotFound(req, res) {
    res.status(404).json({ error: "API route not found" });
}

function errorHandler(err, req, res, next) {
    if (res.headersSent) return next(err);
    if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });
    if (err.type === "entity.parse.failed") return res.status(400).json({ error: "Invalid JSON" });
    if (err.type === "entity.too.large") return res.status(413).json({ error: "Request body is too large" });

    console.error("Request failed:", err.code || err.name);
    res.status(500).json({ error: "Internal server error" });
}

module.exports = { HttpError, apiNotFound, errorHandler };
