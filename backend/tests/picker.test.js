// Favourite Film Picker: the ranking on its own (shared/picker/engine.js),
// then the server's side (utils/picker.js) against a test database: the
// modes, finishing Rank All, the doubled daily PP and cap, and Compare.
//
// From backend/: npm test (or node --test tests/picker.test.js), with
// MONGO_TEST_URI set to a database whose name ends in _test for the second
// part.
const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");
const engine = require("../../shared/picker/engine.js");
const { PICKER, agreement, filmsInMode, minStarsOf } = require("../../shared/picker/rules.js");

// A seeded random, so runs repeat.
function rng(seed = 1) {
    let s = seed >>> 0;
    return () => {
        s = (s * 1664525 + 1013904223) >>> 0;
        return s / 2 ** 32;
    };
}

// Answers every question by `taste` (higher is liked more) until all of
// `pool` is placed. Returns how many picks it took.
function rankAll(S, pool, taste, random = rng()) {
    engine.advance(S, pool, random);
    let picks = 0;
    for (let pair = engine.currentPair(S); pair.length; pair = engine.currentPair(S)) {
        engine.answer(S, pool, taste(pair[0]) >= taste(pair[1]) ? pair[0] : pair[1], random);
        picks++;
        assert.ok(picks < 10000, "runs away");
    }
    return picks;
}

describe("the ranking", () => {
    const ids = Array.from({ length: 40 }, (_, i) => 1000 + i * 7);
    const taste = (id) => (id * 37) % 101;
    const truth = [...ids].sort((a, b) => taste(b) - taste(a));

    test("ranks every film in the order picked", () => {
        const S = engine.fresh();
        const picks = rankAll(S, ids, taste);
        assert.deepEqual(engine.placedIn(S, ids), truth);
        assert.ok(engine.isDone(S, ids));
        assert.ok(picks < 40 * 8, `took ${picks} picks`);
    });

    test("places films that come in later with the same question", () => {
        const S = engine.fresh();
        const first = ids.slice(0, 30);
        rankAll(S, first, taste);
        const picks = rankAll(S, ids, taste);
        assert.deepEqual(engine.placedIn(S, ids), truth);
        assert.ok(picks <= 10 * 7, `took ${picks} picks for 10 new films`);
    });

    test("one mode's ranking carries into another", () => {
        const S = engine.fresh();
        const some = ids.filter((id) => id % 2 === 0);
        rankAll(S, some, taste);
        assert.ok(engine.isDone(S, some));
        assert.ok(!engine.isDone(S, ids));
        rankAll(S, ids, taste);
        assert.deepEqual(engine.placedIn(S, ids), truth);
    });

    test("undo takes a pick back, beat and all", () => {
        const S = engine.fresh();
        engine.advance(S, ids, rng(3));
        const before = JSON.stringify({ placed: S.placed, duel: S.duel, beat: S.beat });
        const [a] = engine.currentPair(S);
        engine.answer(S, ids, a, rng(4));
        assert.equal(S.answered, 1);
        assert.ok(engine.undo(S));
        assert.equal(JSON.stringify({ placed: S.placed, duel: S.duel, beat: S.beat }), before);
        assert.equal(S.answered, 0);
        assert.ok(!engine.undo(S));
    });

    test("only the last few picks can be undone", () => {
        const S = engine.fresh();
        engine.advance(S, ids, rng());
        for (let i = 0; i < PICKER.maxUndo + 5; i++) engine.answer(S, ids, engine.currentPair(S)[0], rng(i));
        assert.equal(S.undo.length, PICKER.maxUndo);
    });

    test("a film moved by hand takes its new place; undo puts it back", () => {
        const S = engine.fresh();
        rankAll(S, ids, taste);
        const before = engine.placedIn(S, ids);
        assert.equal(engine.move(S, ids, before[5], 0), true);
        const after = engine.placedIn(S, ids);
        assert.equal(after[0], before[5]);
        assert.deepEqual(after.slice(1), before.filter((id) => id !== before[5]));
        assert.equal(engine.move(S, ids, after[0], 0), false, "already there");
        assert.equal(engine.move(S, ids, after[0], 999), true, "past the end goes last");
        assert.equal(engine.placedIn(S, ids).at(-1), before[5]);
        engine.undo(S);
        engine.undo(S);
        assert.deepEqual(engine.placedIn(S, ids), before);
        assert.throws(() => engine.move(S, ids, 1, 0));
    });

    test("moving one pool's film leaves other films where they were", () => {
        const S = engine.fresh();
        rankAll(S, ids, taste);
        const all = [...S.placed];
        const some = ids.filter((id) => id % 2 === 0);
        const pl = engine.placedIn(S, some);
        engine.move(S, some, pl.at(-1), 0);
        S.placed.forEach((id, i) => {
            if (!some.includes(id)) assert.equal(id, all[i]);
        });
        assert.equal(engine.placedIn(S, some)[0], pl.at(-1));
    });

    test("a move while a new film is being placed starts its placing over", () => {
        const S = engine.fresh();
        rankAll(S, ids.slice(0, 20), taste);
        engine.advance(S, ids);
        assert.ok(S.ins);
        const pl = engine.placedIn(S, ids);
        engine.move(S, ids, pl[3], 10);
        assert.equal(S.ins, null);
        engine.advance(S, ids);
        assert.ok(S.ins && S.ins.gallop, "asked again from the start");
        rankAll(S, ids, taste);
        assert.ok(engine.isDone(S, ids));
    });

    test("turns away a film that isn't being shown", () => {
        const S = engine.fresh();
        engine.advance(S, ids, rng());
        const other = ids.find((id) => !engine.currentPair(S).includes(id));
        assert.throws(() => engine.answer(S, ids, other));
    });

    test("drops a question whose films left the pool", () => {
        const S = engine.fresh();
        engine.advance(S, ids, rng());
        const pair = engine.currentPair(S);
        engine.settle(S, ids.filter((id) => id !== pair[0]));
        assert.deepEqual(engine.currentPair(S), []);
    });

    test("modes and minimum stars", () => {
        const films = [
            { tmdbId: 1726, rating: 4.5 },
            { tmdbId: 5, rating: 3 },
            { tmdbId: 6, rating: null },
        ];
        assert.equal(filmsInMode(films, "all").length, 3);
        assert.deepEqual(filmsInMode(films, "top", 4).map((f) => f.tmdbId), [1726]);
        assert.deepEqual(filmsInMode(films, "top", 3).map((f) => f.tmdbId), [1726, 5]);
        assert.deepEqual(filmsInMode(films, "mcu", null, new Set([1726, 99])).map((f) => f.tmdbId), [1726]);
        assert.deepEqual(filmsInMode(films, "mcu").map((f) => f.tmdbId), []);
        assert.equal(minStarsOf("3.5"), 3.5);
        assert.equal(minStarsOf(3.3), PICKER.defaultMinStars);
        assert.equal(minStarsOf(9), PICKER.defaultMinStars);
    });

    test("agreement is the share of pairs in the same order", () => {
        assert.equal(agreement([1, 2, 3], [1, 2, 3]), 100);
        assert.equal(agreement([1, 2, 3], [3, 2, 1]), 0);
        assert.equal(agreement([1, 2, 3], [2, 1, 3]), 67);
        assert.equal(agreement([1], [1]), null);
    });
});

const uri = process.env.MONGO_TEST_URI;
const dbName = uri ? new URL(uri).pathname.slice(1) : "";

describe("the server", { skip: !uri ? "set MONGO_TEST_URI to run these" : !dbName.endsWith("_test") ? "MONGO_TEST_URI's database must end in _test" : false }, () => {
    const mongoose = require("mongoose");
    let User;
    let FilmLog;
    let Review;
    let Follow;
    let Notification;
    let PickerRanking;
    let picker;
    let pickerMcu;
    let wallet;

    before(async () => {
        await mongoose.connect(uri);
        await mongoose.connection.dropDatabase();
        User = require("../models/userModel");
        FilmLog = require("../models/filmLogModel");
        Review = require("../models/reviewModel");
        Follow = require("../models/followModel");
        Notification = require("../models/notificationModel");
        PickerRanking = require("../models/pickerRankingModel");
        picker = require("../utils/picker");
        pickerMcu = require("../utils/pickerMcu");
        wallet = require("../utils/wallet");
        await PickerRanking.syncIndexes();
    });
    after(async () => {
        await mongoose.disconnect();
    });

    let count = 0;
    const member = async (extra = {}) => {
        count += 1;
        return User.create({ username: `picker${count}`, email: `picker${count}@test.invalid`, password: "x", wallet: { pp: 0, ppp: 0 }, ...extra });
    };
    // `n` films rated 1 to 5 (TMDB ids from `from`), and reviews of the
    // first `reviews` of them. MCU ids can be added with `mcu`.
    async function giveFilms(user, n, { from = 1, reviews = 0, mcu = [] } = {}) {
        const ids = [...Array.from({ length: n }, (_, i) => from + i), ...mcu];
        await FilmLog.insertMany(
            ids.map((tmdbId, i) => ({ user: user._id, tmdbId, title: `Film ${tmdbId}`, status: "completed", rating: (i % 10) / 2 + 0.5 }))
        );
        await Review.insertMany(
            ids.slice(0, reviews).map((tmdbId) => ({ user: user._id, tmdbId, filmTitle: `Film ${tmdbId}`, text: "Good." }))
        );
        return ids;
    }
    // No two films alike (1000003 is prime), so the same taste always
    // makes the same order.
    const taste = (id) => (id * 7919) % 1000003;
    async function playAll(user, mode, minStars, like = taste, first = null) {
        let view = first ?? (await picker.open(user._id, { mode, minStars }));
        while (view.question) {
            const [a, b] = view.question.pair;
            view = await picker.pick(user._id, { mode, minStars, rev: view.rev, pair: [a, b], winner: like(a) >= like(b) ? a : b });
        }
        return view;
    }

    test("films rated or reviewed are ranked; plan-to-watch never", async () => {
        const user = await member();
        await giveFilms(user, 5);
        await FilmLog.create({ user: user._id, tmdbId: 99, title: "Later", status: "plan_to_watch" });
        await Review.create({ user: user._id, tmdbId: 98, filmTitle: "No stars", text: "Hmm." });
        const films = await picker.filmsOf(user._id);
        assert.deepEqual(films.map((f) => f.tmdbId), [1, 2, 3, 4, 5, 98]);
        const summary = await picker.summaryOf(user._id);
        assert.equal(summary.films, 6);
        assert.equal(summary.stars[0.5], 5);
        assert.equal(summary.canCompare, false);
    });

    test("finishing Rank All with 100 films doubles daily PP and the PP cap", async () => {
        const user = await member();
        await giveFilms(user, 100, { from: 1000, reviews: 10 });
        assert.equal(await picker.ppBoostOf(user._id), 1);

        const view = await playAll(user, "all");
        assert.equal(view.done, true);
        assert.equal(view.ranking.length, 100);
        assert.deepEqual(view.ranking, [...view.ranking].sort((a, b) => taste(b) - taste(a)));
        assert.equal(view.bonus.active, true);
        assert.equal(await picker.ppBoostOf(user._id), 2);

        const paid = await wallet.payMember(user._id, "2026-12-13", { reviews: 10 });
        assert.equal(paid.credited, 20);
        await User.updateOne({ _id: user._id }, { $set: { "wallet.pp": 50 } });
        const capped = await wallet.payMember(user._id, "2026-12-14", { reviews: 10 });
        assert.equal(capped.credited, 10, "the cap is 60, not 30");

        // A new film to place doesn't take the bonus away; a reset does.
        await giveFilms(user, 1, { from: 5000 });
        assert.equal(await picker.ppBoostOf(user._id), 2);
        await picker.reset(user._id);
        assert.equal(await picker.ppBoostOf(user._id), 1);
    });

    test("fewer than 100 films, or Rank Top Movies, never earns the bonus", async () => {
        const small = await member();
        await giveFilms(small, 30, { from: 2000 });
        const done = await playAll(small, "all");
        assert.equal(done.done, true);
        assert.equal(done.bonus.active, false);
        assert.equal((await picker.summaryOf(small._id)).canCompare, true);

        const top = await member();
        await giveFilms(top, 100, { from: 3000 });
        const view = await playAll(top, "top", 0.5);
        assert.equal(view.done, true);
        assert.equal(await picker.ppBoostOf(top._id), 1);
        assert.equal((await picker.summaryOf(top._id)).canCompare, false);
    });

    test("Rank Top Movies only ranks films at the minimum stars or more", async () => {
        const user = await member();
        await giveFilms(user, 20, { from: 4000 });
        const view = await picker.open(user._id, { mode: "top", minStars: 4 });
        assert.ok(view.films.every((film) => film.rating >= 4));
        assert.equal(view.films.length, 6);
    });

    test("a pick for a pair no longer shown is turned away as STALE", async () => {
        const user = await member();
        await giveFilms(user, 10, { from: 6000 });
        const view = await picker.open(user._id, { mode: "all" });
        const [a, b] = view.question.pair;
        await picker.pick(user._id, { mode: "all", rev: view.rev, pair: [a, b], winner: a });
        await assert.rejects(picker.pick(user._id, { mode: "all", rev: view.rev, pair: [a, b], winner: b }), { code: "STALE" });
        await assert.rejects(picker.pick(user._id, { mode: "mcu", pair: [a, b], winner: b }), { code: "STALE" });
        const undone = await picker.undo(user._id, { mode: "all" });
        assert.equal(undone.answered, 0);
    });

    test("Rank MCU opens Compare, over the films both ranked", async () => {
        const mcu = [1726, 24428, 118340, 299534, 634649];
        const a = await member();
        const b = await member();
        const hidden = await member({ privacy: "private" });
        await giveFilms(a, 3, { from: 7000, mcu });
        await giveFilms(b, 3, { from: 7100, mcu: mcu.slice(0, 4) });
        await giveFilms(hidden, 3, { from: 7200, mcu });
        await assert.rejects(picker.comparable(a._id), { status: 403 });

        const done = await playAll(a, "mcu");
        assert.equal(done.result.finished, "mcu");
        await playAll(b, "mcu");
        await playAll(hidden, "mcu");

        const list = await picker.comparable(a._id);
        const names = list.map((row) => row.user.username);
        assert.ok(names.includes(b.username));
        assert.ok(!names.includes(hidden.username), "a private profile stays out");
        assert.equal(list.find((row) => row.user.username === b.username).shared, 4);

        const cmp = await picker.compare(a._id, b._id, "mcu");
        assert.equal(cmp.mine.length, 4);
        assert.deepEqual([...cmp.mine].sort(), [...cmp.theirs].sort());
        assert.equal(cmp.agreement, 100, "same taste, same order");
        assert.deepEqual(cmp.scopes, ["mcu"]);
        await assert.rejects(picker.compare(a._id, b._id, "all"), { status: 403 }, "neither finished Rank All");
        await assert.rejects(picker.compare(a._id, hidden._id), { status: 404 });

        await Follow.create([
            { follower: a._id, following: hidden._id },
            { follower: hidden._id, following: a._id },
        ]);
        await User.updateOne({ _id: hidden._id }, { $set: { privacy: "friends" } });
        assert.ok((await picker.comparable(a._id)).some((row) => row.user.username === hidden.username), "friends can see it");
    });

    test("admins change the MCU list; Rank MCU only ever has films the member rated or reviewed", async () => {
        const list = await pickerMcu.mcuFilms();
        assert.equal(list.length, 37);
        assert.equal(list[0].title, "Iron Man");

        const user = await member();
        await giveFilms(user, 2, { from: 8000, mcu: [1726, 24428] });
        // On the MCU list but not seen: never in their Rank MCU.
        let view = await picker.open(user._id, { mode: "mcu" });
        assert.deepEqual(view.films.map((f) => f.tmdbId).sort((a, b) => a - b), [1726, 24428]);

        const lookup = async (id) => ({ tmdbId: id, title: `Spin-off ${id}`, year: "2026", posterPath: "/p.jpg" });
        const added = await pickerMcu.addMcuFilm({ tmdbId: 8000, phase: 6 }, user._id, lookup);
        assert.ok(added.some((film) => film.tmdbId === 8000 && film.phase === 6 && film.title === "Spin-off 8000"));
        await assert.rejects(pickerMcu.addMcuFilm({ tmdbId: 8000 }, null, lookup), { status: 409 });
        await assert.rejects(pickerMcu.addMcuFilm({ tmdbId: 8001, phase: 42 }, null, lookup), { status: 400 });
        await assert.rejects(pickerMcu.addMcuFilm({ tmdbId: 8002 }, null, async () => null), { status: 404 });
        await pickerMcu.addMcuFilm({ tmdbId: 9999 }, null, lookup);

        view = await picker.open(user._id, { mode: "mcu" });
        assert.deepEqual(view.films.map((f) => f.tmdbId).sort((a, b) => a - b), [1726, 8000, 24428], "8000 is rated; 9999 isn't");
        assert.equal(view.films.find((f) => f.tmdbId === 8000).phase, 6);

        await pickerMcu.setMcuPhase(8000, null);
        await pickerMcu.removeMcuFilm(24428);
        await assert.rejects(pickerMcu.removeMcuFilm(24428), { status: 404 });
        view = await picker.open(user._id, { mode: "mcu" });
        assert.deepEqual(view.films.map((f) => f.tmdbId).sort((a, b) => a - b), [1726, 8000]);
        assert.equal(view.films.find((f) => f.tmdbId === 8000).phase, null);
        assert.equal((await pickerMcu.mcuFilms()).length, 38, "37, plus 2, less 1");
    });

    test("finishing a ranking tells friends once; it only shows to a friend who finished the same one", async () => {
        const friendship = (x, y) =>
            Follow.create([
                { follower: x._id, following: y._id },
                { follower: y._id, following: x._id },
            ]);
        const star = await member();
        const done = await member();
        const notYet = await member();
        const fan = await member();
        await friendship(star, done);
        await friendship(star, notYet);
        await Follow.create({ follower: fan._id, following: star._id });
        await giveFilms(star, 6, { from: 10000 });
        await giveFilms(done, 4, { from: 10002 });
        await giveFilms(notYet, 4, { from: 10002 });
        await playAll(done, "all");
        assert.equal(await Notification.countDocuments({ type: "pickerDone", actors: done._id, recipient: star._id }), 1, "star heard about done's");

        await playAll(star, "all");
        const sent = await Notification.find({ type: "pickerDone", actors: star._id }).lean();
        assert.deepEqual(sent.map((n) => String(n.recipient)).sort(), [String(done._id), String(notYet._id)].sort(), "friends only, not followers");
        assert.deepEqual({ ...sent[0].picker }, { scope: "all", films: 6 });

        const shown = async (viewer) => {
            const rows = await Notification.find({ type: "pickerDone", recipient: viewer._id, actors: star._id }).lean();
            return [...(await picker.noticeViews(rows, viewer._id)).values()][0];
        };
        const seen = await shown(done);
        assert.equal(seen.shown, "ranking");
        assert.equal(seen.top.length, 5);
        assert.equal((await shown(notYet)).shown, "locked");
        await assert.rejects(picker.compare(notYet._id, star._id, "all"), { status: 403 });
        assert.equal((await picker.compare(done._id, star._id, "all")).mine.length, 4);

        // Finishing again (more films, or after a reset) tells nobody again.
        await giveFilms(star, 1, { from: 10100 });
        await playAll(star, "all");
        await picker.reset(star._id);
        await playAll(star, "all");
        assert.equal(await Notification.countDocuments({ type: "pickerDone", actors: star._id }), 2);

        // A private profile tells nobody.
        const quiet = await member({ privacy: "private" });
        await friendship(quiet, done);
        await giveFilms(quiet, 3, { from: 10200 });
        await playAll(quiet, "all");
        assert.equal(await Notification.countDocuments({ type: "pickerDone", actors: quiet._id }), 0);
    });

    test("Rank Again starts a mode over; the last finished order counts until the new one is done, and friends keep one notification", async () => {
        const me = await member();
        const pal = await member();
        await Follow.create([
            { follower: me._id, following: pal._id },
            { follower: pal._id, following: me._id },
        ]);
        await giveFilms(me, 6, { from: 11000, mcu: [1726, 24428, 118340] });
        await giveFilms(pal, 6, { from: 11000 });
        await playAll(pal, "all");
        const first = await playAll(me, "all");
        const order = first.ranking;
        // The pal hasn't seen the MCU films, so Compare leaves them out.
        const shared = (list) => list.filter((id) => id >= 11000 && id < 11006);
        const notices = () => Notification.find({ type: "pickerDone", actors: me._id, recipient: pal._id, "picker.scope": "all" }).lean();
        assert.equal((await notices()).length, 1);

        // Nothing changed, and they can still start over.
        const again = await picker.rankAgain(me._id, { mode: "all" });
        assert.equal(again.again, true);
        assert.deepEqual(again.ranking, []);
        assert.ok(again.question);
        let summary = await picker.summaryOf(me._id);
        assert.equal(summary.progress.all.again, true);
        assert.equal(summary.progress.all.finished, true);
        assert.equal(summary.canCompare, true);
        assert.deepEqual((await picker.compare(pal._id, me._id, "all")).theirs, shared(order), "the old order counts meanwhile");

        // Other modes are their own rankings: Rank MCU isn't touched.
        await playAll(me, "mcu");
        assert.equal((await picker.summaryOf(me._id)).progress.all.placed, 0);

        // Finishing again, the other way round, replaces the old order. The
        // pal's notification is the same one, back at the top (its last
        // was over a day ago).
        await Notification.updateMany({ actors: me._id, "picker.scope": "all" }, { $set: { at: new Date(Date.now() - 2 * 86400000) } });
        const redone = await playAll(me, "all", null, (id) => -taste(id));
        assert.deepEqual(redone.ranking, [...order].reverse());
        assert.deepEqual((await picker.compare(pal._id, me._id, "all")).theirs, shared([...order].reverse()));
        const [notice] = await notices();
        assert.equal((await notices()).length, 1, "still one notification about Rank All");
        assert.ok(Date.now() - notice.at < 60000, "brought back to the top");
        summary = await picker.summaryOf(me._id);
        assert.equal(summary.progress.all.again, false);

        // Again within the day: still one, and not bumped.
        const at = notice.at;
        await picker.rankAgain(me._id, { mode: "all" });
        await playAll(me, "all");
        assert.equal((await notices()).length, 1);
        assert.equal((await notices())[0].at.getTime(), at.getTime());
    });

    test("moving a film by hand saves it, and a finished ranking's order follows for Compare", async () => {
        const me = await member();
        const pal = await member();
        await giveFilms(me, 6, { from: 13000 });
        await giveFilms(pal, 6, { from: 13000 });
        await playAll(pal, "all");
        const done = await playAll(me, "all");
        const last = done.ranking.at(-1);
        const moved = await picker.moveFilm(me._id, { mode: "all", rev: done.rev, id: last, to: 0 });
        assert.equal(moved.ranking[0], last);
        assert.deepEqual(moved.result.moved, { id: last, at: 1 });
        assert.equal(moved.done, true);
        assert.ok(moved.undo > 0, "undo can take it back");
        assert.equal((await picker.compare(pal._id, me._id, "all")).theirs[0], last, "Compare goes by the new order");
        await assert.rejects(picker.moveFilm(me._id, { mode: "all", rev: done.rev, id: last, to: 2 }), { code: "STALE" });
        await assert.rejects(picker.moveFilm(me._id, { mode: "all", rev: moved.rev, id: 99999, to: 0 }), { status: 400 });
        const undone = await picker.undo(me._id, { mode: "all", rev: moved.rev });
        assert.deepEqual(undone.ranking, done.ranking);
    });

    test("opening a mode twice at once doesn't trip over itself", async () => {
        const user = await member();
        await giveFilms(user, 8, { from: 12000, mcu: [1726, 24428, 118340] });
        for (const mode of ["mcu", "mcu", "all"]) {
            const views = await Promise.all([1, 2, 3].map(() => picker.open(user._id, { mode })));
            assert.ok(views.every((view) => view.question), mode);
        }
    });
});
