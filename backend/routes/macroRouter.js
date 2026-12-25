const express = require("express");
const { requireAuth, requireRole } = require("../middleware/auth");
const macro = require("../utils/macro");

// Macro Log Kaverit (utils/macro.js), the Kino Kaverit Extra food diary for
// admins and the members they invite.
const router = express.Router();
router.use(requireAuth);

const sendError = (res, error) => res.status(error.status).json({ error: error.message, ...(error.code && { code: error.code }), ...error.extra });

async function handle(res, work) {
    try {
        res.json(await work());
    } catch (error) {
        if (!(error instanceof macro.MacroError)) throw error;
        sendError(res, error);
    }
}

// Their invitation, from the notification or the app's page: { extra,
// macro }, their settings after.
router.post("/invite/accept", (req, res) => handle(res, () => macro.answerInvite(req.user, true)));
router.post("/invite/decline", (req, res) => handle(res, () => macro.answerInvite(req.user, false)));

// Their own data, whether or not they can still use it: everything they
// saved, or deleting it.
router.get("/export", (req, res) => handle(res, () => macro.exportMacro(req.user._id)));
router.delete("/data", (req, res) => handle(res, () => macro.deleteData(req.user._id)));

// Admins: who can use it ({ people }), members to invite (?q=, { users }),
// inviting ({ user }: { person }) and taking access away.
router.get("/access", requireRole("admin"), (req, res) => handle(res, () => macro.people()));
router.get("/access/search", requireRole("admin"), (req, res) => handle(res, () => macro.searchMembers(req.query.q)));
router.post("/access", requireRole("admin"), (req, res) => handle(res, () => macro.invite(req.user._id, req.body?.user)));
router.delete("/access/:id", requireRole("admin"), (req, res) => handle(res, () => macro.removeAccess(req.params.id)));

// The rest is the app itself: for admins and members, with Extra on.
// Anyone else gets what their page shows instead (utils/macro.js checkOpen).
router.use(async (req, res, next) => {
    try {
        await macro.checkOpen(req.user);
    } catch (error) {
        if (!(error instanceof macro.MacroError)) throw error;
        return sendError(res, error);
    }
    next();
});

// Opening it (?from=YYYY-MM-DD, their day): { access, log, days }.
router.get("/", (req, res) => handle(res, () => macro.open(req.user, req.query)));

// Saving the log, { rev, data }: { rev }, or a 409 STALE with the newer one.
router.put("/log", (req, res) => handle(res, () => macro.saveLog(req.user._id, req.body)));

// Older days, ?from=&to=: { days }.
router.get("/days", (req, res) => handle(res, () => macro.daysOf(req.user._id, req.query)));

// Saving a day, { rev, entries }: { rev }, or a 409 STALE with the newer one.
router.put("/days/:date", (req, res) => handle(res, () => macro.saveDay(req.user._id, req.params.date, req.body)));

// What everyone else shared: { items }.
router.get("/shared", (req, res) => handle(res, () => macro.sharedFor(req.user._id)));

module.exports = router;
