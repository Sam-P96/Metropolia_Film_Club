const express = require("express");
const mongoose = require("mongoose");
const { requireAuth } = require("../middleware/auth");
const picker = require("../utils/picker");
const friends = require("../utils/pickerFriends");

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

// Every two members whose ranking they can compare, themselves among
// them, most alike first (?scope=mcu: Rank MCU's).
router.get("/compare/pairs", (req, res) => handle(res, () => picker.comparePairs(req.user._id, req.query.scope)));

// Their ranking next to one member's, over the films both have ranked
// (?scope=mcu: the MCU's only). ?and=<id>: that member's next to this
// one's, two other members.
router.get("/compare/:userId", (req, res) => {
    const and = req.query.and;
    if (!mongoose.isValidObjectId(req.params.userId) || (and != null && !mongoose.isValidObjectId(and))) {
        return res.status(404).json({ error: "That member has no ranking to compare." });
    }
    if (and != null) return handle(res, () => picker.compareOthers(req.user._id, req.params.userId, and, req.query.scope));
    return handle(res, () => picker.compare(req.user._id, req.params.userId, req.query.scope));
});

// ---------- Rank With Friends (utils/pickerFriends.js) ----------

// Their rankings: { current, past }.
router.get("/friends", (req, res) => handle(res, () => friends.groupsOf(req.user._id)));

// Everyone who follows them, for "Add All Followers": { users }.
router.get("/friends/followers", (req, res) => handle(res, () => friends.followersOf(req.user._id)));

// New Ranking, { title, films: [TMDB id], players: [member id] }: 2 to 20
// films. The players are invited, and told.
router.post("/friends", (req, res) => handle(res, () => friends.createGroup(req.user._id, req.body)));

// One ranking, if they're one of its players: its films (seen or not), the
// players, and once they've finished, every pair most alike first.
router.get("/friends/:id", (req, res) => handle(res, () => friends.viewGroup(req.params.id, req.user._id)));

// Accepting or declining the invitation. Answers like GET /friends/:id.
router.post("/friends/:id/accept", (req, res) => handle(res, () => friends.respond(req.params.id, req.user._id, true)));
router.post("/friends/:id/decline", (req, res) => handle(res, () => friends.respond(req.params.id, req.user._id, false)));

// Ranking it, like the other modes: open (the films they've rated or
// reviewed, and the question), a pick { rev, pair, winner }, a move { rev,
// id, to }, undo { rev }, and Rank Again. A page out of step gets a 409
// with code STALE.
router.post("/friends/:id/open", (req, res) => handle(res, () => friends.openGroup(req.params.id, req.user._id)));
router.post("/friends/:id/pick", (req, res) => handle(res, () => friends.pickInGroup(req.params.id, req.user._id, req.body)));
router.post("/friends/:id/move", (req, res) => handle(res, () => friends.moveInGroup(req.params.id, req.user._id, req.body)));
router.post("/friends/:id/undo", (req, res) => handle(res, () => friends.undoInGroup(req.params.id, req.user._id, req.body)));
router.post("/friends/:id/again", (req, res) => handle(res, () => friends.rankGroupAgain(req.params.id, req.user._id)));

// Deleting it: for everyone if they made it, else off their own lists
// (leaving it). Answers { deleted }.
router.delete("/friends/:id", (req, res) => handle(res, () => friends.removeGroup(req.params.id, req.user._id)));

module.exports = router;
