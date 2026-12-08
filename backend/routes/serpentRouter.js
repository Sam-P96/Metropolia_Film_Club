const express = require("express");
const { requireAuth } = require("../middleware/auth");
const { requireDevTools } = require("../middleware/devTools");
const serpent = require("../utils/serpent");

// Wormhole Serpent (utils/serpent.js), for logged-in members. Every answer
// carries `status`, where they stand after it.
const router = express.Router();
router.use(requireAuth);

async function handle(req, res, work) {
    try {
        const result = await work();
        res.json({ ...result, status: await serpent.statusOf(req.user._id) });
    } catch (error) {
        if (!(error instanceof serpent.SerpentError) && !(error instanceof serpent.WalletError)) throw error;
        res.status(error.status).json({ error: error.message, ...(error.code && { code: error.code }) });
    }
}

// Their points, cash-outs left today, their best, the site's best runs,
// and a scored run still waiting.
router.get("/", (req, res) => handle(req, res, async () => ({})));

// A new run: { bet, engine } (one of the bets, or 0 for free play; the
// page's engine fingerprint). Answers with the run and its seed. A page
// running another engine than the server's is refused with a 409, code
// OUTDATED, before anything is taken (utils/serpent.js checkEngine).
router.post("/runs", (req, res) =>
    handle(req, res, async () => {
        serpent.checkEngine(req.body?.engine);
        return { run: await serpent.startRun(req.user._id, Number(req.body?.bet)) };
    })
);

// A new Endurance Mode run: { engine }, its entry (1,000 PP) into the
// round's pot. Answers with the run and its seed; it finishes like any run.
// Out of date: refused like a run.
router.post("/endurance/runs", (req, res) =>
    handle(req, res, async () => {
        serpent.checkEngine(req.body?.engine);
        return { run: await serpent.startEnduranceRun(req.user._id) };
    })
);

// The run's over on the page: { inputs, endTick }. Scored here, or handed
// back if the server was updated during it (409, code OUTDATED).
router.post("/runs/:id/finish", (req, res) =>
    handle(req, res, () => serpent.finishRun(req.user._id, req.params.id, { inputs: req.body?.inputs, endTick: req.body?.endTick }))
);

router.post("/runs/:id/cashout", (req, res) => handle(req, res, () => serpent.cashOut(req.user._id, req.params.id)));

router.post("/runs/:id/discard", (req, res) => handle(req, res, async () => ({ run: await serpent.discard(req.user._id, req.params.id) })));

// Developer tool only (middleware/devTools.js: on your own computer, with
// GOMOKU_DEV_TOOLS=true; a 404 anywhere else): today's cash-outs and
// Endurance runs back.
router.post("/dev/reset-day", requireDevTools, (req, res) => handle(req, res, async () => ({ reset: Boolean(await serpent.resetDay(req.user._id)) })));

module.exports = router;
