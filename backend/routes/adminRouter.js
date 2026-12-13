const express = require("express");
const { listGrants, sendPpp, listMembers, awardPack } = require("../controllers/adminController");
const { requireAuth, requireRole } = require("../middleware/auth");
const mcu = require("../utils/pickerMcu");

// The admin panel (/admin), the Wallet's Send P-PP tool and the MCU list
// page (/admin/mcu): admins only, whatever their name.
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

module.exports = router;
