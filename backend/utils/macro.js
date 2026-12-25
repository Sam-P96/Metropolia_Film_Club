const mongoose = require("mongoose");
const MacroLog = require("../models/macroLogModel");
const MacroDay = require("../models/macroDayModel");
const User = require("../models/userModel");
const Notification = require("../models/notificationModel");
const { MEMBER_FIELDS, userSummary } = require("./serialize");
const { emptyLog, isDay, LOG_LISTS, MAX_ENTRIES } = require("../../shared/macro/log.js");

// Macro Log Kaverit, the Kino Kaverit Extra food diary
// (routes/macroRouter.js, frontend/src/pages/MacroLogKaverit.jsx), only for
// admins and the members they invite. The page does the counting: it keeps
// each member's log (shared/macro/log.js), saved whole, and their diary, a
// day at a time. The server keeps them, finds the foods, meals and recipes
// members share with each other, and looks after who can use it.

// How big the log and one day can get: far more than anyone needs.
const MAX_LOG_BYTES = 2 * 1024 * 1024;
const MAX_DAY_BYTES = 256 * 1024;
// How far back opening it brings their diary: Progress goes back 90 days,
// and the foods they had recently come from it. Older days come as they
// go to them.
const DAYS_OPENED = 120;
// How many days one ask for older ones can cover.
const MAX_DAYS_ASKED = 400;
// How many members a search for someone to invite shows.
const SEARCH_LIMIT = 20;

class MacroError extends Error {
    constructor(status, message, code, extra) {
        super(message);
        this.status = status;
        this.code = code;
        this.extra = extra;
    }
}

// ---------- Who can use it ----------

// "admin" (always), "member" (invited and accepted), or null.
function accessOf(user) {
    if (user?.role === "admin") return "admin";
    return user?.macro?.status === "member" ? "member" : null;
}

// What the page and the menu need to know about it: "admin", "member",
// "invited" (waiting for their answer, or declined: they can still accept),
// or null. With their other settings (serialize.js ownSettings).
function macroSettingOf(user) {
    const access = accessOf(user);
    if (access) return access;
    return ["invited", "declined"].includes(user?.macro?.status) ? "invited" : null;
}

// Everyone who can use it, as Mongo looks for them.
const CAN_USE = { $or: [{ role: "admin" }, { "macro.status": "member" }] };

// ---------- Opening it ----------

// Whether `user` may open the app. Throws what the page shows instead: an
// invitation to answer (INVITED), access that was taken away from someone
// with a log still here (REMOVED: they can take it or delete it), nothing
// at all for anyone else (404 NOT_FOUND), or Extra being off (EXTRA_OFF).
async function checkOpen(user) {
    if (!accessOf(user)) {
        const status = user?.macro?.status;
        if (status === "invited" || status === "declined") {
            const by = user.macro.by ? await User.findById(user.macro.by).select(MEMBER_FIELDS).lean() : null;
            throw new MacroError(403, "You're invited to Macro Log Kaverit.", "INVITED", { invite: { status, by: userSummary(by), at: user.macro.at } });
        }
        if (await MacroLog.exists({ user: user._id })) throw new MacroError(403, "You don't have access to Macro Log Kaverit any more.", "REMOVED");
        throw new MacroError(404, "There's nothing at this address.", "NOT_FOUND");
    }
    if (!user.extra) throw new MacroError(403, "Turn on Kino Kaverit Extra in Edit profile to use Macro Log Kaverit.", "EXTRA_OFF");
}

// { rev, data }: rev 0 and an empty log before they've saved anything.
async function logOf(userId) {
    const log = await MacroLog.findOne({ user: userId }).select("rev data").lean();
    return { rev: log?.rev ?? 0, data: log?.data ? { ...emptyLog(), ...log.data } : emptyLog() };
}

const dayList = (days) => Object.fromEntries(days.map((day) => [day.date, { rev: day.rev, entries: day.entries ?? [] }]));

// Opening the app: { access, log: { rev, data }, days: { [date]: { rev,
// entries } } }, the days from `from` (theirs: the server doesn't know
// their time zone), or the last DAYS_OPENED by its own clock.
async function open(user, { from } = {}) {
    await checkOpen(user);
    const since = isDay(from) ? from : new Date(Date.now() - DAYS_OPENED * 86400000).toISOString().slice(0, 10);
    const [log, days] = await Promise.all([logOf(user._id), MacroDay.find({ user: user._id, date: { $gte: since } }).select("date rev entries").lean()]);
    return { access: accessOf(user), log, days: dayList(days) };
}

// Days `from` to `to` (both theirs, at most MAX_DAYS_ASKED apart): { days }.
async function daysOf(userId, { from, to } = {}) {
    if (!isDay(from) || !isDay(to) || from > to) throw new MacroError(400, "Which days?");
    if ((Date.parse(to) - Date.parse(from)) / 86400000 > MAX_DAYS_ASKED) throw new MacroError(400, "That's too many days at once.");
    const days = await MacroDay.find({ user: userId, date: { $gte: from, $lte: to } }).select("date rev entries").lean();
    return { days: dayList(days) };
}

// ---------- Saving ----------

function checkLog(data) {
    if (!data || typeof data !== "object" || Array.isArray(data)) throw new MacroError(400, "That isn't a Macro Log Kaverit log.");
    for (const [key, most] of Object.entries(LOG_LISTS)) {
        if (!Array.isArray(data[key])) throw new MacroError(400, `The log's ${key} must be a list.`);
        if (data[key].length > most) throw new MacroError(413, `That's more ${key} than Macro Log Kaverit keeps (${most}).`);
    }
    if (Buffer.byteLength(JSON.stringify(data)) > MAX_LOG_BYTES) throw new MacroError(413, "Your Macro Log Kaverit log is full. Delete some foods, meals or recipes.");
}

// Saves `data` over the log at `rev`: { rev }, the new one. One saved since
// (another tab or phone) is a 409 STALE with the newer { rev, data }.
async function saveLog(userId, { rev, data } = {}) {
    checkLog(data);
    if (!Number.isInteger(rev) || rev < 0) throw new MacroError(400, "Which version of the log is this?");
    try {
        const saved = await MacroLog.updateOne({ user: userId, rev }, { $set: { data, rev: rev + 1 } }, { upsert: rev === 0 });
        if (saved.matchedCount || saved.upsertedCount) return { rev: rev + 1 };
    } catch (error) {
        if (error.code !== 11000) throw error;
    }
    throw new MacroError(409, "Macro Log Kaverit was changed somewhere else, so this shows the newest.", "STALE", await logOf(userId));
}

// Saves day `date`'s `entries` over its version `rev`: { rev }. A day saved
// since somewhere else is a 409 STALE with the newer { rev, entries }.
async function saveDay(userId, date, { rev, entries } = {}) {
    if (!isDay(date)) throw new MacroError(400, "Which day is that?");
    if (!Array.isArray(entries) || !entries.every((entry) => entry && typeof entry === "object" && !Array.isArray(entry))) throw new MacroError(400, "A day is a list of what you ate.");
    if (entries.length > MAX_ENTRIES) throw new MacroError(413, `That's more than ${MAX_ENTRIES} things in one day.`);
    if (Buffer.byteLength(JSON.stringify(entries)) > MAX_DAY_BYTES) throw new MacroError(413, "That day is too big to save.");
    if (!Number.isInteger(rev) || rev < 0) throw new MacroError(400, "Which version of the day is this?");
    try {
        const saved = await MacroDay.updateOne({ user: userId, date, rev }, { $set: { entries, rev: rev + 1 } }, { upsert: rev === 0 });
        if (saved.matchedCount || saved.upsertedCount) return { rev: rev + 1 };
    } catch (error) {
        if (error.code !== 11000) throw error;
    }
    const day = await MacroDay.findOne({ user: userId, date }).select("rev entries").lean();
    throw new MacroError(409, "This day was changed somewhere else, so this shows the newest.", "STALE", { rev: day?.rev ?? 0, entries: day?.entries ?? [] });
}

// ---------- Shared foods, meals and recipes ----------

// What everyone else who can use it shared (ticked Share publicly on):
// { items: [{ owner: member, kind (food, meal or recipe), item }] }. Only
// from members who still can, and who've started.
async function sharedFor(userId) {
    const people = await User.find({ ...CAN_USE, _id: { $ne: userId } }).select(MEMBER_FIELDS).lean();
    const byId = new Map(people.map((person) => [String(person._id), person]));
    const logs = await MacroLog.find({ user: { $in: [...byId.keys()] }, "data.agreed": { $ne: null } }).select("user data.foods data.meals data.recipes").lean();
    const items = [];
    for (const log of logs) {
        const owner = userSummary(byId.get(String(log.user)));
        for (const [list, kind] of [["foods", "food"], ["meals", "meal"], ["recipes", "recipe"]]) {
            for (const item of log.data?.[list] ?? []) if (item?.pub === true && typeof item.id === "string") items.push({ owner, kind, item });
        }
    }
    return { items };
}

// ---------- Their data ----------

// Everything they've saved: for Download my data in the app, and the
// account's data export.
async function exportMacro(userId) {
    const [log, days] = await Promise.all([MacroLog.findOne({ user: userId }).select("data createdAt updatedAt").lean(), MacroDay.find({ user: userId }).sort({ date: 1 }).select("date entries -_id").lean()]);
    return { log: log?.data ?? null, diary: Object.fromEntries(days.map((day) => [day.date, day.entries])) };
}

// Delete my data in the app: their log and diary go. Whether they can use it
// stays as it is.
async function deleteData(userId) {
    await Promise.all([MacroLog.deleteOne({ user: userId }), MacroDay.deleteMany({ user: userId })]);
    return { deleted: true };
}

// Account deletion: their data, and the invitations to them or by them.
async function forgetMacro(userId) {
    await deleteData(userId);
    await Notification.deleteMany({ $or: [{ recipient: userId, type: { $in: Notification.MACRO_TYPES } }, { actors: userId, type: { $in: Notification.MACRO_TYPES } }] });
}

// ---------- Admins: who can use it ----------

const personView = (user, started) => ({
    ...userSummary(user),
    status: user.role === "admin" ? "admin" : user.macro.status,
    at: user.role === "admin" ? null : user.macro.at,
    joinedAt: user.macro?.joinedAt ?? null,
    started,
});

// Everyone who can use it, and everyone invited: { people }, admins first,
// then members, then invitations. `started`: they've agreed and begun.
async function people() {
    const users = await User.find({ $or: [{ role: "admin" }, { "macro.status": { $in: ["invited", "declined", "member"] } }] })
        .select(`${MEMBER_FIELDS} macro`)
        .collation({ locale: "en" })
        .sort({ username: 1 })
        .lean();
    const started = new Set((await MacroLog.find({ user: { $in: users.map((user) => user._id) }, "data.agreed": { $ne: null } }).distinct("user")).map(String));
    const order = { admin: 0, member: 1, invited: 2, declined: 3 };
    const list = users.map((user) => personView(user, started.has(String(user._id))));
    return { people: list.sort((a, b) => order[a.status] - order[b.status]) };
}

const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Members an admin could invite, by name: { users }. Not admins, and not
// anyone who already can or is invited.
async function searchMembers(query) {
    const q = String(query ?? "").trim().slice(0, 40);
    if (!q) return { users: [] };
    const users = await User.find({ username: new RegExp(escapeRegex(q), "i"), role: { $ne: "admin" }, "macro.status": { $nin: ["member", "invited"] } })
        .select(`${MEMBER_FIELDS} macro`)
        .collation({ locale: "en" })
        .sort({ username: 1 })
        .limit(SEARCH_LIMIT)
        .lean();
    return { users: users.map((user) => ({ ...userSummary(user), declined: user.macro?.status === "declined" })) };
}

async function memberFor(id) {
    const user = mongoose.isValidObjectId(id) ? await User.findById(id).select(`${MEMBER_FIELDS} macro`).lean() : null;
    if (!user) throw new MacroError(404, "That member isn't here any more.");
    return user;
}

// Admin `adminId` invites member `userId`: they get a notification to
// accept or decline. Asking someone who declined again is fine. Resolves to
// { person }.
async function invite(adminId, userId) {
    const user = await memberFor(userId);
    if (user.role === "admin") throw new MacroError(400, "Admins can always use Macro Log Kaverit.");
    if (user.macro?.status === "member") throw new MacroError(409, `${user.username} can use it already.`);
    if (user.macro?.status === "invited") throw new MacroError(409, `${user.username} is invited already.`);
    const macro = { status: "invited", by: adminId, at: new Date(), joinedAt: null };
    await User.updateOne({ _id: user._id }, { $set: { macro } });
    await Notification.deleteMany({ recipient: user._id, type: "macroInvite" });
    await Notification.create({ type: "macroInvite", recipient: user._id, actors: [adminId] });
    return { person: personView({ ...user, macro }, false) };
}

// Admin takes `userId`'s access away, or calls their invitation off. Their
// log stays theirs, to take or delete. Resolves to { removed }.
async function removeAccess(userId) {
    const user = await memberFor(userId);
    if (user.role === "admin") throw new MacroError(400, "Admins can always use Macro Log Kaverit.");
    if (!user.macro) throw new MacroError(404, `${user.username} can't use it anyway.`);
    await User.updateOne({ _id: user._id }, { $unset: { macro: 1 } });
    await Notification.deleteMany({ recipient: user._id, type: "macroInvite" });
    return { removed: true };
}

// ---------- Their invitation ----------

// `user` accepting their invitation (or accepting after all, having
// declined): they can use it, Kino Kaverit Extra goes on for them, and the
// admin who asked hears. Declining keeps the invitation, to accept later.
// Resolves to { extra, macro }, their settings now.
async function answerInvite(user, accept) {
    const status = user.macro?.status;
    if (accessOf(user)) throw new MacroError(409, "You can use Macro Log Kaverit already.", "ANSWERED");
    if (status !== "invited" && status !== "declined") throw new MacroError(404, "That invitation isn't there any more.");
    if (!accept) {
        await User.updateOne({ _id: user._id, "macro.status": status }, { $set: { "macro.status": "declined" } });
        return { extra: Boolean(user.extra), macro: "invited" };
    }
    const done = await User.updateOne({ _id: user._id, "macro.status": status }, { $set: { "macro.status": "member", "macro.joinedAt": new Date(), extra: true } });
    if (!done.modifiedCount) throw new MacroError(409, "That invitation was just answered or called off.", "ANSWERED");
    const by = user.macro.by;
    if (by && (await User.exists({ _id: by }))) await Notification.create({ type: "macroJoined", recipient: by, actors: [user._id] });
    return { extra: true, macro: "member" };
}

// How each "macroInvite" notification shows to `viewer`: their invitation
// as it is now, { status: invited, declined or member }, or nothing once
// it's been called off.
function inviteView(viewer) {
    const status = viewer?.macro?.status;
    return ["invited", "declined", "member"].includes(status) ? { status } : null;
}

module.exports = {
    MacroError,
    accessOf,
    macroSettingOf,
    checkOpen,
    open,
    daysOf,
    saveLog,
    saveDay,
    sharedFor,
    exportMacro,
    deleteData,
    forgetMacro,
    people,
    searchMembers,
    invite,
    removeAccess,
    answerInvite,
    inviteView,
};
