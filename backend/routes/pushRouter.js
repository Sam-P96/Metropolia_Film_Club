const express = require("express");
const { requireAuth } = require("../middleware/auth");
const push = require("../utils/push");

// Push notifications (utils/push.js). Which kinds a member gets is saved
// with the rest of their settings (PATCH /api/users/me, `push`); this is
// for the devices.
const router = express.Router();

async function handle(res, work) {
    try {
        res.json(await work());
    } catch (error) {
        if (!(error instanceof push.PushError)) throw error;
        res.status(error.status).json({ error: error.message });
    }
}

// The site's public VAPID key, which the browser subscribes with: { publicKey }.
router.get("/key", (req, res) => handle(res, () => push.publicKey()));

// This device, { subscription, device }: PushManager.subscribe's answer and
// a name for it.
router.post("/subscriptions", requireAuth, (req, res) => handle(res, () => push.subscribe(req.user._id, req.body)));

// Forgetting this device, { endpoint }.
router.delete("/subscriptions", requireAuth, (req, res) => handle(res, () => push.unsubscribe(req.user._id, req.body)));

// Sends a test to this device, { endpoint }: { reached }.
router.post("/test", requireAuth, (req, res) => handle(res, () => push.sendTest(req.user._id, req.body)));

module.exports = router;
