// The Admin Event Page (utils/adminEvents.js, routes/adminRouter.js
// /api/admin/events): admins only; a Golden Rush started and ended by an
// admin, and who hears about it; VIP tickets all day; Kino Kasino's RTPs
// and Reset to Traditional; Box Office Crash's RTP, daily limits and loss
// protection in every round.
//
// Needs MONGO_TEST_URI set to a database whose name ends in _test.
const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");

process.env.SECRET ??= "admin-events-test-secret";
const mongoose = require("mongoose");
const express = require("express");
const jwt = require("jsonwebtoken");

const uri = process.env.MONGO_TEST_URI;
const dbName = uri ? new URL(uri).pathname.slice(1) : "";

describe("the Admin Event Page", { skip: !uri ? "set MONGO_TEST_URI to run these" : !dbName.endsWith("_test") ? "MONGO_TEST_URI's database must end in _test" : false }, () => {
    let base;
    let server;
    let User;
    let Notification;
    let CrashDay;
    let events;
    let happyHours;
    let slots;
    let crash;
    let LUCK;
    const tokens = new Map();

    before(async () => {
        await mongoose.connect(uri);
        await mongoose.connection.dropDatabase();
        User = require("../models/userModel");
        Notification = require("../models/notificationModel");
        CrashDay = require("../models/crashDayModel");
        const ScratchCard = require("../models/scratchCardModel");
        await Promise.all([User, Notification, CrashDay, ScratchCard].map((model) => model.syncIndexes()));
        events = require("../utils/adminEvents");
        happyHours = require("../games/happyHours");
        slots = require("../utils/slots");
        crash = require("../utils/crash");
        ({ LUCK } = require("../games/slots/luck"));
        await events.loadAdminEvents();

        const app = express();
        app.use(express.json());
        app.use("/api/admin", require("../routes/adminRouter"));
        app.use((error, req, res, next) => {
            console.error(error);
            res.status(500).json({ error: "Something went wrong" });
        });
        server = app.listen(0);
        base = `http://127.0.0.1:${server.address().port}/api/admin`;
    });

    after(async () => {
        server?.close();
        await mongoose.disconnect();
    });

    let count = 0;
    async function member({ role = "user", pp = 0, ppp = 0 } = {}) {
        count += 1;
        const user = await User.create({ username: `eventer${count}`, email: `e${count}@test.invalid`, password: "x", role, wallet: { pp, ppp } });
        tokens.set(String(user._id), jwt.sign({ _id: user._id }, process.env.SECRET));
        return user;
    }
    async function call(user, method, path, body) {
        const response = await fetch(base + path, {
            method,
            headers: { Authorization: `Bearer ${tokens.get(String(user._id))}`, "Content-Type": "application/json" },
            body: body === undefined ? undefined : JSON.stringify(body),
        });
        return { status: response.status, body: await response.json().catch(() => null) };
    }

    // A moment today outside every Golden Rush, slot happy hour and slot
    // boost window, whatever the time is now.
    function quietMoment() {
        const start = Date.now();
        for (let minutes = 0; minutes < 2 * 24 * 60; minutes += 5) {
            const at = new Date(start + minutes * 60000);
            if (!["goldenRush", "slots", "slotsBoost"].some((key) => happyHours.happyHour(key, at))) return at;
        }
        throw new Error("No quiet moment found");
    }

    test("admins only: members and moderators are turned away; an admin sees the traditional numbers", async () => {
        for (const role of ["user", "moderator"]) {
            const someone = await member({ role });
            assert.equal((await call(someone, "GET", "/events")).status, 403, role);
            assert.equal((await call(someone, "PATCH", "/events/crash", { rtp: 110 })).status, 403, role);
        }
        const admin = await member({ role: "admin" });
        const { status, body } = await call(admin, "GET", "/events");
        assert.equal(status, 200);
        assert.equal(body.goldenRush.on, false);
        assert.equal(body.vipAllDay, false);
        assert.deepEqual(body.slots.traditional, { richestRtp: 99, poorestRtp: 115, soloRtp: 103, inactiveRtp: 95 });
        assert.deepEqual(body.slots.now, body.slots.traditional);
        assert.deepEqual(body.slots.range, { min: 93, max: 160 });
        assert.deepEqual([body.crash.rtp, body.crash.traditional, body.crash.changed], [99, 99, false]);
        assert.deepEqual([body.crash.dailyLimits, body.crash.protectAll], [true, false], "daily limits on, protection for all off, by default");
    });

    test("Kino Kasino's RTPs: whole percent from 93 to 160, used for every spin, and Reset to Traditional", async () => {
        const admin = await member({ role: "admin" });
        const idle = await member({ pp: 100 });
        const at = quietMoment();
        assert.equal(await slots.targetRtpFor(idle._id, at), LUCK.inactiveRtp);

        for (const bad of [92, 161, 99.5, "lots", ""]) {
            const { status, body } = await call(admin, "PATCH", "/events/slots", { inactiveRtp: bad });
            assert.equal(status, 400, `${bad}`);
            assert.match(body.error, /whole percent from 93% to 160%/);
        }
        const { status, body } = await call(admin, "PATCH", "/events/slots", { richestRtp: 93, poorestRtp: 150, soloRtp: 120, inactiveRtp: 140 });
        assert.equal(status, 200);
        assert.deepEqual(body.slots.now, { richestRtp: 93, poorestRtp: 150, soloRtp: 120, inactiveRtp: 140 });
        assert.deepEqual(body.slots.changed, { richestRtp: true, poorestRtp: true, soloRtp: true, inactiveRtp: true });
        assert.deepEqual(body.slots.traditional, { richestRtp: 99, poorestRtp: 115, soloRtp: 103, inactiveRtp: 95 }, "the traditional box stays put");
        assert.equal(await slots.targetRtpFor(idle._id, at), 1.4, "inactive players get the admin's RTP");

        // One at a time leaves the rest as they are.
        const one = (await call(admin, "PATCH", "/events/slots", { soloRtp: 103 })).body;
        assert.deepEqual(one.slots.now, { richestRtp: 93, poorestRtp: 150, soloRtp: 103, inactiveRtp: 140 });

        const reset = await call(admin, "DELETE", "/events/slots");
        assert.equal(reset.status, 200);
        assert.deepEqual(reset.body.slots.now, reset.body.slots.traditional);
        assert.ok(Object.values(reset.body.slots.changed).every((changed) => !changed));
        assert.equal(await slots.targetRtpFor(idle._id, at), LUCK.inactiveRtp);
    });

    test("Box Office Crash's RTP is where every round starts, from 80% to 120%; null is the traditional 99%", async () => {
        const admin = await member({ role: "admin" });
        for (const bad of [79, 121, 100.5]) assert.equal((await call(admin, "PATCH", "/events/crash", { rtp: bad })).status, 400, `${bad}`);
        const { body } = await call(admin, "PATCH", "/events/crash", { rtp: 105 });
        assert.deepEqual([body.crash.rtp, body.crash.changed, body.crash.traditional], [105, true, 99]);
        assert.equal(events.crashStart(), 1.05);
        const player = await member({ pp: 50 });
        assert.equal((await crash.statusOf(player._id)).start, 1.05, "the page is told where rounds start");

        const back = (await call(admin, "PATCH", "/events/crash", { rtp: null })).body;
        assert.deepEqual([back.crash.rtp, back.crash.changed], [99, false]);
        assert.equal(events.crashStart(), 0.99);
    });

    test("Crash's daily limits off: no cap on rounds, alone or not; back on, the cap again", async () => {
        const admin = await member({ role: "admin" });
        const player = await member({ pp: 50 });
        // A review: Crash takes daily PP to play.
        await require("../models/reviewModel").create({ user: player._id, tmdbId: 1, filmTitle: "Alien", rating: 4, text: "Good." });
        const { playDay } = require("../utils/wallet");
        const day = playDay();
        await CrashDay.create({ user: player._id, day, total: 9 });
        await assert.rejects(crash.claimPlay(player._id, 1, day), /No rounds alone left/);

        assert.equal((await call(admin, "PATCH", "/events/crash", { dailyLimits: "off" })).status, 400);
        const { body } = await call(admin, "PATCH", "/events/crash", { dailyLimits: false });
        assert.equal(body.crash.dailyLimits, false);
        const status = await crash.statusOf(player._id, day);
        assert.deepEqual(status.used, { total: 9, unlimited: true });
        assert.deepEqual(status.left, { alone: null, total: null });
        assert.equal(crash.blockedFor(status, 10, 1), null, "nothing stops a round alone");
        assert.equal(status.allIn, null, "and Lord Gang Orca's all-in isn't on offer");
        for (let i = 0; i < 80; i++) await crash.claimPlay(player._id, 1, day);
        assert.equal((await CrashDay.findOne({ user: player._id, day }).lean()).total, 89);

        await call(admin, "PATCH", "/events/crash", { dailyLimits: true });
        await assert.rejects(crash.claimPlay(player._id, 5, day), /No rounds left today/);
        assert.equal((await crash.statusOf(player._id, day)).used.unlimited, undefined);
    });

    test("Crash's 50% loss protection in every round: off by default, then any round of any size", async () => {
        const { isProtected } = require("../../shared/crash/rules.js");
        const admin = await member({ role: "admin" });
        const player = await member({ pp: 50 });
        assert.equal((await crash.statusOf(player._id)).protectAll, false);
        assert.deepEqual([1, 4, 5].map((players) => isProtected(players, events.crashProtectAll())), [false, false, true]);

        const { body } = await call(admin, "PATCH", "/events/crash", { protectAll: true });
        assert.equal(body.crash.protectAll, true);
        assert.equal((await crash.statusOf(player._id)).protectAll, true);
        assert.deepEqual([1, 4, 5].map((players) => isProtected(players, events.crashProtectAll())), [true, true, true]);

        await call(admin, "PATCH", "/events/crash", { protectAll: false });
        assert.equal(events.crashProtectAll(), false);
    });

    test("VIP tickets all day: bought outside their hours while it's on, refused again once it's off", async () => {
        const { buyCard } = require("../utils/scratch");
        const admin = await member({ role: "admin" });
        const OUT_OF_HOURS = new Date("2026-07-01T06:00:00Z"); // 09:00 in Helsinki
        const first = await member({ pp: 100 });
        await assert.rejects(buyCard(first._id, "vip", OUT_OF_HOURS), (error) => error.status === 403 && /16:00 to midnight/.test(error.message));

        assert.equal((await call(admin, "PUT", "/events/vip", { on: "yes" })).status, 400);
        assert.equal((await call(admin, "PUT", "/events/vip", { on: true })).body.vipAllDay, true);
        const card = await buyCard(first._id, "vip", OUT_OF_HOURS);
        assert.equal(card.ticketType, "vip");

        assert.equal((await call(admin, "PUT", "/events/vip", { on: false })).body.vipAllDay, false);
        const second = await member({ pp: 100 });
        await assert.rejects(buyCard(second._id, "vip", OUT_OF_HOURS), (error) => error.status === 403);
    });

    test("a Golden Rush for everyone: the rush's odds until an admin ends it, a pinned notice for every member, and one rush at a time", async () => {
        const admin = await member({ role: "admin" });
        await Promise.all([member(), member(), member()]);
        const at = quietMoment();
        assert.equal(happyHours.goldenTicketOneIn(200, at), 200);

        const { status, body } = await call(admin, "POST", "/events/golden-rush", { notify: ["everyone", "random"] });
        assert.equal(status, 200);
        const everyone = await User.countDocuments();
        assert.deepEqual([body.goldenRush.on, body.goldenRush.notify, body.goldenRush.told, body.goldenRush.by], [true, ["everyone"], everyone, admin.username]);
        assert.equal(happyHours.goldenTicketOneIn(200, at), 50, "1 in 50, at any hour");
        const notices = await Notification.find({ type: "goldenRush" }).lean();
        assert.equal(notices.length, everyone);
        assert.ok(notices.every((notice) => notice.pinned && notice.rush.to === null && notice.rush.shared === "everyone"));

        const again = await call(admin, "POST", "/events/golden-rush", { notify: ["nobody"] });
        assert.equal(again.status, 409);
        assert.match(again.body.error, /on already/);

        const ended = await call(admin, "DELETE", "/events/golden-rush");
        assert.equal(ended.status, 200);
        assert.equal(ended.body.goldenRush.on, false);
        assert.equal(happyHours.goldenTicketOneIn(200, at), 200, "ordinary odds again");
        const over = await Notification.find({ type: "goldenRush" }).lean();
        assert.ok(over.every((notice) => !notice.pinned && notice.rush.to instanceof Date), "every notice says it's over, unpinned");
        assert.equal((await call(admin, "DELETE", "/events/golden-rush")).status, 409, "nothing left to end");
        await Notification.deleteMany({ type: "goldenRush" });
    });

    test("a Golden Rush told to someone specific and one person at random (never the richest), or to nobody", async () => {
        const admin = await member({ role: "admin" });
        const richest = await member({ pp: 10 ** 12 });
        const friend = await member();
        await Promise.all([member(), member()]);

        for (const [notify, error] of [
            [[], /Tick who to tell/],
            [["nobody", "random"], /Notify Nobody/],
            [["someone"], /Pick the member/],
            [["loudly"], /from the list/],
        ]) {
            const { status, body } = await call(admin, "POST", "/events/golden-rush", { notify });
            assert.equal(status, 400, notify.join());
            assert.match(body.error, error);
        }
        assert.equal(events.adminRushOn(), false, "nothing started");

        const { body } = await call(admin, "POST", "/events/golden-rush", { notify: ["someone", "random"], someone: String(friend._id) });
        assert.deepEqual([body.goldenRush.told, body.goldenRush.someone.username], [2, friend.username]);
        const told = await Notification.find({ type: "goldenRush" }).lean();
        assert.equal(told.length, 2);
        assert.ok(told.every((notice) => notice.rush.shared === "some"));
        const recipients = told.map((notice) => String(notice.recipient));
        assert.ok(recipients.includes(String(friend._id)));
        assert.ok(!recipients.includes(String(richest._id)), "never the richest");
        assert.equal(new Set(recipients).size, 2, "two different members");
        await call(admin, "DELETE", "/events/golden-rush");
        await Notification.deleteMany({ type: "goldenRush" });

        const alone = (await call(admin, "POST", "/events/golden-rush", { notify: ["someone"], someone: String(friend._id) })).body;
        assert.equal(alone.goldenRush.told, 1);
        assert.equal((await Notification.findOne({ type: "goldenRush" }).lean()).rush.shared, "one", "only them");
        await call(admin, "DELETE", "/events/golden-rush");
        await Notification.deleteMany({ type: "goldenRush" });

        const quiet = (await call(admin, "POST", "/events/golden-rush", { notify: ["nobody"] })).body;
        assert.deepEqual([quiet.goldenRush.on, quiet.goldenRush.told], [true, 0]);
        assert.equal(await Notification.countDocuments({ type: "goldenRush" }), 0, "nobody hears");
        await call(admin, "DELETE", "/events/golden-rush");
    });

    test("the settings are kept in the database: a fresh load reads them back", async () => {
        const admin = await member({ role: "admin" });
        await call(admin, "PATCH", "/events/crash", { rtp: 95, protectAll: true });
        await call(admin, "PUT", "/events/vip", { on: true });
        const loaded = await events.loadAdminEvents();
        assert.deepEqual([loaded.crash.rtp, loaded.crash.protectAll, loaded.vipAllDay], [0.95, true, true]);
        await call(admin, "PATCH", "/events/crash", { rtp: null, protectAll: false });
        await call(admin, "PUT", "/events/vip", { on: false });
    });
});
