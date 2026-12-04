// Access checks shared by every feature (spec 2, 10). Signing in stores the user's
// id and role in the session (req.session.userId, req.session.role).

// Signed-in users only: visitors get 401 so the page can send them to sign in.
function requireAuth(req, res, next) {
    if (!req.session || !req.session.userId) {
        return res.status(401).json({ error: 'Please sign in first.' });
    }
    next();
}

// Administrators only: the role is checked on the server, never trusted from the page.
function requireAdmin(req, res, next) {
    if (!req.session || !req.session.userId) {
        return res.status(401).json({ error: 'Please sign in first.' });
    }
    if (req.session.role !== 'admin') {
        return res.status(403).json({ error: 'Administrators only.' });
    }
    next();
}

module.exports = { requireAuth, requireAdmin };