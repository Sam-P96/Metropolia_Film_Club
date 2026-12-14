const express = require("express");
const mongoose = require("mongoose");
const { requireAuth } = require("../middleware/auth");
const picker = require("../utils/picker");

// Favourite Film Picker (utils/picker.js), for logged-in members.
const router = express.Router();
router.use(requireAuth);

async function handle(res, work) {
    try {
        res.json(await work());
    } catch (error) {
        if (!(error instanceof picker.PickerError)) throw error;
        res.status(error.status).json({ error: error.message, ...(error.code && { code: error.code }) });
    }
}

// The landing page: films in each mode, how far they've got, the bonus,
// and whether Compare is open.
router.get("/", (req, res) => handle(res, () => picker.summaryOf(req.user._id)));

// Opens a mode, { mode, minStars }: the films in play, the ranking so far
// and the next question.
router.post("/open", (req, res) => handle(res, () => picker.open(req.user._id, req.body)));

// A pick, { mode, minStars, rev, pair, winner }. A page out of step (a
// second tab picked first) gets a 409 with code STALE, and opens again.
router.post("/pick", (req, res) => handle(res, () => picker.pick(req.user._id, req.body)));

// Moves a film by hand, { mode, minStars, rev, id, to }: `to` is its new
// place, 0 for #1. Answers like /pick, with `result.moved`.
router.post("/move", (req, res) => handle(res, () => picker.moveFilm(req.user._id, req.body)));

// Takes back the last pick or move, { mode, minStars, rev }.
router.post("/undo", (req, res) => handle(res, () => picker.undo(req.user._id, req.body)));

// Rank Again, { mode, minStars }: starts that mode's ranking over. Answers
// like /open.
router.post("/again", (req, res) => handle(res, () => picker.rankAgain(req.user._id, req.body)));

// Clears every ranking.
router.delete("/", (req, res) => handle(res, () => picker.reset(req.user._id)));

// The members whose rankings they can compare with theirs.
router.get("/compare", (req, res) => handle(res, () => picker.comparable(req.user._id)));

// Their ranking next to one member's, over the films both have ranked
// (?scope=mcu: the MCU's only).
router.get("/compare/:userId", (req, res) => {
    if (!mongoose.isValidObjectId(req.params.userId)) return res.status(404).json({ error: "That member has no ranking to compare." });
    return handle(res, () => picker.compare(req.user._id, req.params.userId, req.query.scope));
});

module.exports = router;
