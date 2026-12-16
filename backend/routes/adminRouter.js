const express = require("express");
const { listGrants, sendPpp, listMembers, awardPack } = require("../controllers/adminController");
const { requireAuth, requireRole } = require("../middleware/auth");
const mcu = require("../utils/pickerMcu");
const events = require("../utils/adminEvents");
const { startAdminRush, endAdminRush } = require("../utils/scratch");

// The admin panel (/admin), the Wallet's Send P-PP tool, the MCU list page
// (/admin/mcu) and the Admin Event Page (/admin/events): admins only,
// whatever their name.
const router = express.Router();

router.use(requireAuth, requireRole("admin"));

router.get("/grants", listGrants);
router.post("/grants", sendPpp);

// Award booster packs: every member (searchable), and a pack for one.
router.get("/members", listMembers);
router.post("/packs", awardPack);

// Favourite Film Picker's MCU list (utils/pickerMcu.js), on /admin/mcu.
// Each answers with the whole list: { films }.
const mcuRoute = (work) => async (req, res) => {
    try {
        res.json({ films: await work(req) });
    } catch (error) {
        if (!(error instanceof mcu.McuError)) throw error;
        res.status(error.status).json({ error: error.message });
    }
};
router.get("/mcu", mcuRoute(() => mcu.mcuFilms()));
// Adds a film: { tmdbId, phase } (phase can be left out).
router.post("/mcu", mcuRoute((req) => mcu.addMcuFilm(req.body, req.user._id)));
// Changes a film's phase: { phase } (null for none).
router.patch("/mcu/:tmdbId", mcuRoute((req) => mcu.setMcuPhase(req.params.tmdbId, req.body?.phase)));
router.delete("/mcu/:tmdbId", mcuRoute((req) => mcu.removeMcuFilm(req.params.tmdbId)));

// The Admin Event Page (utils/adminEvents.js), on /admin/events. Each
// answers with everything the page shows (eventsView).
const eventsRoute = (work) => async (req, res) => {
    try {
        await work(req);
        res.json(await events.eventsView());
    } catch (error) {
        if (!(error instanceof events.AdminEventsError)) throw error;
        res.status(error.status).json({ error: error.message });
    }
};
router.get("/events", eventsRoute(() => null));
// Starts a Golden Rush: { notify: ["nobody"] | ["everyone"] | "random"
// and/or "someone", someone (a member's id, for "someone") }.
router.post("/events/golden-rush", eventsRoute((req) => startAdminRush(req.user._id, req.body ?? {})));
// Ends it.
router.delete("/events/golden-rush", eventsRoute((req) => endAdminRush(req.user._id)));
// VIP tickets all day: { on }.
router.put("/events/vip", eventsRoute((req) => events.setVipAllDay(req.body?.on, req.user._id)));
// Kino Kasino's RTPs, in whole percent: any of { richestRtp, poorestRtp,
// soloRtp, inactiveRtp } (null for the traditional one). DELETE: Reset to
// Traditional.
router.patch("/events/slots", eventsRoute((req) => events.setSlotRtps(req.body ?? {}, req.user._id)));
router.delete("/events/slots", eventsRoute((req) => events.resetSlotRtps(req.user._id)));
// Box Office Crash: any of { rtp (whole percent, null for the traditional
// one), dailyLimits, protectAll }.
router.patch("/events/crash", eventsRoute((req) => events.setCrash(req.body ?? {}, req.user._id)));

module.exports = router;
