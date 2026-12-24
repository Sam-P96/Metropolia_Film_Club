const express = require("express");
const { requireAuth } = require("../middleware/auth");
const gym = require("../utils/gym");

// Gym Kaverit (utils/gym.js), the first Kino Kaverit Extra app: for logged-in
// members with Kino Kaverit Extra on (Edit profile).
const router = express.Router();
router.use(requireAuth);
router.use((req, res, next) => {
    if (req.user.extra) return next();
    res.status(403).json({ error: "Turn on Kino Kaverit Extra in Edit profile to use Gym Kaverit.", code: "EXTRA_OFF" });
});

async function handle(res, work) {
    try {
        res.json(await work());
    } catch (error) {
        if (!(error instanceof gym.GymError)) throw error;
        res.status(error.status).json({ error: error.message, ...(error.code && { code: error.code }), ...error.extra });
    }
}

// Their whole log: { rev, data }.
router.get("/log", (req, res) => handle(res, () => gym.logOf(req.user._id)));

// Saving it, { rev, data }: answers { rev }. A log saved since somewhere else
// gets a 409 with code STALE and the newer { rev, data }.
router.put("/log", (req, res) => handle(res, () => gym.saveLog(req.user._id, req.body)));

// The rest timer, { at, body } or { at: null }: the push notification when
// rest is over, for a phone whose page isn't open (utils/push.js).
router.put("/rest", (req, res) => handle(res, () => gym.setRestAlert(req.user._id, req.body)));

// Who they can share a plan with (friends: they follow each other), each
// with the last plan they shared with them: { users }.
router.get("/friends", (req, res) => handle(res, () => gym.friendsOf(req.user._id)));

// Sharing, { workouts: [workout id], to: [member id] }: answers { sent }.
router.post("/shares", (req, res) => handle(res, () => gym.sharePlan(req.user._id, req.body)));

// Plans waiting for their answer: { shares }.
router.get("/shares", (req, res) => handle(res, () => gym.waitingFor(req.user._id)));

// One plan sent to them: { share }.
router.get("/shares/:id", (req, res) => handle(res, () => gym.viewShare(req.params.id, req.user._id)));

// Accepting, { rev, weights: { [name key]: kg } }: answers { rev, data, added }.
router.post("/shares/:id/accept", (req, res) => handle(res, () => gym.acceptShare(req.params.id, req.user._id, req.body)));

router.post("/shares/:id/decline", (req, res) => handle(res, () => gym.declineShare(req.params.id, req.user._id)));

module.exports = router;
