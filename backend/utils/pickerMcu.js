const PickerMcu = require("../models/pickerMcuModel");
const { getMovie } = require("../services/tmdbService");
const { MCU_DEFAULTS, MCU_PHASES } = require("../../shared/picker/rules.js");

// The MCU list for Favourite Film Picker's Rank MCU. A member's Rank MCU
// is the films on it that they've rated or reviewed (utils/picker.js), so a
// film they haven't seen never shows. Admins add to it and take from it
// (routes/adminRouter.js, /admin/mcu). It starts as MCU_DEFAULTS.

class McuError extends Error {
    constructor(message, status = 400) {
        super(message);
        this.status = status;
    }
}

const byRelease = (a, b) => (a.year ?? 9999) - (b.year ?? 9999) || a.title.localeCompare(b.title);

// The list, oldest film first. Made from MCU_DEFAULTS the first time.
async function mcuFilms() {
    const doc = await PickerMcu.findOneAndUpdate(
        { key: "mcu" },
        { $setOnInsert: { films: MCU_DEFAULTS } },
        { upsert: true, returnDocument: "after", lean: true }
    );
    return [...doc.films].sort(byRelease);
}

// The list as a Map of TMDB id to phase (null: none given), for the
// picker's modes.
async function mcuMap() {
    return new Map((await mcuFilms()).map((film) => [film.tmdbId, film.phase ?? null]));
}

const phaseOf = (value) => {
    if (value == null || value === "") return null;
    const phase = Number(value);
    if (!MCU_PHASES.includes(phase)) throw new McuError(`A phase is ${MCU_PHASES[0]} to ${MCU_PHASES.at(-1)}, or none.`);
    return phase;
};

// Adds a film by its TMDB id, with its title, year and poster from TMDB
// (`lookup`, for tests). Resolves to the list.
async function addMcuFilm({ tmdbId, phase } = {}, adminId = null, lookup = getMovie) {
    const id = Number(tmdbId);
    if (!Number.isInteger(id) || id <= 0) throw new McuError("Pick a film to add.");
    const thePhase = phaseOf(phase);
    await mcuFilms();

    let movie;
    try {
        movie = await lookup(id);
    } catch {
        throw new McuError("Couldn't reach TMDB. Try again in a moment.", 502);
    }
    if (!movie) throw new McuError("TMDB has no film with that id.", 404);

    const film = {
        tmdbId: id,
        title: movie.title,
        year: movie.year ? Number(movie.year) : null,
        posterPath: movie.posterPath ?? null,
        phase: thePhase,
        addedBy: adminId,
        addedAt: new Date(),
    };
    const result = await PickerMcu.updateOne({ key: "mcu", "films.tmdbId": { $ne: id } }, { $push: { films: film } });
    if (!result.matchedCount) throw new McuError(`${movie.title} is already on the MCU list.`, 409);
    return mcuFilms();
}

// Changes a film's phase. Resolves to the list.
async function setMcuPhase(tmdbId, phase) {
    const thePhase = phaseOf(phase);
    await mcuFilms();
    const result = await PickerMcu.updateOne({ key: "mcu", "films.tmdbId": Number(tmdbId) }, { $set: { "films.$.phase": thePhase } });
    if (!result.matchedCount) throw new McuError("That film isn't on the MCU list.", 404);
    return mcuFilms();
}

// Takes a film off. Members' rankings keep it; it just isn't in Rank MCU
// any more. Resolves to the list.
async function removeMcuFilm(tmdbId) {
    await mcuFilms();
    const id = Number(tmdbId);
    const result = await PickerMcu.updateOne({ key: "mcu", "films.tmdbId": id }, { $pull: { films: { tmdbId: id } } });
    if (!result.matchedCount) throw new McuError("That film isn't on the MCU list.", 404);
    return mcuFilms();
}

module.exports = { McuError, mcuFilms, mcuMap, addMcuFilm, setMcuPhase, removeMcuFilm };
