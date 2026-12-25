const jwt = require("jsonwebtoken");
const User = require("../models/userModel");

// Ranked lowest to highest. Matches frontend/src/utils/permissions.js.
const ROLE_RANK = { user: 0, moderator: 1, admin: 2 };

// Reads "Authorization: Bearer <token>" and returns the user it belongs to,
// or null. Never throws, so routes can decide whether a login is required.
async function userFromRequest(req) {
    const [scheme, token] = (req.headers.authorization ?? "").split(" ");
    if (scheme !== "Bearer") return null;
    return userFromToken(token);
}

// The user a login token belongs to, or null. Play Live checks its
// connections with this too (games/farkle/live.js), so both use one login.
async function userFromToken(token) {
    if (!token || typeof token !== "string") return null;

    try {
        const { _id } = jwt.verify(token, process.env.SECRET);
        return await User.findById(_id).select("_id username role privacy pvp extra push macro feedBackground notificationsSeenAt bans").lean();
    } catch {
        return null;
    }
}

// What a member banned from the whole site can still do: download their
// data and delete their account (GDPR).
const ALWAYS_ALLOWED = [["GET", "/api/users/me/export"], ["DELETE", "/api/users/me"]];

// The route needs a logged-in member, who isn't banned from the site
// (an admin's ban from Steal and Defend's moderation, utils/steal/moderation.js).
async function requireAuth(req, res, next) {
    const user = await userFromRequest(req);

    if (!user) {
        return res.status(401).json({ error: "Please log in again." });
    }

    const path = (req.originalUrl ?? "").split("?")[0];
    if (!ALWAYS_ALLOWED.some(([method, allowed]) => req.method === method && path === allowed)) {
        const { siteBanOf, banMessage } = require("../utils/steal/moderation");
        const ban = await siteBanOf(user._id);
        if (ban) return res.status(403).json({ error: banMessage(ban, "site"), code: "BANNED" });
    }

    req.user = user;
    next();
}

// The route works for everyone, but answers differently for a logged-in
// member (their own private profile, for example).
async function optionalAuth(req, res, next) {
    req.user = await userFromRequest(req);
    next();
}

// Each role can do everything the ones below it can.
function hasRole(user, minimum) {
    return (ROLE_RANK[user?.role] ?? 0) >= ROLE_RANK[minimum];
}

// Whether `user` ranks above `other`: who may ban whom. Nobody outranks
// themselves or an equal, so admins can't be banned.
function outranks(user, other) {
    return (ROLE_RANK[user?.role] ?? 0) > (ROLE_RANK[other?.role] ?? 0);
}

// Who may approve or dismiss `requester`'s "Reset Locally" password reset:
// anyone who outranks them, or for an admin's, another admin. Approving
// lets whoever asked choose the password, so a moderator mustn't be able to
// take over a moderator's or admin's account, and nobody decides their own.
function canApproveReset(approver, requester) {
    if (String(approver._id) === String(requester._id)) return false;
    return outranks(approver, requester) || approver.role === "admin";
}

// Use after requireAuth.
function requireRole(minimum) {
    return (req, res, next) => {
        if (!hasRole(req.user, minimum)) {
            return res.status(403).json({ error: "You don't have permission to do that." });
        }

        next();
    };
}

module.exports = { requireAuth, optionalAuth, requireRole, hasRole, outranks, canApproveReset, userFromToken };
