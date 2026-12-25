// Kino Kaverit Extra and Gym Kaverit (utils/gym.js, routes/gymRouter.js),
// against a real database.
//   MONGO_TEST_URI="mongodb://127.0.0.1:27017/kino_test" MONGO_URI= node --test tests/gym.test.js
const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");

const uri = process.env.MONGO_TEST_URI;
const dbName = uri ? new URL(uri).pathname.slice(1) : "";

describe("Gym Kaverit", { skip: !uri ? "set MONGO_TEST_URI to run these" : !dbName.endsWith("_test") ? "MONGO_TEST_URI's database must end in _test" : false }, () => {
    const mongoose = require("mongoose");
    const jwt = require("jsonwebtoken");
    const express = require("express");
    const { emptyLog, planOf, addPlan, nameKey } = require("../../shared/gym/plans.js");
    let User;
    let Follow;
    let Notification;
    let GymLog;
    let GymShare;
    let gym;
    let server;
    let base;

    before(async () => {
        process.env.SECRET ??= "gym-test-secret";
        await mongoose.connect(uri);
        await mongoose.connection.dropDatabase();
        User = require("../models/userModel");
        Follow = require("../models/followModel");
        Notification = require("../models/notificationModel");
        GymLog = require("../models/gymLogModel");
        GymShare = require("../models/gymShareModel");
        gym = require("../utils/gym");
        await Promise.all([User, Follow, GymLog, GymShare, Notification].map((model) => model.syncIndexes()));

        // The routes, as app.js mounts them.
        const app = express();
        app.use("/api/extra/gym/log", express.json({ limit: "4mb" }));
        app.use(express.json());
        app.use("/api/users", require("../routes/userRouter"));
        app.use("/api/extra/gym", require("../routes/gymRouter"));
        app.use("/api/feed", require("../routes/feedRouter"));
        await new Promise((resolve) => {
            server = app.listen(0, resolve);
        });
        base = `http://127.0.0.1:${server.address().port}/api`;
    });
    after(async () => {
        server?.close();
        await mongoose.disconnect();
    });

    let count = 0;
    const member = async (more = {}) => {
        count += 1;
        return User.create({ username: `lifter${count}`, email: `lifter${count}@test.invalid`, password: "x", wallet: { pp: 0, ppp: 0 }, extra: true, ...more });
    };
    const befriend = (a, b) => Follow.insertMany([{ follower: a._id, following: b._id }, { follower: b._id, following: a._id }]);
    const call = async (user, method, path, body) => {
        const response = await fetch(base + path, {
            method,
            headers: { Authorization: `Bearer ${jwt.sign({ _id: user._id }, process.env.SECRET)}`, ...(body !== undefined && { "Content-Type": "application/json" }) },
            body: body === undefined ? undefined : JSON.stringify(body),
        });
        return { status: response.status, body: await response.json() };
    };

    const exercise = (id, name, type, more = {}) => ({ id, name, type, sets: 5, reps: 5, w: 60, step: 2.5, rest: 180, restFail: 300, bar: type === "barbell" ? 20 : 0, note: "Secret note", ...more });
    const sampleLog = () => ({
        ...emptyLog(),
        next: "u1",
        exercises: [exercise("bench", "Bench Press", "barbell"), exercise("row", "Seated Cable Row", "machine", { w: 45 }), exercise("old", "Old One", "dumbbell", { gone: true }), exercise("plank", "Plank", "timed", { reps: 45, w: 0, step: 0 })],
        workouts: [
            { id: "u1", name: "Upperbody 1", ex: ["bench", "row", "old"] },
            { id: "c1", name: "Core", ex: ["plank"] },
        ],
        history: [{ id: "h1", wid: "u1", name: "Upperbody 1", start: 1, end: 2, items: [{ ex: "bench", name: "Bench Press", type: "barbell", bar: 20, note: "", sets: [{ w: 60, r: 5, done: 5 }] }] }],
    });

    test("Kino Kaverit Extra starts off, and Gym Kaverit's routes wait for it", async () => {
        const fresh = await User.create({ username: "newcomer", email: "newcomer@test.invalid", password: "x", wallet: { pp: 0, ppp: 0 } });
        assert.equal(fresh.extra, false, "off for everyone to start with");

        const refused = await call(fresh, "GET", "/extra/gym/log");
        assert.equal(refused.status, 403);
        assert.equal(refused.body.code, "EXTRA_OFF");

        const own = await call(fresh, "GET", `/users/${fresh._id}`);
        assert.equal(own.body.extra, false, "their own profile says so");
        const other = await call(await member(), "GET", `/users/${fresh._id}`);
        assert.equal(other.body.extra, undefined, "nobody else's does");

        const saved = await call(fresh, "PATCH", "/users/me", { extra: true });
        assert.equal(saved.status, 200);
        assert.equal(saved.body.extra, true);
        assert.equal((await call(fresh, "PATCH", "/users/me", { extra: "yes" })).status, 400, "only true or false");

        const bell = await call(fresh, "GET", "/feed/unread");
        assert.equal(bell.body.extra, true, "the nav's check says so, for their other devices");
        assert.equal(bell.body.push.enabled, false);

        const opened = await call(fresh, "GET", "/extra/gym/log");
        assert.equal(opened.status, 200);
        assert.deepEqual(opened.body, { rev: 0, data: emptyLog() }, "an empty log before anything's saved");
    });

    test("The log saves whole, one version at a time: a page out of step gets the newer log", async () => {
        const lifter = await member();
        const first = await call(lifter, "PUT", "/extra/gym/log", { rev: 0, data: sampleLog() });
        assert.deepEqual(first.body, { rev: 1 });

        const again = await call(lifter, "PUT", "/extra/gym/log", { rev: 0, data: emptyLog() });
        assert.equal(again.status, 409, "a second first save");
        assert.equal(again.body.code, "STALE");
        assert.equal(again.body.rev, 1);
        assert.equal(again.body.data.exercises.length, 4, "with the newer log");

        const changed = { ...sampleLog(), sound: "beep", restBuzz: false, haptics: false, active: { wid: "u1", items: [], rest: null, meta: {} } };
        assert.deepEqual((await call(lifter, "PUT", "/extra/gym/log", { rev: 1, data: changed })).body, { rev: 2 });
        const read = (await call(lifter, "GET", "/extra/gym/log")).body;
        assert.equal(read.rev, 2);
        assert.equal(read.data.sound, "beep");
        assert.deepEqual([read.data.restBuzz, read.data.haptics], [false, false], "the bell's buzz and taps' buzz, turned off, stay off");
        assert.deepEqual(read.data.active.meta, {}, "empty objects stay");

        assert.equal((await call(lifter, "PUT", "/extra/gym/log", { rev: 2, data: { exercises: [] } })).status, 400, "every list is there");
        assert.equal((await call(lifter, "PUT", "/extra/gym/log", { rev: "2", data: sampleLog() })).status, 400);
        const huge = { ...sampleLog(), history: [{ id: "x", items: [], note: "x".repeat(3.2 * 1024 * 1024) }] };
        const full = await call(lifter, "PUT", "/extra/gym/log", { rev: 2, data: huge });
        assert.equal(full.status, 413, "3 MB at most");
        assert.match(full.body.error, /full/);
    });

    test("A rest alert before the first save doesn't get in its way", async () => {
        const lifter = await member();
        const set = await call(lifter, "PUT", "/extra/gym/rest", { at: Date.now() + 90_000, body: "Squat, set 2 of 5" });
        assert.equal(set.status, 200);
        assert.equal((await GymLog.findOne({ user: lifter._id }).lean()).restAlert.body, "Squat, set 2 of 5");
        assert.deepEqual((await call(lifter, "PUT", "/extra/gym/log", { rev: 0, data: sampleLog() })).body, { rev: 1 });
        assert.equal((await call(lifter, "PUT", "/extra/gym/rest", { at: Date.now() + 5 * 60 * 60 * 1000 })).status, 400, "an hour at most");
        await call(lifter, "PUT", "/extra/gym/rest", { at: null });
        assert.equal((await GymLog.findOne({ user: lifter._id }).lean()).restAlert, null);
    });

    test("A shared plan has the exercises, sets, reps and rest times: no weights, notes, history or deleted ones", () => {
        const [upper] = planOf(sampleLog(), ["u1"]);
        assert.equal(upper.name, "Upperbody 1");
        assert.deepEqual(upper.ex, [
            { name: "Bench Press", type: "barbell", sets: 5, reps: 5, step: 2.5, rest: 180, restFail: 300, bar: 20 },
            { name: "Seated Cable Row", type: "machine", sets: 5, reps: 5, step: 2.5, rest: 180, restFail: 300, bar: 0 },
        ]);
        const odd = planOf({ exercises: [{ id: "a", name: " ", type: "laser", sets: 99, reps: -3, step: 7, rest: "x" }], workouts: [{ id: "w", name: "W", ex: ["a", "missing"] }] }, ["w"]);
        assert.deepEqual(odd[0].ex, [{ name: "Exercise", type: "machine", sets: 10, reps: 1, step: 0, rest: 180, restFail: 300, bar: 0 }], "anything odd is put right");

        const bars = (bar) => planOf({ exercises: [{ id: "a", name: "Curl", type: "barbell", bar }], workouts: [{ id: "w", name: "W", ex: ["a"] }] }, ["w"])[0].ex[0].bar;
        assert.equal(bars(7.5), 7.5, "a custom bar is kept");
        assert.equal(bars(20.4117), 20.41, "to two decimals");
        assert.deepEqual([bars(0), bars(500), bars("heavy")], [20, 20, 20], "a bar that can't be is the usual 20kg");
    });

    test("Accepting a plan: their own exercises are used by name, new ones start at the weights they chose, and names don't clash", () => {
        const mine = { ...emptyLog(), exercises: [exercise("b", "bench press", "barbell", { w: 40 })], workouts: [{ id: "w0", name: "Upperbody 1", ex: ["b"] }], next: "w0" };
        const plan = planOf(sampleLog(), ["u1", "c1"]);
        const added = addPlan(mine, plan, "Sam", { [nameKey("Seated Cable Row")]: 32.5 });
        assert.equal(mine.workouts.length, 1, "the log it was given stays as it was");
        assert.deepEqual(
            added.exercises.map((e) => [e.name, e.w, e.note]),
            [["bench press", 40, "Secret note"], ["Seated Cable Row", 32.5, ""], ["Plank", 0, ""]],
            "theirs untouched, the new ones without the sharer's notes"
        );
        assert.deepEqual(added.workouts.map((w) => w.name), ["Upperbody 1", "Upperbody 1 (Sam)", "Core"]);
        assert.deepEqual(added.workouts[1].ex, ["b", added.exercises[1].id], "their own Bench Press, then the new row");
        assert.equal(added.next, "w0", "what's next stays");
        assert.equal(addPlan(added, plan, "Sam").workouts.at(-2).name, "Upperbody 1 (Sam 2)");
        const fresh = addPlan(emptyLog(), plan, "Sam");
        assert.equal(fresh.exercises.find((e) => e.name === "Bench Press").w, 20, "the bar, if they didn't say");
        assert.equal(fresh.exercises.find((e) => e.name === "Seated Cable Row").w, 10, "a light machine");
        assert.equal(fresh.next, fresh.workouts[0].id, "a first workout is up next");
    });

    test("Sharing goes to friends only, replaces a plan they haven't answered, and they hear", async () => {
        const [sam, mary, stranger] = [await member(), await member(), await member()];
        await befriend(sam, mary);
        await Follow.create({ follower: sam._id, following: stranger._id });
        await gym.saveLog(sam._id, { rev: 0, data: sampleLog() });

        const friends = await call(sam, "GET", "/extra/gym/friends");
        assert.deepEqual(friends.body.users.map((user) => [user.username, user.last]), [[mary.username, null]], "only members who follow back");

        const refused = await call(sam, "POST", "/extra/gym/shares", { workouts: ["u1"], to: [String(stranger._id)] });
        assert.equal(refused.status, 403);
        assert.equal((await call(sam, "POST", "/extra/gym/shares", { workouts: [], to: [String(mary._id)] })).status, 400);
        assert.equal((await call(sam, "POST", "/extra/gym/shares", { workouts: ["nope"], to: [String(mary._id)] })).status, 400);

        assert.deepEqual((await call(sam, "POST", "/extra/gym/shares", { workouts: ["u1"], to: [String(mary._id)] })).body, { sent: 1 });
        assert.deepEqual((await call(sam, "POST", "/extra/gym/shares", { workouts: ["u1", "c1"], to: [String(mary._id)] })).body, { sent: 1 });
        const shares = await GymShare.find({ to: mary._id }).lean();
        assert.equal(shares.length, 1, "the second replaced the first");
        assert.deepEqual(shares[0].workouts.map((w) => w.name), ["Upperbody 1", "Core"]);
        assert.ok(!JSON.stringify(shares[0].workouts).includes("Secret note"));
        const told = await Notification.find({ recipient: mary._id, type: "gymShare" }).lean();
        assert.equal(told.length, 1, "one notification, for the plan that's there");
        assert.equal(String(told[0].gymShare), String(shares[0]._id));

        const waiting = (await call(mary, "GET", "/extra/gym/shares")).body.shares;
        assert.equal(waiting.length, 1);
        assert.equal(waiting[0].from.username, sam.username);
        const views = await gym.noticeViews(told);
        assert.deepEqual(views.get(String(told[0]._id)), { _id: shares[0]._id, status: "new", workouts: ["Upperbody 1", "Core"] });
        assert.deepEqual((await call(sam, "GET", "/extra/gym/friends")).body.users[0].last.workouts, ["Upperbody 1", "Core"]);
    });

    test("Accepting adds the plan to their log, once; the sharer hears. A log out of step accepts nothing", async () => {
        const [sam, mary] = [await member(), await member()];
        await befriend(sam, mary);
        await gym.saveLog(sam._id, { rev: 0, data: sampleLog() });
        await gym.saveLog(mary._id, { rev: 0, data: { ...emptyLog(), workouts: [{ id: "m1", name: "Core", ex: [] }], next: "m1" } });
        await gym.sharePlan(sam._id, { workouts: ["u1", "c1"], to: [String(mary._id)] });
        const share = await GymShare.findOne({ to: mary._id }).lean();

        const stale = await call(mary, "POST", `/extra/gym/shares/${share._id}/accept`, { rev: 0, weights: {} });
        assert.equal(stale.status, 409);
        assert.equal(stale.body.code, "STALE");
        assert.equal(stale.body.rev, 1);
        assert.equal((await GymShare.findById(share._id).lean()).status, "new", "still waiting");

        const accepted = await call(mary, "POST", `/extra/gym/shares/${share._id}/accept`, { rev: 1, weights: { [nameKey("Bench Press")]: 30 } });
        assert.equal(accepted.status, 200);
        assert.equal(accepted.body.rev, 2);
        assert.deepEqual(accepted.body.data.workouts.map((w) => w.name), ["Core", "Upperbody 1", `Core (${sam.username})`]);
        assert.equal(accepted.body.data.exercises.find((e) => e.name === "Bench Press").w, 30);
        assert.equal((await gym.logOf(mary._id)).rev, 2, "saved");
        assert.equal((await GymShare.findById(share._id).lean()).status, "accepted");
        assert.equal(await Notification.countDocuments({ recipient: sam._id, type: "gymAccepted", gymShare: share._id }), 1);

        const twice = await call(mary, "POST", `/extra/gym/shares/${share._id}/accept`, { rev: 2 });
        assert.equal(twice.status, 409);
        assert.equal(twice.body.code, "ANSWERED");
        assert.equal((await call(sam, "POST", `/extra/gym/shares/${share._id}/accept`, { rev: 0 })).status, 404, "only the friend it went to");
    });

    test("Declining keeps their log as it was", async () => {
        const [sam, mary] = [await member(), await member()];
        await befriend(sam, mary);
        await gym.saveLog(sam._id, { rev: 0, data: sampleLog() });
        await gym.sharePlan(sam._id, { workouts: ["u1"], to: [String(mary._id)] });
        const share = await GymShare.findOne({ to: mary._id }).lean();
        const declined = await call(mary, "POST", `/extra/gym/shares/${share._id}/decline`);
        assert.equal(declined.body.share.status, "declined");
        assert.equal((await gym.logOf(mary._id)).rev, 0);
        assert.equal((await call(mary, "GET", "/extra/gym/shares")).body.shares.length, 0);
        assert.equal((await call(mary, "POST", `/extra/gym/shares/${share._id}/decline`)).body.code, "ANSWERED");
    });

    test("Deleting an account takes their log and their plans, both ways", async () => {
        const [sam, mary] = [await member(), await member()];
        await befriend(sam, mary);
        await gym.saveLog(sam._id, { rev: 0, data: sampleLog() });
        await gym.saveLog(mary._id, { rev: 0, data: sampleLog() });
        await gym.sharePlan(sam._id, { workouts: ["u1"], to: [String(mary._id)] });
        await gym.sharePlan(mary._id, { workouts: ["u1"], to: [String(sam._id)] });
        const exported = await gym.exportGym(sam._id);
        assert.equal(exported.log.exercises.length, 4);
        assert.equal(exported.plansShared.length, 1);
        assert.equal(exported.plansReceived.length, 1);

        await gym.forgetGym(sam._id);
        assert.equal(await GymLog.countDocuments({ user: sam._id }), 0);
        assert.equal(await GymShare.countDocuments({ $or: [{ from: sam._id }, { to: sam._id }] }), 0);
        assert.equal(await Notification.countDocuments({ type: "gymShare", $or: [{ recipient: sam._id }, { recipient: mary._id }] }), 0);
        assert.equal(await GymLog.countDocuments({ user: mary._id }), 1, "Mary's own log stays");
    });
});
