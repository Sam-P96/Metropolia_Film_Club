const mongoose = require("mongoose");
const GymLog = require("../models/gymLogModel");
const GymShare = require("../models/gymShareModel");
const Follow = require("../models/followModel");
const User = require("../models/userModel");
const Notification = require("../models/notificationModel");
const { MEMBER_FIELDS, userSummary } = require("./serialize");
const { emptyLog, planOf, addPlan } = require("../../shared/gym/plans.js");

// Gym Kaverit, the first Kino Kaverit Extra app (routes/gymRouter.js,
// frontend/src/pages/GymKaverit.jsx). The page does the lifting: it keeps
// each member's log (shared/gym/plans.js emptyLog) and saves it whole. The
// server keeps it, shares workout plans between friends, and adds a plan
// someone accepts to their log.

// How big a log can get: years of workouts are well under this.
const MAX_LOG_BYTES = 3 * 1024 * 1024;
const MAX = { exercises: 1000, workouts: 200, history: 10000 };
// How many friends one share can go to, and how many workouts it can have.
const MAX_SHARE_TO = 50;
const MAX_SHARE_WORKOUTS = 50;
// How long the rest timer's push notification can be put off for.
const MAX_REST_MS = 60 * 60 * 1000;

class GymError extends Error {
    constructor(status, message, code, extra) {
        super(message);
        this.status = status;
        this.code = code;
        this.extra = extra;
    }
}

// ---------- The log ----------

// { rev, data }: rev 0 and an empty log before they've saved anything.
async function logOf(userId) {
    const log = await GymLog.findOne({ user: userId }).select("rev data").lean();
    return { rev: log?.rev ?? 0, data: log?.data ? { ...emptyLog(), ...log.data } : emptyLog() };
}

function checkLog(data) {
    if (!data || typeof data !== "object" || Array.isArray(data)) throw new GymError(400, "That isn't a Gym Kaverit log.");
    for (const key of Object.keys(MAX)) {
        if (!Array.isArray(data[key])) throw new GymError(400, `The log's ${key} must be a list.`);
        if (data[key].length > MAX[key]) throw new GymError(413, `That's more ${key} than Gym Kaverit keeps (${MAX[key]}).`);
    }
    if (Buffer.byteLength(JSON.stringify(data)) > MAX_LOG_BYTES) throw new GymError(413, "Your Gym Kaverit log is full. Delete some old workouts from History.");
}

// Saves `data` over the log at `rev`. Resolves to { rev }, the new one. A
// log saved since (another tab or phone) is a 409 with code STALE and the
// newer log ({ rev, data }), which the page shows instead.
async function saveLog(userId, { rev, data } = {}) {
    checkLog(data);
    if (!Number.isInteger(rev) || rev < 0) throw new GymError(400, "Which version of the log is this?");

    // Their first save makes the log (a log already saved past rev 0 makes
    // that a duplicate, which is out of step too).
    try {
        const saved = await GymLog.updateOne({ user: userId, rev }, { $set: { data, rev: rev + 1 } }, { upsert: rev === 0 });
        if (saved.matchedCount || saved.upsertedCount) return { rev: rev + 1 };
    } catch (error) {
        if (error.code !== 11000) throw error;
    }
    throw new GymError(409, "Gym Kaverit was changed somewhere else, so this shows the newest.", "STALE", await logOf(userId));
}

// ---------- Friends ----------

// The members they follow who follow them back.
async function friendIdsOf(userId) {
    const [following, followers] = await Promise.all([Follow.find({ follower: userId }).distinct("following"), Follow.find({ following: userId }).distinct("follower")]);
    const back = new Set(followers.map(String));
    return following.filter((id) => back.has(String(id)));
}

const workoutNames = (share) => (Array.isArray(share.workouts) ? share.workouts.map((workout) => workout.name) : []);

// Who they can share with: { users: [member, with `last`, the latest plan
// they shared with them: { status, workouts (names), at } or null] }.
async function friendsOf(userId) {
    const ids = await friendIdsOf(userId);
    const [users, sent] = await Promise.all([
        User.find({ _id: { $in: ids } }).select(MEMBER_FIELDS).collation({ locale: "en" }).sort({ username: 1 }).lean(),
        GymShare.find({ from: userId, to: { $in: ids } }).sort({ createdAt: -1 }).select("to status workouts createdAt").lean(),
    ]);
    const last = new Map();
    for (const share of sent) {
        if (!last.has(String(share.to))) last.set(String(share.to), { status: share.status, workouts: workoutNames(share), at: share.createdAt });
    }
    return { users: users.map((user) => ({ ...userSummary(user), last: last.get(String(user._id)) ?? null })) };
}

// ---------- Sharing ----------

function shareView(share) {
    return {
        _id: share._id,
        from: share.from?._id ? userSummary(share.from) : null,
        status: share.status,
        at: share.createdAt,
        answeredAt: share.answeredAt,
        workouts: share.workouts,
    };
}

// Shares the workouts `workouts` (ids in their log) with the friends `to`
// (member ids), as their log has them saved now. Resolves to { sent }.
async function sharePlan(userId, { workouts, to } = {}) {
    const isIdList = (list, most) => Array.isArray(list) && list.length > 0 && list.length <= most && list.every((id) => typeof id === "string");
    if (!isIdList(workouts, MAX_SHARE_WORKOUTS)) throw new GymError(400, "Pick a workout to share.");
    if (!isIdList(to, MAX_SHARE_TO)) throw new GymError(400, "Pick a friend to share with.");

    const { data } = await logOf(userId);
    const plan = planOf(data, workouts);
    if (!plan.length) throw new GymError(400, "Those workouts aren't in your log any more.");

    const friends = new Set((await friendIdsOf(userId)).map(String));
    const recipients = [...new Set(to)];
    if (!recipients.every((id) => friends.has(id))) throw new GymError(403, "You can share with friends: members you follow who follow you back.");

    // A plan they haven't answered yet makes way for this one.
    const waiting = await GymShare.find({ from: userId, to: { $in: recipients }, status: "new" }).distinct("_id");
    if (waiting.length) {
        await GymShare.deleteMany({ _id: { $in: waiting } });
        await Notification.deleteMany({ gymShare: { $in: waiting } });
    }

    const shares = await GymShare.insertMany(recipients.map((recipient) => ({ from: userId, to: recipient, workouts: plan })));
    await Notification.insertMany(shares.map((share) => ({ type: "gymShare", recipient: share.to, actors: [userId], gymShare: share._id })));
    return { sent: shares.length };
}

// The plans waiting for their answer, newest first: { shares }.
async function waitingFor(userId) {
    const shares = await GymShare.find({ to: userId, status: "new" }).sort({ createdAt: -1 }).populate("from", MEMBER_FIELDS).lean();
    return { shares: shares.filter((share) => share.from).map(shareView) };
}

async function shareFor(id, userId) {
    const share = mongoose.isValidObjectId(id) ? await GymShare.findOne({ _id: id, to: userId }).populate("from", MEMBER_FIELDS).lean() : null;
    if (!share || !share.from) throw new GymError(404, "That workout plan isn't there any more.");
    return share;
}

async function viewShare(id, userId) {
    return { share: shareView(await shareFor(id, userId)) };
}

async function claim(share, status) {
    const answered = await GymShare.findOneAndUpdate({ _id: share._id, status: "new" }, { $set: { status, answeredAt: new Date() } }, { returnDocument: "after" }).lean();
    if (!answered) throw new GymError(409, "You've already answered this plan.", "ANSWERED");
    return answered;
}

// Accepting plan `id`, { rev, weights }: its workouts go into their log at
// `rev` (shared/gym/plans.js addPlan), with `weights` for the exercises
// they didn't have. The sharer hears. Resolves to { rev, data }, the log as
// it is now; a log out of step is a 409 STALE with the newest, like saveLog.
async function acceptShare(id, userId, { rev, weights } = {}) {
    const share = await shareFor(id, userId);
    if (share.status !== "new") throw new GymError(409, "You've already answered this plan.", "ANSWERED");
    const log = await logOf(userId);
    if (rev !== log.rev) throw new GymError(409, "Gym Kaverit was changed somewhere else, so this shows the newest.", "STALE", log);

    const data = addPlan(log.data, Array.isArray(share.workouts) ? share.workouts : [], share.from.username, weights && typeof weights === "object" ? weights : {});
    await claim(share, "accepted");
    let saved;
    try {
        saved = await saveLog(userId, { rev: log.rev, data });
    } catch (error) {
        await GymShare.updateOne({ _id: share._id }, { $set: { status: "new", answeredAt: null } });
        throw error;
    }
    await Notification.create({ type: "gymAccepted", recipient: share.from._id, actors: [userId], gymShare: share._id });
    return { rev: saved.rev, data, added: share.workouts.length };
}

async function declineShare(id, userId) {
    const share = await shareFor(id, userId);
    const answered = await claim(share, "declined");
    return { share: shareView({ ...answered, from: share.from }) };
}

// How each "gymShare" and "gymAccepted" notification (`rows`) shows: a Map
// of the row's id to { _id, status, workouts (names) }, leaving out plans
// that are gone.
async function noticeViews(rows) {
    const ids = [...new Set(rows.map((row) => String(row.gymShare)).filter((id) => mongoose.isValidObjectId(id)))];
    const shares = await GymShare.find({ _id: { $in: ids } }).select("status workouts").lean();
    const byId = new Map(shares.map((share) => [String(share._id), share]));
    const views = new Map();
    for (const row of rows) {
        const share = byId.get(String(row.gymShare));
        if (share) views.set(String(row._id), { _id: share._id, status: share.status, workouts: workoutNames(share) });
    }
    return views;
}

// ---------- The rest timer's push notification ----------

// The rest timer started, changed or stopped: { at } (ms) when it runs out
// and `body`, what the notification says (the next set), or { at: null }
// for none. Sent by utils/push.js, to a phone whose page isn't open.
async function setRestAlert(userId, { at, body } = {}) {
    if (at === null || at === undefined) {
        await GymLog.updateOne({ user: userId }, { $set: { restAlert: null } });
        return { restAlert: null };
    }
    const when = Number(at);
    if (!Number.isFinite(when) || when < Date.now() - 5000 || when > Date.now() + MAX_REST_MS) throw new GymError(400, "That rest timer doesn't end at a time that makes sense.");
    const restAlert = { at: new Date(when), body: String(body ?? "").slice(0, 160) };
    await GymLog.updateOne({ user: userId }, { $set: { restAlert }, $setOnInsert: { rev: 0, data: null } }, { upsert: true });
    require("./push").scheduleRestAlert(restAlert.at);
    return { restAlert };
}

// ---------- Their data ----------

// For the GDPR export.
async function exportGym(userId) {
    const [log, sent, received] = await Promise.all([
        GymLog.findOne({ user: userId }).select("data createdAt updatedAt").lean(),
        GymShare.find({ from: userId }).select("to status workouts createdAt answeredAt").lean(),
        GymShare.find({ to: userId }).select("from status workouts createdAt answeredAt").lean(),
    ]);
    return { log: log?.data ?? null, plansShared: sent, plansReceived: received };
}

// Account deletion: their log, and every plan shared by them or with them.
// Plans someone accepted stay in that member's own log.
async function forgetGym(userId) {
    const shares = await GymShare.find({ $or: [{ from: userId }, { to: userId }] }).distinct("_id");
    await Notification.deleteMany({ gymShare: { $in: shares } });
    await GymShare.deleteMany({ _id: { $in: shares } });
    await GymLog.deleteOne({ user: userId });
}

module.exports = {
    GymError,
    logOf,
    saveLog,
    friendsOf,
    sharePlan,
    waitingFor,
    viewShare,
    acceptShare,
    declineShare,
    noticeViews,
    setRestAlert,
    exportGym,
    forgetGym,
};
