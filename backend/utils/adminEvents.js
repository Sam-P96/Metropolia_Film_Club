const mongoose = require("mongoose");
const AdminEvents = require("../models/adminEventsModel");
const User = require("../models/userModel");
const { LUCK } = require("../games/slots/luck");
const { CRASH } = require("../games/crash/engine");
const { CRASH_RULES } = require("../../shared/crash/rules.js");

// The Admin Event Page (/admin/events): what admins switch on, or change
// from the games' traditional numbers, kept in one record
// (models/adminEventsModel.js).
//
//   Golden Rush      started by an admin, on until one ends it, on top of
//                    the two a day (utils/scratch.js startAdminRush)
//   VIP all day      VIP scratch tickets on sale outside their hours
//   Kino Kasino      its RTPs (games/slots/luck.js LUCK): the richest and
//                    poorest active players (a straight line between them by
//                    rank), the only active player, and inactive players.
//                    Happy hours and the slot boost still run on top.
//   Box Office Crash its RTP (where every round starts), the daily rounds
//                    on or off, and the half of a loss back in every round
//
// The games read it all the time, so it's kept in memory: loaded once the
// database is connected, again every REFRESH_MS (in case another server
// changed it), and straight away when an admin changes it here.

const ID = "events";
const REFRESH_MS = 15 * 1000;

// What an admin can set, in whole percent. Kino Kasino has a weight table
// for every percent from 93 to 160 (games/slots/tables.json); a Crash
// round's start has to stay well inside its 25x cap.
const SLOT_RTP = { min: 93, max: 160 };
const CRASH_RTP = { min: 80, max: 120 };
const SLOT_KEYS = ["richestRtp", "poorestRtp", "soloRtp", "inactiveRtp"];
const NOTIFY = ["nobody", "everyone", "random", "someone"];

class AdminEventsError extends Error {
    constructor(message, status = 400) {
        super(message);
        this.status = status;
    }
}

const blank = () => ({
    goldenRush: { on: false, since: null, by: null, notify: [], someone: null, told: 0 },
    vipAllDay: false,
    slots: Object.fromEntries(SLOT_KEYS.map((key) => [key, null])),
    crash: { rtp: null, dailyLimits: true, protectAll: false },
});

// A stored record as settings, anything missing at its default.
function settingsOf(doc) {
    const base = blank();
    if (!doc) return base;
    return {
        goldenRush: { ...base.goldenRush, ...(doc.goldenRush ?? {}) },
        vipAllDay: Boolean(doc.vipAllDay),
        slots: { ...base.slots, ...(doc.slots ?? {}) },
        crash: { ...base.crash, ...(doc.crash ?? {}) },
    };
}

let current = blank();
let timer = null;

// The settings as they are now (from memory: never waits).
const adminEvents = () => current;

// Reads them from the database again.
async function loadAdminEvents() {
    current = settingsOf(await AdminEvents.findById(ID).lean());
    return current;
}

// Loads them, and again every REFRESH_MS. Call once, after the database is
// connected.
function startAdminEvents() {
    if (timer) return Promise.resolve(current);
    timer = setInterval(() => loadAdminEvents().catch((error) => console.error("Couldn't load the Admin Event Page's settings:", error.message)), REFRESH_MS);
    timer.unref?.();
    return loadAdminEvents();
}

// Saves `set` (dotted paths) and takes the result as the settings now.
async function change(set, adminId) {
    const doc = await AdminEvents.findOneAndUpdate({ _id: ID }, { $set: { ...set, updatedBy: adminId ?? null } }, { upsert: true, returnDocument: "after", setDefaultsOnInsert: true }).lean();
    current = settingsOf(doc);
    return current;
}

// ---- What the games use ----

// Kino Kasino's luck numbers: LUCK, with any RTP an admin has changed.
function slotLuckNumbers() {
    const changed = Object.fromEntries(SLOT_KEYS.filter((key) => current.slots[key] != null).map((key) => [key, current.slots[key]]));
    return { ...LUCK, ...changed };
}

// Where every Crash round starts (its RTP): an admin's, or `config`'s own.
const crashStart = (config = CRASH) => current.crash.rtp ?? config.start;

// Whether Crash's daily rounds are capped today, and whether every round
// gets the half of a loss back.
const crashDailyLimits = () => current.crash.dailyLimits !== false;
const crashProtectAll = () => current.crash.protectAll === true;

// Whether an admin started a Golden Rush that's still on.
const adminRushOn = () => current.goldenRush.on === true;

// Whether VIP tickets are on sale all day.
const vipAllDay = () => current.vipAllDay === true;

// ---- Changing them ----

const percent = (share) => (share == null ? null : Math.round(share * 1000) / 10);

// A whole percent from `range.min` to `range.max`, as a share of 1, or
// throws saying what `what` can be.
function shareOf(value, range, what) {
    const number = Number(value);
    if (value === null || value === "" || !Number.isInteger(number) || number < range.min || number > range.max) {
        throw new AdminEventsError(`${what} is a whole percent from ${range.min}% to ${range.max}%.`);
    }
    return number / 100;
}

const SLOT_NAMES = {
    richestRtp: "The richest active player's RTP",
    poorestRtp: "The poorest active player's RTP",
    soloRtp: "The only active player's RTP",
    inactiveRtp: "Inactive players' RTP",
};

// Kino Kasino's RTPs from the page, in whole percent ({ richestRtp: 99,
// ... }): any of them, each null to go back to the traditional one.
function setSlotRtps(values = {}, adminId) {
    const set = {};
    for (const key of SLOT_KEYS) {
        if (!(key in values)) continue;
        set[`slots.${key}`] = values[key] === null ? null : shareOf(values[key], SLOT_RTP, SLOT_NAMES[key]);
    }
    if (Object.keys(set).length === 0) throw new AdminEventsError("Nothing to change.");
    return change(set, adminId);
}

// Every Kino Kasino RTP back to the traditional ones.
const resetSlotRtps = (adminId) => change(Object.fromEntries(SLOT_KEYS.map((key) => [`slots.${key}`, null])), adminId);

// Box Office Crash from the page: any of { rtp (whole percent, or null for
// the traditional one), dailyLimits, protectAll }.
function setCrash(values = {}, adminId) {
    const set = {};
    if ("rtp" in values) set["crash.rtp"] = values.rtp === null ? null : shareOf(values.rtp, CRASH_RTP, "Box Office Crash's RTP");
    for (const key of ["dailyLimits", "protectAll"]) {
        if (!(key in values)) continue;
        if (typeof values[key] !== "boolean") throw new AdminEventsError("Turn it on or off.");
        set[`crash.${key}`] = values[key];
    }
    if (Object.keys(set).length === 0) throw new AdminEventsError("Nothing to change.");
    return change(set, adminId);
}

// VIP tickets on sale all day, or only in their hours again.
function setVipAllDay(on, adminId) {
    if (typeof on !== "boolean") throw new AdminEventsError("Turn it on or off.");
    return change({ vipAllDay: on }, adminId);
}

// Who to tell about a Golden Rush an admin starts: some of NOTIFY, with
// "nobody" on its own and "everyone" taking in the rest. `someone`: a
// member's id, for "someone". Resolves to { notify, someone }.
async function rushAudience(notify, someone) {
    const picked = [...new Set(Array.isArray(notify) ? notify : [])];
    if (picked.length === 0) throw new AdminEventsError("Tick who to tell: nobody, everyone, one person at random or someone specific.");
    if (picked.some((choice) => !NOTIFY.includes(choice))) throw new AdminEventsError("Tick who to tell from the list.");
    if (picked.includes("nobody") && picked.length > 1) throw new AdminEventsError("Notify Nobody can't go with telling anyone.");
    const audience = picked.includes("everyone") ? ["everyone"] : picked;
    if (!audience.includes("someone")) return { notify: audience, someone: null };
    if (!someone || !mongoose.isValidObjectId(someone) || !(await User.exists({ _id: someone }))) throw new AdminEventsError("Pick the member to tell.");
    return { notify: audience, someone: new mongoose.Types.ObjectId(String(someone)) };
}

// The Golden Rush's record, as utils/scratch.js startAdminRush and
// endAdminRush leave it. Only on if it was off (and off only if it was
// on), so two admins can't both start one: resolves to the settings, or
// null if it was already that way.
async function setRush(rush, adminId) {
    const doc = await AdminEvents.findOneAndUpdate(
        { _id: ID, "goldenRush.on": { $ne: rush.on } },
        { $set: { goldenRush: rush, updatedBy: adminId ?? null } },
        { upsert: true, returnDocument: "after", setDefaultsOnInsert: true }
    )
        .lean()
        .catch((error) => {
            if (error.code === 11000) return null; // it was already that way
            throw error;
        });
    if (!doc) {
        await loadAdminEvents();
        return null;
    }
    current = settingsOf(doc);
    return current;
}

// Records how many members heard about the rush on now.
async function setRushTold(since, told) {
    const doc = await AdminEvents.findOneAndUpdate({ _id: ID, "goldenRush.since": since }, { $set: { "goldenRush.told": told } }, { returnDocument: "after" }).lean();
    if (doc) current = settingsOf(doc);
}

// ---- The page ----

// Everything the Admin Event Page shows: the settings now, beside the
// traditional ones. RTPs in percent.
async function eventsView() {
    const settings = await loadAdminEvents();
    const { goldenRush: rush } = settings;
    const ids = [rush.by, rush.someone].filter(Boolean);
    const users = ids.length ? await User.find({ _id: { $in: ids } }).select("username").lean() : [];
    const nameOf = (id) => (id ? (users.find((user) => String(user._id) === String(id))?.username ?? "a deleted member") : null);
    const luck = slotLuckNumbers();
    return {
        goldenRush: { on: rush.on, since: rush.since, by: nameOf(rush.by), notify: rush.notify, someone: rush.someone ? { _id: rush.someone, username: nameOf(rush.someone) } : null, told: rush.told },
        vipAllDay: settings.vipAllDay,
        slots: {
            now: Object.fromEntries(SLOT_KEYS.map((key) => [key, percent(luck[key])])),
            changed: Object.fromEntries(SLOT_KEYS.map((key) => [key, settings.slots[key] != null])),
            traditional: Object.fromEntries(SLOT_KEYS.map((key) => [key, percent(LUCK[key])])),
            activeDays: LUCK.activeDays,
            range: SLOT_RTP,
        },
        crash: {
            rtp: percent(crashStart()),
            changed: settings.crash.rtp != null,
            traditional: percent(CRASH.start),
            range: CRASH_RTP,
            dailyLimits: settings.crash.dailyLimits,
            protectAll: settings.crash.protectAll,
            roundsPerDay: CRASH_RULES.roundsPerDay,
            protectedPlayers: CRASH_RULES.protectedPlayers,
            protectShare: CRASH_RULES.protectShare,
        },
    };
}

module.exports = {
    AdminEventsError,
    SLOT_RTP,
    CRASH_RTP,
    adminEvents,
    loadAdminEvents,
    startAdminEvents,
    slotLuckNumbers,
    crashStart,
    crashDailyLimits,
    crashProtectAll,
    adminRushOn,
    vipAllDay,
    setSlotRtps,
    resetSlotRtps,
    setCrash,
    setVipAllDay,
    rushAudience,
    setRush,
    setRushTold,
    eventsView,
};
