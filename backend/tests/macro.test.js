// Macro Log Kaverit (utils/macro.js, routes/macroRouter.js), against a real
// database.
//   MONGO_TEST_URI="mongodb://127.0.0.1:27017/kino_test" MONGO_URI= node --test tests/macro.test.js
const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");

const uri = process.env.MONGO_TEST_URI;
const dbName = uri ? new URL(uri).pathname.slice(1) : "";

describe("Macro Log Kaverit", { skip: !uri ? "set MONGO_TEST_URI to run these" : !dbName.endsWith("_test") ? "MONGO_TEST_URI's database must end in _test" : false }, () => {
    const mongoose = require("mongoose");
    const jwt = require("jsonwebtoken");
    const express = require("express");
    const { emptyLog } = require("../../shared/macro/log.js");
    let User;
    let Notification;
    let MacroLog;
    let MacroDay;
    let server;
    let base;

    before(async () => {
        process.env.SECRET ??= "macro-test-secret";
        await mongoose.connect(uri);
        await mongoose.connection.dropDatabase();
        User = require("../models/userModel");
        Notification = require("../models/notificationModel");
        MacroLog = require("../models/macroLogModel");
        MacroDay = require("../models/macroDayModel");
        await Promise.all([User, Notification, MacroLog, MacroDay].map((model) => model.syncIndexes()));

        // The routes, as app.js mounts them.
        const app = express();
        app.use("/api/extra/macro/log", express.json({ limit: "3mb" }));
        app.use("/api/extra/macro/days", express.json({ limit: "512kb" }));
        app.use(express.json());
        app.use("/api/users", require("../routes/userRouter"));
        app.use("/api/extra/macro", require("../routes/macroRouter"));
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
        return User.create({ username: `eater${count}`, email: `eater${count}@test.invalid`, password: "x", wallet: { pp: 0, ppp: 0 }, ...more });
    };
    const admin = (more = {}) => member({ role: "admin", extra: true, ...more });
    const fresh = (user) => User.findById(user._id).lean();
    const call = async (user, method, path, body) => {
        const response = await fetch(base + path, {
            method,
            headers: { Authorization: `Bearer ${jwt.sign({ _id: user._id }, process.env.SECRET)}`, ...(body !== undefined && { "Content-Type": "application/json" }) },
            body: body === undefined ? undefined : JSON.stringify(body),
        });
        return { status: response.status, body: await response.json() };
    };
    const feedOf = async (user) => (await call(user, "GET", "/feed")).body.items;

    const oats = { id: "f1", name: "Oats", brand: "", unit: "g", per: { k: 370, c: 60, f: 7, p: 13 }, portions: [["bowl", 40]], pub: true };
    const secret = { id: "f2", name: "Secret Sauce", brand: "", unit: "g", per: { k: 100, c: 10, f: 5, p: 2 }, portions: [], pub: false };
    const sampleLog = () => ({ ...emptyLog(), agreed: 1, goals: [{ from: "2026-01-01", k: 2200, c: 50, f: 30, p: 20 }], foods: [oats, secret] });
    const entry = (id, more = {}) => ({ id, key: "b:oats", name: "Oats", unit: "g", per: oats.per, portions: oats.portions, g: 40, pn: "bowl", q: 1, m: 0, ...more });

    test("Nobody but admins and the members they invite can find it", async () => {
        const stranger = await member({ extra: true });
        const refused = await call(stranger, "GET", "/extra/macro");
        assert.equal(refused.status, 404, "it isn't there for them");
        assert.equal(refused.body.code, "NOT_FOUND");
        assert.equal((await call(stranger, "PUT", "/extra/macro/log", { rev: 0, data: emptyLog() })).status, 404);
        assert.equal((await call(stranger, "GET", "/extra/macro/access")).status, 403, "and the admins' list isn't theirs");
        assert.equal((await call(stranger, "GET", `/users/${stranger._id}`)).body.macro, null);

        const boss = await admin();
        const opened = await call(boss, "GET", "/extra/macro");
        assert.equal(opened.status, 200, "admins always can");
        assert.deepEqual(opened.body, { access: "admin", log: { rev: 0, data: emptyLog() }, days: {} });
        assert.equal((await call(boss, "GET", "/feed/unread")).body.macro, "admin", "the nav knows");
        assert.equal(require("../utils/session").sessionFor(boss).macro, "admin", "and logging in says so");
        assert.equal(require("../utils/session").sessionFor(stranger).macro, null);

        const off = await admin({ extra: false });
        const waiting = await call(off, "GET", "/extra/macro");
        assert.equal(waiting.status, 403, "with Kino Kaverit Extra on");
        assert.equal(waiting.body.code, "EXTRA_OFF");
    });

    test("An admin invites a member: they hear, and accepting turns Extra on and lets them in", async () => {
        const boss = await admin();
        const sam = await member();

        const search = await call(boss, "GET", `/extra/macro/access/search?q=${sam.username}`);
        assert.deepEqual(search.body.users.map((user) => user.username), [sam.username]);
        assert.equal((await call(boss, "GET", `/extra/macro/access/search?q=${boss.username}`)).body.users.length, 0, "admins can use it anyway");
        assert.equal((await call(boss, "GET", "/extra/macro/access/search?q=.*")).body.users.length, 0, "names, not patterns");

        const invited = await call(boss, "POST", "/extra/macro/access", { user: String(sam._id) });
        assert.equal(invited.status, 200);
        assert.equal(invited.body.person.status, "invited");
        assert.equal((await call(boss, "POST", "/extra/macro/access", { user: String(sam._id) })).status, 409, "once");
        assert.equal((await call(boss, "POST", "/extra/macro/access", { user: String(boss._id) })).status, 400);
        assert.equal((await call(boss, "POST", "/extra/macro/access", { user: "nobody" })).status, 404);
        assert.equal((await call(boss, "GET", `/extra/macro/access/search?q=${sam.username}`)).body.users.length, 0, "and they're not found to invite again");

        const notice = (await feedOf(sam)).find((item) => item.type === "macroInvite");
        assert.ok(notice, "they're told");
        assert.equal(notice.actors[0].username, boss.username);
        assert.deepEqual(notice.macro, { status: "invited" });
        assert.equal((await call(sam, "GET", "/feed/unread")).body.macro, "invited");

        const gate = await call(sam, "GET", "/extra/macro");
        assert.equal(gate.status, 403, "the page asks them to answer first");
        assert.equal(gate.body.code, "INVITED");
        assert.equal(gate.body.invite.by.username, boss.username);

        const list = (await call(boss, "GET", "/extra/macro/access")).body.people;
        assert.deepEqual(
            list.filter((person) => [boss.username, sam.username].includes(person.username)).map((person) => person.status),
            ["admin", "invited"],
            "admins first, then invitations"
        );

        const accepted = await call(sam, "POST", "/extra/macro/invite/accept");
        assert.deepEqual(accepted.body, { extra: true, macro: "member" });
        const now = await fresh(sam);
        assert.equal(now.extra, true, "Kino Kaverit Extra is on for them");
        assert.equal(now.macro.status, "member");
        assert.ok(now.macro.joinedAt);
        assert.equal((await call(sam, "GET", `/users/${sam._id}`)).body.extra, true, "their settings say so");
        assert.equal((await call(sam, "POST", "/extra/macro/invite/accept")).status, 409, "once");

        const opened = await call(sam, "GET", "/extra/macro");
        assert.equal(opened.status, 200);
        assert.equal(opened.body.access, "member");
        assert.deepEqual((await feedOf(sam)).find((item) => item.type === "macroInvite").macro, { status: "member" }, "the notification shows it's answered");

        const joined = (await feedOf(boss)).find((item) => item.type === "macroJoined");
        assert.ok(joined, "the admin who asked hears");
        assert.equal(joined.actors[0].username, sam.username);
        assert.equal((await call(boss, "GET", "/extra/macro/access")).body.people.find((person) => person.username === sam.username).status, "member");
    });

    test("Declining keeps the invitation to accept later; an admin can call it off", async () => {
        const boss = await admin();
        const leo = await member({ extra: false });
        await call(boss, "POST", "/extra/macro/access", { user: String(leo._id) });

        assert.deepEqual((await call(leo, "POST", "/extra/macro/invite/decline")).body, { extra: false, macro: "invited" });
        assert.equal((await fresh(leo)).macro.status, "declined");
        assert.equal((await fresh(leo)).extra, false, "declining changes nothing else");
        assert.deepEqual((await feedOf(leo)).find((item) => item.type === "macroInvite").macro, { status: "declined" });
        assert.equal((await call(leo, "GET", "/extra/macro")).body.invite.status, "declined", "the page can still ask");
        assert.equal((await call(boss, "GET", `/extra/macro/access/search?q=${leo.username}`)).body.users[0].declined, true, "an admin can ask again");

        assert.equal((await call(leo, "POST", "/extra/macro/invite/accept")).body.macro, "member", "and they can change their mind");
        assert.equal((await fresh(leo)).extra, true);

        const mia = await member();
        await call(boss, "POST", "/extra/macro/access", { user: String(mia._id) });
        assert.equal((await call(boss, "DELETE", `/extra/macro/access/${mia._id}`)).status, 200);
        assert.equal((await fresh(mia)).macro, undefined);
        assert.equal((await feedOf(mia)).filter((item) => item.type === "macroInvite").length, 0, "the invitation goes");
        assert.equal((await call(mia, "POST", "/extra/macro/invite/accept")).status, 404);
        assert.equal((await call(mia, "GET", "/extra/macro")).status, 404);
        assert.equal((await call(boss, "DELETE", `/extra/macro/access/${mia._id}`)).status, 404, "once");
        assert.equal((await call(boss, "DELETE", `/extra/macro/access/${boss._id}`)).status, 400, "admins keep it");
    });

    test("The log saves whole and each day on its own, one version at a time", async () => {
        const boss = await admin();
        assert.deepEqual((await call(boss, "PUT", "/extra/macro/log", { rev: 0, data: sampleLog() })).body, { rev: 1 });
        const stale = await call(boss, "PUT", "/extra/macro/log", { rev: 0, data: emptyLog() });
        assert.equal(stale.status, 409, "a page out of step");
        assert.equal(stale.body.code, "STALE");
        assert.equal(stale.body.rev, 1);
        assert.equal(stale.body.data.foods.length, 2, "gets the newer log");
        assert.deepEqual((await call(boss, "PUT", "/extra/macro/log", { rev: 1, data: { ...sampleLog(), theme: "forest", haptics: false } })).body, { rev: 2 });
        assert.equal((await call(boss, "PUT", "/extra/macro/log", { rev: 2, data: { foods: [] } })).status, 400, "every list is there");
        assert.equal((await call(boss, "PUT", "/extra/macro/log", { rev: "2", data: sampleLog() })).status, 400);
        const huge = { ...sampleLog(), foods: [{ ...oats, name: "x".repeat(2.2 * 1024 * 1024) }] };
        assert.equal((await call(boss, "PUT", "/extra/macro/log", { rev: 2, data: huge })).status, 413, "2 MB at most");

        assert.deepEqual((await call(boss, "PUT", "/extra/macro/days/2026-12-24", { rev: 0, entries: [entry("e1")] })).body, { rev: 1 });
        assert.deepEqual((await call(boss, "PUT", "/extra/macro/days/2026-12-25", { rev: 0, entries: [entry("e2"), { id: "q1", m: 3, name: "Quick add", per: null, n: { k: 250, c: 30, f: 10, p: 5 } }] })).body, { rev: 1 });
        const out = await call(boss, "PUT", "/extra/macro/days/2026-12-24", { rev: 0, entries: [] });
        assert.equal(out.status, 409);
        assert.deepEqual([out.body.rev, out.body.entries.length], [1, 1], "with the newer day");
        assert.equal((await call(boss, "PUT", "/extra/macro/days/2026-02-30", { rev: 0, entries: [] })).status, 400, "a day on the calendar");
        assert.equal((await call(boss, "PUT", "/extra/macro/days/2026-12-23", { rev: 0, entries: ["oats"] })).status, 400);
        assert.equal((await call(boss, "PUT", "/extra/macro/days/2026-12-23", { rev: 0, entries: Array.from({ length: 301 }, (_, i) => ({ id: `x${i}` })) })).status, 413);

        const opened = (await call(boss, "GET", "/extra/macro?from=2026-12-25")).body;
        assert.equal(opened.log.rev, 2);
        assert.deepEqual([opened.log.data.theme, opened.log.data.haptics], ["forest", false], "the look and the buzz, as they left them");
        assert.deepEqual(Object.keys(opened.days), ["2026-12-25"], "the days from when they asked");
        assert.equal(opened.days["2026-12-25"].entries[1].n.k, 250);
        const older = (await call(boss, "GET", "/extra/macro/days?from=2026-12-01&to=2026-12-24")).body;
        assert.deepEqual(Object.keys(older.days), ["2026-12-24"]);
        assert.equal((await call(boss, "GET", "/extra/macro/days?from=2020-01-01&to=2026-12-24")).status, 400, "not years at once");
    });

    test("Shared foods reach everyone else who can use it, and only those", async () => {
        const boss = await admin();
        const kim = await member({ extra: true, macro: { status: "member", by: boss._id } });
        const gone = await member({ extra: true });
        await call(kim, "PUT", "/extra/macro/log", { rev: 0, data: sampleLog() });
        await MacroLog.create({ user: gone._id, rev: 1, data: sampleLog() });

        const shared = (await call(boss, "GET", "/extra/macro/shared")).body.items;
        const kims = shared.filter((item) => item.owner.username === kim.username);
        assert.deepEqual(kims.map((item) => [item.kind, item.item.name]), [["food", "Oats"]], "what they shared, not what they didn't");
        assert.equal(shared.filter((item) => item.owner.username === gone.username).length, 0, "not from anyone who can't use it any more");
        assert.equal((await call(kim, "GET", "/extra/macro/shared")).body.items.filter((item) => item.owner.username === kim.username).length, 0, "not their own");
    });

    test("Losing access keeps their data theirs to take or delete; deleting the account takes it all", async () => {
        const boss = await admin();
        const ana = await member({ extra: true });
        await call(boss, "POST", "/extra/macro/access", { user: String(ana._id) });
        await call(ana, "POST", "/extra/macro/invite/accept");
        await call(ana, "PUT", "/extra/macro/log", { rev: 0, data: sampleLog() });
        await call(ana, "PUT", "/extra/macro/days/2026-12-25", { rev: 0, entries: [entry("e1")] });

        await call(boss, "DELETE", `/extra/macro/access/${ana._id}`);
        const removed = await call(ana, "GET", "/extra/macro");
        assert.equal(removed.status, 403);
        assert.equal(removed.body.code, "REMOVED", "they're told, not shown nothing");
        const taken = (await call(ana, "GET", "/extra/macro/export")).body;
        assert.equal(taken.log.foods.length, 2);
        assert.equal(taken.diary["2026-12-25"][0].name, "Oats");
        assert.equal((await call(ana, "DELETE", "/extra/macro/data")).body.deleted, true);
        assert.equal(await MacroDay.countDocuments({ user: ana._id }), 0);
        assert.equal((await call(ana, "GET", "/extra/macro")).status, 404, "then it's gone for them");

        const ben = await member({ extra: true });
        await call(boss, "POST", "/extra/macro/access", { user: String(ben._id) });
        await call(ben, "POST", "/extra/macro/invite/accept");
        await call(ben, "PUT", "/extra/macro/log", { rev: 0, data: sampleLog() });
        await call(ben, "PUT", "/extra/macro/days/2026-12-25", { rev: 0, entries: [entry("e1")] });
        const account = (await call(ben, "GET", "/users/me/export")).body;
        assert.equal(account.macroLogKaverit.log.foods.length, 2, "the account's export has it");
        assert.equal(Object.keys(account.macroLogKaverit.diary).length, 1);

        assert.equal((await call(ben, "DELETE", "/users/me")).status, 200);
        assert.equal(await MacroLog.countDocuments({ user: ben._id }), 0);
        assert.equal(await MacroDay.countDocuments({ user: ben._id }), 0);
        assert.equal(await Notification.countDocuments({ type: { $in: Notification.MACRO_TYPES }, $or: [{ recipient: ben._id }, { actors: ben._id }] }), 0, "and the notifications about them");
    });
});
