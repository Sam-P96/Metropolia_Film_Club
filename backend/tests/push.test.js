// Push notifications (utils/push.js, utils/pushMessages.js,
// shared/push/kinds.js), against a real database. Nothing is really sent:
// the transport is swapped for one that writes down what would have been.
//   MONGO_TEST_URI="mongodb://127.0.0.1:27017/kino_test" MONGO_URI= node --test tests/push.test.js
const { test, describe, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");

const uri = process.env.MONGO_TEST_URI;
const dbName = uri ? new URL(uri).pathname.slice(1) : "";

describe("Push notifications", { skip: !uri ? "set MONGO_TEST_URI to run these" : !dbName.endsWith("_test") ? "MONGO_TEST_URI's database must end in _test" : false }, () => {
    const mongoose = require("mongoose");
    const { PUSH_KINDS, pushKindOf, pushSettings } = require("../../shared/push/kinds.js");
    const { pushMessage } = require("../utils/pushMessages");
    let User;
    let Notification;
    let PushSubscription;
    let PushConfig;
    let GymLog;
    let push;
    let sent = [];
    let refuse = new Map();

    before(async () => {
        await mongoose.connect(uri);
        await mongoose.connection.dropDatabase();
        User = require("../models/userModel");
        Notification = require("../models/notificationModel");
        PushSubscription = require("../models/pushSubscriptionModel");
        PushConfig = require("../models/pushConfigModel");
        GymLog = require("../models/gymLogModel");
        push = require("../utils/push");
        await Promise.all([User, Notification, PushSubscription, GymLog].map((model) => model.syncIndexes()));
        push.setTransport(async (subscription, payload, options) => {
            const code = refuse.get(subscription.endpoint);
            if (code) throw Object.assign(new Error("refused"), { statusCode: code });
            sent.push({ endpoint: subscription.endpoint, message: JSON.parse(payload), options });
        });
    });
    after(async () => {
        push.setTransport(null);
        await mongoose.disconnect();
    });
    beforeEach(() => {
        sent = [];
        refuse = new Map();
    });

    let count = 0;
    const member = async (more = {}) => {
        count += 1;
        return User.create({ username: `pusher${count}`, email: `pusher${count}@test.invalid`, password: "x", wallet: { pp: 0, ppp: 0 }, ...more });
    };
    const device = (user, name = "phone") => push.subscribe(user._id, { subscription: { endpoint: `https://push.test.invalid/${user._id}/${name}`, keys: { p256dh: "key", auth: "auth" } }, device: name });
    // A look from a few seconds ahead, so the newest notifications count
    // without waiting for them to settle. Then the sender is put back to the
    // newest one it's seen (not to now: one made in that same millisecond
    // wouldn't count), so the next ones made count too.
    const look = async () => {
        const sentNow = await push.dispatchOnce(new Date(Date.now() + 5000));
        const newest = await Notification.findOne().sort({ at: -1 }).select("at").lean();
        await PushConfig.updateOne({ _id: "dispatch" }, { $set: { since: newest?.at ?? new Date() } });
        return sentNow;
    };

    test("Every kind of notification on the site is one of the kinds, and has something to say", () => {
        const types = Notification.schema.path("type").enumValues;
        const covered = PUSH_KINDS.flatMap((kind) => kind.types);
        for (const type of covered) assert.ok(types.includes(type), `${type} is a real notification type`);
        assert.equal(new Set(covered).size, covered.length, "each type in one kind");
        for (const type of types) {
            if (type === "farkleTurn") continue;
            assert.ok(pushKindOf(type), `${type} has a kind`);
            const message = pushMessage({ _id: "n1", type, actors: ["a", "b"], amount: 1500 }, new Map([["a", "Sam"], ["b", "Mary"]]));
            assert.ok(message?.title && message.body && message.url.startsWith("/"), `${type} has a message`);
        }
        assert.equal(pushKindOf("farkleTurn"), "farkle");
    });

    test("Messages say who, how much and where to go", () => {
        const names = new Map([["a", "Sam"], ["b", "Mary"], ["c", "Leo"]]);
        assert.deepEqual(pushMessage({ _id: "n1", type: "like", actors: ["a", "b", "c"], review: "r1" }, names), { title: "Kino Kaverit", body: "Sam and 2 others liked your review", url: "/reviews/r1", tag: "n-n1" });
        assert.equal(pushMessage({ _id: "n2", type: "gift", actors: ["a"], amount: 12000 }, names).body, "Sam gifted you 12,000 P-PP");
        assert.deepEqual(pushMessage({ _id: "n3", type: "farkleChallenge", actors: ["b"], match: "m1" }, names), { title: "Kino Farkle", body: "Mary challenged you", url: "/games/farkle/m1", tag: "n-n3" });
        assert.equal(pushMessage({ _id: "n4", type: "event", actors: [], event: "e1" }, names, new Map([["e1", "Dune night"]])).body, "New event: Dune night");
        assert.equal(pushMessage({ _id: "n5", type: "gymShare", actors: ["a"], gymShare: "g1" }, names).url, "/extra/gym-kaverit?plan=g1");
        assert.equal(pushMessage({ _id: "n6", type: "follow", actors: ["gone"] }, names).body, "A member started following you");
    });

    test("Settings start off, with the kinds about them on", () => {
        const start = pushSettings(undefined);
        assert.equal(start.enabled, false);
        assert.equal(start.kinds.likes, true);
        assert.equal(start.kinds.bigWins, false);
        assert.equal(pushSettings({ enabled: true, kinds: { likes: false, bigWins: true, nonsense: true } }).kinds.likes, false);
        assert.equal(pushSettings({ enabled: true, kinds: { bigWins: true } }).kinds.nonsense, undefined);
    });

    test("A device is kept once, whoever turned it on last", async () => {
        const [sam, mary] = [await member(), await member()];
        await assert.rejects(push.subscribe(sam._id, { subscription: { endpoint: "http://insecure.invalid/x", keys: { p256dh: "k", auth: "a" } } }), /isn't a push subscription/);
        await assert.rejects(push.subscribe(sam._id, { subscription: { endpoint: "https://push.test.invalid/x" } }), /isn't a push subscription/);
        const shared = { subscription: { endpoint: "https://push.test.invalid/shared", keys: { p256dh: "k", auth: "a" } } };
        await push.subscribe(sam._id, shared);
        await push.subscribe(mary._id, shared);
        const devices = await PushSubscription.find({ endpoint: "https://push.test.invalid/shared" }).lean();
        assert.equal(devices.length, 1);
        assert.equal(String(devices[0].user), String(mary._id), "the phone changed hands");
        await push.unsubscribe(sam._id, { endpoint: "https://push.test.invalid/shared" });
        assert.equal(await PushSubscription.countDocuments({ endpoint: "https://push.test.invalid/shared" }), 1, "only its own member can forget it");
        await push.unsubscribe(mary._id, { endpoint: "https://push.test.invalid/shared" });
        assert.equal(await PushSubscription.countDocuments({ endpoint: "https://push.test.invalid/shared" }), 0);
    });

    test("New notifications go to members with push on, in the kinds they left on, once", async () => {
        await PushConfig.deleteOne({ _id: "dispatch" });
        assert.equal(await push.dispatchOnce(new Date(Date.now() - 10_000)), 0, "the first look only notes where to start");

        const actor = await member();
        const on = await member({ push: { enabled: true, kinds: { follows: false } } });
        const off = await member();
        const noDevice = await member({ push: { enabled: true } });
        await device(on, "phone");
        await device(on, "laptop");
        await device(off);

        await Notification.insertMany([
            { type: "gift", recipient: on._id, actors: [actor._id], amount: 500 },
            { type: "follow", recipient: on._id, actors: [actor._id] },
            { type: "gift", recipient: off._id, actors: [actor._id], amount: 500 },
            { type: "gift", recipient: noDevice._id, actors: [actor._id], amount: 500 },
            { type: "doubleWin", recipient: on._id, actors: [on._id], amount: 800 },
            { type: "slotJackpot", recipient: on._id, actors: [actor._id], amount: 800 },
        ]);

        assert.equal(await look(), 2, "the gift, to both of their devices");
        assert.deepEqual(
            sent.map((push) => [push.endpoint.split("/").at(-1), push.message.body, push.message.url, push.message.kind]),
            [
                ["phone", `${actor.username} gifted you 500 P-PP`, "/wallet", "gifts"],
                ["laptop", `${actor.username} gifted you 500 P-PP`, "/wallet", "gifts"],
            ],
            "not the follow (switched off), their own win, or a big win (off to start with)"
        );

        sent = [];
        assert.equal(await look(), 0, "nothing twice");

        // A new like on the same review brings it back to the top: it goes again.
        const like = await Notification.create({ type: "like", recipient: on._id, actors: [actor._id], review: new mongoose.Types.ObjectId() });
        await look();
        assert.equal(sent.length, 2);
        sent = [];
        await Notification.updateOne({ _id: like._id }, { $set: { at: new Date() } });
        await look();
        assert.equal(sent.length, 2, "again");
    });

    test("Push turned off sends nothing; a device the push service has forgotten is deleted", async () => {
        const actor = await member();
        const lifter = await member({ push: { enabled: false } });
        await device(lifter);
        await look();
        await Notification.create({ type: "gift", recipient: lifter._id, actors: [actor._id], amount: 5 });
        await look();
        assert.equal(sent.length, 0);

        await User.updateOne({ _id: lifter._id }, { $set: { "push.enabled": true } });
        refuse.set(`https://push.test.invalid/${lifter._id}/phone`, 410);
        await Notification.create({ type: "gift", recipient: lifter._id, actors: [actor._id], amount: 5 });
        await look();
        assert.equal(await PushSubscription.countDocuments({ user: lifter._id }), 0);
    });

    test("Only one server sends at a time", async () => {
        await PushConfig.updateOne({ _id: "dispatch" }, { $set: { owner: "another server", until: new Date(Date.now() + 60_000) } });
        const actor = await member();
        const lifter = await member({ push: { enabled: true } });
        await device(lifter);
        await Notification.create({ type: "gift", recipient: lifter._id, actors: [actor._id], amount: 5 });
        assert.equal(await push.dispatchOnce(new Date(Date.now() + 5000)), 0);
        assert.equal(sent.length, 0);
        await PushConfig.updateOne({ _id: "dispatch" }, { $set: { until: new Date(Date.now() - 1000) } });
        assert.equal(await look(), 1, "once its lease runs out, this one takes over");
    });

    test("Gym Kaverit's rest timer: sent once when it's due, if they want it", async () => {
        const lifter = await member({ push: { enabled: true } });
        const quiet = await member({ push: { enabled: true, kinds: { gymRest: false } } });
        await device(lifter);
        await device(quiet);
        const gym = require("../utils/gym");
        const restEnds = Date.now() + 1000;
        await gym.setRestAlert(lifter._id, { at: restEnds, body: "Squat, set 2 of 5. 5 reps at 80kg" });
        await gym.setRestAlert(quiet._id, { at: Date.now() + 1000, body: "Plank" });

        assert.equal(await push.sendDueRestAlerts(), 0, "not yet");
        const later = new Date(Date.now() + 2000);
        assert.equal(await push.sendDueRestAlerts(later), 1);
        assert.deepEqual(sent.map((push) => [push.message.title, push.message.body, push.message.tag, push.options.urgency, push.options.TTL]), [["Rest is over", "Squat, set 2 of 5. 5 reps at 80kg", "gym-rest", "high", 60]]);
        assert.equal(sent[0].message.at, restEnds, "when that rest ran out, for the page to tell it's the one it rang for");
        assert.equal(sent[0].message.kind, "gymRest");
        assert.equal(await push.sendDueRestAlerts(later), 0, "once");
        assert.equal((await GymLog.findOne({ user: quiet._id }).lean()).restAlert, null, "the one switched off is cleared too");

        await gym.setRestAlert(lifter._id, { at: Date.now() + 1000, body: "Late" });
        assert.equal(await push.sendDueRestAlerts(new Date(Date.now() + 5 * 60 * 1000)), 1 - 1, "minutes late isn't worth sending");
    });

    test("Settings save with the profile: on or off, and only real kinds", async () => {
        const { updateMe } = require("../controllers/userControllers");
        const lifter = await member();
        const answer = async (body) => {
            let status = 200;
            let json;
            const res = { status: (code) => ((status = code), res), json: (data) => ((json = data), res) };
            await updateMe({ body, user: await User.findById(lifter._id).lean(), headers: {}, ip: "127.0.0.1" }, res);
            return { status, json };
        };
        assert.equal((await answer({ push: { enabled: "yes" } })).status, 400);
        assert.equal((await answer({ push: { enabled: true, kinds: { likes: "no" } } })).status, 400);
        const saved = await answer({ push: { enabled: true, kinds: { likes: false, bigWins: true, follows: true, made: true } } });
        assert.equal(saved.status, 200);
        assert.equal(saved.json.push.enabled, true);
        assert.equal(saved.json.push.kinds.likes, false);
        assert.equal(saved.json.push.kinds.bigWins, true);
        assert.equal(saved.json.push.kinds.made, undefined);
        assert.deepEqual((await User.findById(lifter._id).lean()).push.kinds, { likes: false, bigWins: true }, "only what differs from how they start is kept");
    });
});
