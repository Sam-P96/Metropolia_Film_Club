const crypto = require("crypto");
const webpush = require("web-push");
const PushSubscription = require("../models/pushSubscriptionModel");
const PushConfig = require("../models/pushConfigModel");
const User = require("../models/userModel");
const Notification = require("../models/notificationModel");
const GymLog = require("../models/gymLogModel");
const { pushKindOf, pushSettings } = require("../../shared/push/kinds.js");
const { pushMessage } = require("./pushMessages");

// Push notifications to members' phones and computers, while the site isn't
// open (routes/pushRouter.js, frontend/public/sw.js). Off until a member
// turns them on in Edit profile, then only the kinds they leave on
// (shared/push/kinds.js).
//
// Nothing that makes a notification needs to know about this: the sender
// (startPushDispatch) looks every few seconds for notifications newer than
// the last ones it sent, to members with push on, and sends those. A
// notification that comes back to the top (a new like on the same review)
// goes again. Gym Kaverit's rest timer has its own (sendDueRestAlerts).

const TICK_MS = 4000;
// A notification this new waits for the next look, so one still being
// written isn't missed.
const SETTLE_MS = 1500;
// The most sent in one look; the rest go in the next.
const BATCH = 500;
// How long one server keeps the job of sending before another may take it.
const LEASE_MS = 30 * 1000;
// A rest alert this late isn't worth sending.
const REST_TOO_LATE_MS = 60 * 1000;

const SERVER = crypto.randomUUID();

class PushError extends Error {
    constructor(status, message) {
        super(message);
        this.status = status;
    }
}

// ---------- Keys ----------

// The site's VAPID keys: VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY, or a pair
// made the first time and kept in the database.
let keys = null;
function vapidKeys() {
    if (process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY) {
        return Promise.resolve({ publicKey: process.env.VAPID_PUBLIC_KEY, privateKey: process.env.VAPID_PRIVATE_KEY });
    }
    keys ??= (async () => {
        const made = webpush.generateVAPIDKeys();
        await PushConfig.updateOne({ _id: "keys" }, { $setOnInsert: made }, { upsert: true }).catch((error) => {
            if (error.code !== 11000) throw error;
        });
        const saved = await PushConfig.findById("keys").lean();
        return { publicKey: saved.publicKey, privateKey: saved.privateKey };
    })().catch((error) => {
        keys = null;
        throw error;
    });
    return keys;
}

// Who's sending, as the push services ask: VAPID_SUBJECT, the site's own
// https address, or a placeholder for development.
function subject() {
    if (process.env.VAPID_SUBJECT) return process.env.VAPID_SUBJECT;
    if (/^https:\/\//.test(process.env.APP_URL ?? "")) return process.env.APP_URL;
    return "mailto:push@example.com";
}

async function publicKey() {
    return { publicKey: (await vapidKeys()).publicKey };
}

// ---------- Devices ----------

const isText = (value, most) => typeof value === "string" && value.length > 0 && value.length <= most;

// `subscription` is what the browser's PushManager.subscribe gave the page.
async function subscribe(userId, { subscription, device } = {}) {
    const endpoint = subscription?.endpoint;
    const { p256dh, auth } = subscription?.keys ?? {};
    if (!isText(endpoint, 2000) || !/^https:\/\//.test(endpoint) || !isText(p256dh, 300) || !isText(auth, 100)) {
        throw new PushError(400, "That isn't a push subscription this site can send to.");
    }
    await PushSubscription.updateOne({ endpoint }, { $set: { user: userId, keys: { p256dh, auth }, device: String(device ?? "").slice(0, 120) } }, { upsert: true });
    return { subscribed: true };
}

async function unsubscribe(userId, { endpoint } = {}) {
    if (!isText(endpoint, 2000)) throw new PushError(400, "Which device?");
    await PushSubscription.deleteOne({ user: userId, endpoint });
    return { subscribed: false };
}

// ---------- Sending ----------

// How a push is sent: web-push, unless a test swaps it (setTransport).
let transport = (subscription, payload, options) => webpush.sendNotification(subscription, payload, options);
function setTransport(send) {
    transport = send ?? ((subscription, payload, options) => webpush.sendNotification(subscription, payload, options));
}

// Sends `message` ({ title, body, url, tag }) to every device of `userId`'s,
// or just `endpoint`. Devices the push service has forgotten are deleted.
// Resolves to how many it reached.
async function deliver(userId, message, { endpoint, ttl = 24 * 60 * 60, urgency = "normal" } = {}) {
    const devices = await PushSubscription.find({ user: userId, ...(endpoint && { endpoint }) }).lean();
    if (!devices.length) return 0;
    const vapid = await vapidKeys();
    const payload = JSON.stringify(message);
    const options = { TTL: ttl, urgency, vapidDetails: { subject: subject(), publicKey: vapid.publicKey, privateKey: vapid.privateKey } };

    const reached = await Promise.all(
        devices.map(async (device) => {
            try {
                await transport({ endpoint: device.endpoint, keys: device.keys }, payload, options);
                return 1;
            } catch (error) {
                if (error.statusCode === 404 || error.statusCode === 410) await PushSubscription.deleteOne({ _id: device._id });
                else console.error(`Push to ${new URL(device.endpoint).host} failed:`, error.statusCode ?? error.message);
                return 0;
            }
        })
    );
    return reached.reduce((sum, one) => sum + one, 0);
}

// Sends `message` if `userId` has push on and `kind` (a key of
// shared/push/kinds.js) left on.
async function sendKind(userId, kind, message, options) {
    const user = await User.findById(userId).select("push").lean();
    const settings = pushSettings(user?.push);
    if (!settings.enabled || !settings.kinds[kind]) return 0;
    return deliver(userId, { ...message, kind }, options);
}

// "Send a test": straight to the device asking.
async function sendTest(userId, { endpoint } = {}) {
    const reached = await deliver(userId, { title: "Kino Kaverit", body: "Push notifications are working on this device.", url: "/account", tag: "test", kind: "test" }, { endpoint, ttl: 60 });
    if (!reached) throw new PushError(404, "This device isn't set up for push notifications. Turn them off and on again.");
    return { reached };
}

// ---------- The sender ----------

// One look: sends what's new since the last one. Only the server holding
// the lease sends, so each notification goes once. Resolves to how many
// pushes went.
async function dispatchOnce(now = new Date()) {
    let lease;
    try {
        lease = await PushConfig.findOneAndUpdate(
            { _id: "dispatch", $or: [{ owner: SERVER }, { until: { $lt: now } }, { until: null }] },
            { $set: { owner: SERVER, until: new Date(+now + LEASE_MS) } },
            { upsert: true, returnDocument: "after" }
        ).lean();
    } catch (error) {
        if (error.code === 11000) return 0; // another server has it
        throw error;
    }

    const upTo = new Date(+now - SETTLE_MS);
    // The very first look only notes where to start.
    if (!lease.since) {
        await PushConfig.updateOne({ _id: "dispatch" }, { $set: { since: upTo } });
        return 0;
    }
    if (upTo <= lease.since) return 0;

    const members = await User.find({ "push.enabled": true }).select("push").lean();
    const withDevices = new Set((await PushSubscription.distinct("user", { user: { $in: members.map((member) => member._id) } })).map(String));
    const wanted = new Map(members.filter((member) => withDevices.has(String(member._id))).map((member) => [String(member._id), pushSettings(member.push)]));

    let rows = [];
    let reached = upTo;
    if (wanted.size) {
        rows = await Notification.find({ recipient: { $in: [...wanted.keys()] }, at: { $gt: lease.since, $lte: upTo } })
            .sort({ at: 1 })
            .limit(BATCH)
            .lean();
        if (rows.length === BATCH) reached = rows.at(-1).at;
    }

    const due = rows.filter((row) => {
        const kind = pushKindOf(row.type);
        // Their own win, sent to everyone: they know.
        const theirOwn = row.actors?.length === 1 && String(row.actors[0]) === String(row.recipient);
        return kind && wanted.get(String(row.recipient))?.kinds[kind] && !theirOwn;
    });

    let sent = 0;
    if (due.length) {
        const actorIds = [...new Set(due.flatMap((row) => (row.actors ?? []).map(String)))];
        const eventIds = [...new Set(due.map((row) => row.event).filter(Boolean).map(String))];
        const [actors, events] = await Promise.all([
            User.find({ _id: { $in: actorIds } }).select("username").lean(),
            eventIds.length ? require("../models/eventModel").find({ _id: { $in: eventIds } }).select("title").lean() : [],
        ]);
        const names = new Map(actors.map((user) => [String(user._id), user.username]));
        const titles = new Map(events.map((event) => [String(event._id), event.title]));
        for (const row of due) {
            const message = pushMessage(row, names, titles);
            if (message) sent += await deliver(row.recipient, { ...message, kind: pushKindOf(row.type) });
        }
    }

    await PushConfig.updateOne({ _id: "dispatch", owner: SERVER }, { $set: { since: reached } });
    return sent;
}

// ---------- Gym Kaverit's rest timer ----------

// Sends every rest alert that's due (utils/gym.js setRestAlert), each once
// whichever server gets to it first. `at`, when the rest ran out, tells the
// page in front whether it rang for that rest already (frontend/public/sw.js).
async function sendDueRestAlerts(now = new Date()) {
    const due = await GymLog.find({ "restAlert.at": { $lte: now } }).select("user restAlert").lean();
    let sent = 0;
    for (const log of due) {
        const taken = await GymLog.updateOne({ _id: log._id, "restAlert.at": log.restAlert.at }, { $set: { restAlert: null } });
        if (!taken.modifiedCount || now - log.restAlert.at > REST_TOO_LATE_MS) continue;
        sent += await sendKind(
            log.user,
            "gymRest",
            { title: "Rest is over", body: log.restAlert.body || "Time for your next set", url: "/extra/gym-kaverit", tag: "gym-rest", at: log.restAlert.at.getTime() },
            { ttl: 60, urgency: "high" }
        );
    }
    return sent;
}

// Rest timers need sending on the second, not at the next look: the
// soonest one gets its own timer.
let running = false;
let restTimer = null;
let restAt = Infinity;
function scheduleRestAlert(at) {
    if (!running) return;
    const when = +at;
    if (restTimer && when >= restAt) return;
    clearTimeout(restTimer);
    restAt = when;
    restTimer = setTimeout(() => {
        restTimer = null;
        restAt = Infinity;
        sendDueRestAlerts().catch((error) => console.error("Gym Kaverit rest alerts failed:", error.message));
    }, Math.max(0, when - Date.now()) + 50);
    restTimer.unref?.();
}

// Call once, after the database is connected.
let looking = false;
function startPushDispatch() {
    if (running) return;
    running = true;
    const look = async () => {
        if (looking) return;
        looking = true;
        try {
            await dispatchOnce();
            await sendDueRestAlerts();
        } catch (error) {
            console.error("Push notifications failed:", error.message);
        } finally {
            looking = false;
        }
    };
    setInterval(look, TICK_MS).unref?.();
    look();
}

// Account deletion: their devices.
async function forgetPush(userId) {
    await PushSubscription.deleteMany({ user: userId });
}

module.exports = {
    PushError,
    publicKey,
    subscribe,
    unsubscribe,
    deliver,
    sendKind,
    sendTest,
    dispatchOnce,
    sendDueRestAlerts,
    scheduleRestAlert,
    startPushDispatch,
    setTransport,
    forgetPush,
};
