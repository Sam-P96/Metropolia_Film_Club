// Favourite Film Picker's Rank With Friends (utils/pickerFriends.js), and
// Compare's pairs (utils/picker.js comparable), against a real database.
//   MONGO_TEST_URI="mongodb://127.0.0.1:27017/kino_test" MONGO_URI= node --test tests/pickerFriends.test.js
const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");

const uri = process.env.MONGO_TEST_URI;
const dbName = uri ? new URL(uri).pathname.slice(1) : "";

describe("Rank With Friends", { skip: !uri ? "set MONGO_TEST_URI to run these" : !dbName.endsWith("_test") ? "MONGO_TEST_URI's database must end in _test" : false }, () => {
    const mongoose = require("mongoose");
    const { FRIENDS } = require("../../shared/picker/rules.js");
    let User;
    let FilmLog;
    let Review;
    let Follow;
    let Notification;
    let PickerGroup;
    let friends;
    let picker;

    before(async () => {
        await mongoose.connect(uri);
        await mongoose.connection.dropDatabase();
        User = require("../models/userModel");
        FilmLog = require("../models/filmLogModel");
        Review = require("../models/reviewModel");
        Follow = require("../models/followModel");
        Notification = require("../models/notificationModel");
        PickerGroup = require("../models/pickerGroupModel");
        friends = require("../utils/pickerFriends");
        picker = require("../utils/picker");
        await Promise.all([PickerGroup, Notification, Follow].map((model) => model.syncIndexes()));
        // TMDB, as far as these tests go: film n is "Film n", from 2000 + n.
        friends.deps.getMovies = async (ids) => ids.map((id) => (id === 404 ? null : { tmdbId: id, title: `Film ${id}`, year: String(2000 + (id % 25)), posterPath: `/p${id}.jpg` }));
    });
    after(async () => {
        await mongoose.disconnect();
    });

    let count = 0;
    const member = async (extra = {}) => {
        count += 1;
        return User.create({ username: `friend${count}`, email: `friend${count}@test.invalid`, password: "x", wallet: { pp: 0, ppp: 0 }, ...extra });
    };
    // They've rated `ids` (and reviewed the ones in `reviewed`).
    const rate = (user, ids, reviewed = []) =>
        Promise.all([
            FilmLog.insertMany(ids.map((tmdbId) => ({ user: user._id, tmdbId, title: `Film ${tmdbId}`, status: "completed", rating: 3 }))),
            Review.insertMany(reviewed.map((tmdbId) => ({ user: user._id, tmdbId, filmTitle: `Film ${tmdbId}`, text: "Good." }))),
        ]);
    // Ranks everything they're shown, liking `like` more (higher first).
    async function rankAll(groupId, user, like) {
        let view = await friends.openGroup(groupId, user._id);
        while (view.question) {
            const [a, b] = view.question.pair;
            view = await friends.pickInGroup(groupId, user._id, { rev: view.rev, pair: [a, b], winner: like(a) >= like(b) ? a : b });
        }
        return view;
    }
    const make = (owner, players, films = [1, 2, 3, 4, 5], title = "Pokemon Movie Rankings") =>
        friends.createGroup(owner._id, { title, films, players: players.map((user) => user._id) });

    test("New Ranking: a title, 2 to 20 films from TMDB, and players, who are invited and told", async () => {
        const [owner, a, b] = [await member(), await member(), await member()];
        const ok = { title: "Pokemon Movie Rankings", films: [1, 2, 3], players: [a._id] };
        const refused = async (body, pattern) => assert.rejects(friends.createGroup(owner._id, { ...ok, ...body }), (error) => error.status >= 400 && pattern.test(error.message));
        await refused({ title: "   " }, /title/);
        await refused({ title: "x".repeat(FRIENDS.maxTitle + 1) }, /60 characters/);
        await refused({ films: [1] }, /at least 2 films/);
        await refused({ films: Array.from({ length: 21 }, (_, i) => i + 1) }, /up to 20 films/);
        await refused({ films: [1, "two"] }, /from the search/);
        await refused({ players: [] }, /at least one player/);
        await refused({ players: [owner._id] }, /at least one player/, "not themselves");
        await refused({ players: [new mongoose.Types.ObjectId()] }, /doesn't exist/);
        await refused({ films: [1, 404] }, /TMDB has no film/);

        const view = await friends.createGroup(owner._id, { ...ok, title: "  Pokemon   Movie Rankings ", films: [3, 1, 2, 3], players: [a._id, b._id, a._id] });
        assert.equal(view.title, "Pokemon Movie Rankings");
        assert.deepEqual(view.films.map((film) => [film.tmdbId, film.title, film.year, film.posterPath]), [[3, "Film 3", 2003, "/p3.jpg"], [1, "Film 1", 2001, "/p1.jpg"], [2, "Film 2", 2002, "/p2.jpg"]], "in the order picked, once each");
        assert.deepEqual(view.players.map((player) => [player.user.username, player.status]), [[owner.username, "joined"], [a.username, "invited"], [b.username, "invited"]]);
        assert.equal(view.me.owner, true);

        const told = await Notification.find({ type: "pickerInvite", pickerGroup: view._id }).lean();
        assert.deepEqual(told.map((row) => String(row.recipient)).sort(), [String(a._id), String(b._id)].sort(), "every player but the one who made it");
        assert.ok(told.every((row) => String(row.actors[0]) === String(owner._id)));
        const shown = await friends.inviteViews(told, a._id);
        assert.deepEqual(
            (({ title, films, players, status }) => ({ title, films, players, status }))(shown.get(String(told.find((row) => String(row.recipient) === String(a._id))._id))),
            { title: "Pokemon Movie Rankings", films: 3, players: 3, status: "invited" }
        );
    });

    test("Add All Followers: everyone who follows them, A to Z", async () => {
        const [me, zed, amy, other] = [await member({ username: "zed-follows" }), await member({ username: "Zed" }), await member({ username: "amy" }), await member()];
        await Follow.create([{ follower: zed._id, following: me._id }, { follower: amy._id, following: me._id }, { follower: me._id, following: other._id }]);
        assert.deepEqual((await friends.followersOf(me._id)).users.map((user) => user.username), ["amy", "Zed"]);
    });

    test("accepting and declining; Current and Past Rankings; only players see a ranking", async () => {
        const [owner, a, b, stranger] = [await member(), await member(), await member(), await member()];
        const { _id } = await make(owner, [a, b]);
        await assert.rejects(friends.viewGroup(_id, stranger._id), { status: 404 });
        await assert.rejects(friends.openGroup(_id, a._id), { status: 403 }, "accept first");

        assert.deepEqual((await friends.groupsOf(a._id)).current.map((row) => [row.title, row.me.status]), [["Pokemon Movie Rankings", "invited"]], "an invitation is a current ranking");
        assert.equal((await friends.respond(_id, a._id, true)).me.status, "joined");
        assert.equal((await friends.respond(_id, b._id, false)).me.status, "declined");
        assert.deepEqual(await friends.groupsOf(b._id), { current: [], past: [] }, "declined: on neither list");
        await assert.rejects(friends.respond(_id, a._id, false), { status: 409 }, "joined: can't decline");
        await assert.rejects(friends.respond(_id, owner._id, false), { status: 409 });
        assert.equal((await friends.respond(_id, b._id, true)).me.status, "joined", "changed their mind");
        assert.deepEqual((await friends.viewGroup(_id, owner._id)).players.map((player) => player.status), ["joined", "joined", "joined"]);
    });

    test("Seen and Have not seen; only seen films are ranked, and a film reviewed later joins the ranking", async () => {
        const [owner, a] = [await member(), await member()];
        await rate(a, [1, 2], [3]);
        const { _id } = await make(owner, [a], [1, 2, 3, 4, 5]);
        await friends.respond(_id, a._id, true);

        const view = await friends.viewGroup(_id, a._id);
        assert.deepEqual(view.films.filter((film) => film.seen).map((film) => film.tmdbId), [1, 2, 3], "rated, or reviewed");
        assert.deepEqual(view.films.filter((film) => !film.seen).map((film) => film.tmdbId), [4, 5]);
        assert.deepEqual([view.me.seen, view.me.started, view.me.finished], [3, false, false]);

        const done = await rankAll(_id, a, (id) => id);
        assert.deepEqual(done.ranking, [3, 2, 1], "the films they've seen, and only those");
        assert.deepEqual([done.done, done.finished], [true, true]);
        assert.equal((await friends.groupsOf(a._id)).past.length, 1, "finished: a past ranking");

        await rate(a, [4]);
        const more = await friends.openGroup(_id, a._id);
        assert.equal(more.question.insert.id, 4, "the new film is slotted in");
        assert.equal(more.finished, true, "their finished order still counts meanwhile");
        const again = await rankAll(_id, a, (id) => id);
        assert.deepEqual(again.ranking, [4, 3, 2, 1]);
    });

    test("once finished: every pair of finished players, most alike first, with each one's order", async () => {
        const [owner, twin, opposite, slow] = [await member(), await member(), await member(), await member()];
        const films = [10, 11, 12, 13, 14];
        for (const user of [owner, twin, opposite, slow]) await rate(user, films);
        const { _id } = await make(owner, [twin, opposite, slow], films);
        for (const user of [twin, opposite, slow]) await friends.respond(_id, user._id, true);

        await rankAll(_id, owner, (id) => id);
        await rankAll(_id, twin, (id) => id);
        await rankAll(_id, opposite, (id) => -id);
        assert.equal((await friends.viewGroup(_id, slow._id)).pairs, null, "not until they've finished theirs");
        assert.equal((await friends.viewGroup(_id, slow._id)).rankings, null);

        const view = await friends.viewGroup(_id, owner._id);
        const name = new Map([owner, twin, opposite].map((user) => [String(user._id), user.username]));
        assert.deepEqual(
            view.pairs.map((pair) => [[name.get(pair.a), name.get(pair.b)].sort().join(" & "), pair.agreement, pair.shared]),
            [
                [[owner.username, twin.username].sort().join(" & "), 100, 5],
                [[opposite.username, owner.username].sort().join(" & "), 0, 5],
                [[opposite.username, twin.username].sort().join(" & "), 0, 5],
            ]
        );
        assert.deepEqual(view.rankings[String(opposite._id)], [10, 11, 12, 13, 14]);
        assert.deepEqual(view.rankings[String(owner._id)], [14, 13, 12, 11, 10]);
        assert.ok(!(String(slow._id) in view.rankings), "only finished players");
    });

    test("Rank Again starts over; the finished order counts until the new one's done. Another tab's pick: STALE", async () => {
        const [owner, a] = [await member(), await member()];
        await rate(owner, [20, 21, 22]);
        const { _id } = await make(owner, [a], [20, 21, 22]);
        await rankAll(_id, owner, (id) => id);
        const again = await friends.rankGroupAgain(_id, owner._id);
        assert.deepEqual([again.again, again.finished, again.ranking.length], [true, true, 0]);
        const pair = again.question.pair;
        // The lower id wins, as in the rest of this ranking.
        const winner = Math.min(...pair);
        await friends.pickInGroup(_id, owner._id, { rev: again.rev, pair, winner });
        await assert.rejects(friends.pickInGroup(_id, owner._id, { rev: again.rev, pair, winner }), (error) => error.code === "STALE");
        const done = await rankAll(_id, owner, (id) => -id);
        assert.deepEqual([done.ranking, done.again], [[20, 21, 22], false]);
        const group = await PickerGroup.findById(_id).lean();
        assert.deepEqual(group.players[0].finished, [20, 21, 22], "the new order took its place");
    });

    test("deleted 2 years after it was made: the database's TTL index, and nothing older shows meanwhile", async () => {
        const ttl = (await PickerGroup.collection.indexes()).find((index) => index.key.createdAt === 1 && index.expireAfterSeconds != null);
        assert.equal(ttl.expireAfterSeconds, 730 * 24 * 60 * 60);
        const [owner, a] = [await member(), await member()];
        const { _id } = await make(owner, [a]);
        await PickerGroup.collection.updateOne({ _id }, { $set: { createdAt: new Date(Date.now() - 731 * 24 * 60 * 60 * 1000) } });
        assert.deepEqual(await friends.groupsOf(a._id), { current: [], past: [] });
        await assert.rejects(friends.viewGroup(_id, owner._id), { status: 404 });
        const told = await Notification.find({ type: "pickerInvite", pickerGroup: _id }).lean();
        assert.equal((await friends.inviteViews(told, a._id)).size, 0, "its notification goes too");
    });

    test("account deletion: they leave every ranking, and one nobody's joined any more goes", async () => {
        const [owner, a, b] = [await member(), await member(), await member()];
        const kept = await make(owner, [a, b]);
        await friends.respond(kept._id, a._id, true);
        const lonely = await make(b, [owner]);
        await friends.forgetPickerFriends(b._id);
        assert.deepEqual((await PickerGroup.findById(kept._id).lean()).players.map((player) => String(player.user)), [String(owner._id), String(a._id)]);
        assert.equal(await PickerGroup.countDocuments({ _id: lonely._id }), 0, "only an invitation left in it");
    });

    test("deleting: the member who made it deletes it for everyone; anyone else leaves it, and their ranking leaves the pairs", async () => {
        const [owner, a, b] = [await member(), await member(), await member()];
        await Promise.all([rate(owner, [41, 42, 43]), rate(a, [41, 42, 43]), rate(b, [41, 42, 43])]);
        const left = await make(owner, [a, b], [41, 42, 43]);
        await friends.respond(left._id, a._id, true);
        await friends.respond(left._id, b._id, true);
        for (const user of [owner, a, b]) await rankAll(left._id, user, (id) => id);
        assert.equal((await friends.viewGroup(left._id, owner._id)).pairs.length, 3);

        assert.deepEqual(await friends.removeGroup(left._id, a._id), { deleted: false });
        await assert.rejects(friends.viewGroup(left._id, a._id), { status: 404 });
        assert.deepEqual(await friends.groupsOf(a._id), { current: [], past: [] });
        const after = await friends.viewGroup(left._id, b._id);
        assert.deepEqual([after.players.length, after.pairs.length], [2, 1], "only owner and b left to pair");
        assert.equal(await Notification.countDocuments({ type: "pickerInvite", pickerGroup: left._id, recipient: a._id }), 0, "their invitation goes");
        assert.equal(await Notification.countDocuments({ type: "pickerInvite", pickerGroup: left._id, recipient: b._id }), 1, "b's stays");

        const gone = await make(owner, [a, b], [41, 42, 43]);
        await friends.respond(gone._id, a._id, true);
        assert.deepEqual(await friends.removeGroup(gone._id, owner._id), { deleted: true });
        assert.equal(await PickerGroup.countDocuments({ _id: gone._id }), 0);
        assert.equal(await Notification.countDocuments({ type: "pickerInvite", pickerGroup: gone._id }), 0, "every invitation goes");
        await assert.rejects(friends.removeGroup(gone._id, a._id), { status: 404 });
        await assert.rejects(friends.removeGroup(left._id, (await member())._id), { status: 404 }, "not theirs to delete");
    });

    test("Compare's list: how alike each member's ranking is to theirs, for each ranking both finished", async () => {
        const [me, same, flipped] = [await member(), await member(), await member()];
        const films = [301, 302, 303, 304];
        for (const user of [me, same, flipped]) await rate(user, films);
        const finish = async (user, like) => {
            let view = await picker.open(user._id, { mode: "all" });
            while (view.question) {
                const [a, b] = view.question.pair;
                view = await picker.pick(user._id, { mode: "all", rev: view.rev, pair: [a, b], winner: like(a) >= like(b) ? a : b });
            }
        };
        await finish(me, (id) => id);
        await finish(same, (id) => id);
        await finish(flipped, (id) => -id);
        const rows = await picker.comparable(me._id);
        const of = (user) => rows.find((row) => row.user.username === user.username);
        assert.deepEqual([of(same).agreement, of(same).shared], [{ all: 100, mcu: null }, 4]);
        assert.deepEqual(of(flipped).agreement, { all: 0, mcu: null });
        assert.equal((await picker.compare(me._id, flipped._id, "all")).agreement, 0, "the same as Compare itself");
    });

    test("Compare's pairs: every two members they can see, themselves among them, most alike first; two others side by side", async () => {
        const [me, twin, rival, hidden, quiet] = [await member(), await member(), await member(), await member({ privacy: "private" }), await member()];
        const films = [311, 312, 313, 314];
        for (const user of [me, twin, rival, hidden, quiet]) await rate(user, films);
        const finish = async (user, like) => {
            let view = await picker.open(user._id, { mode: "all" });
            while (view.question) {
                const [a, b] = view.question.pair;
                view = await picker.pick(user._id, { mode: "all", rev: view.rev, pair: [a, b], winner: like(a) >= like(b) ? a : b });
            }
        };
        await finish(me, (id) => id);
        await finish(twin, (id) => id);
        await finish(rival, (id) => -id);
        await finish(hidden, (id) => id);

        const { pairs, users } = await picker.comparePairs(me._id, "all");
        const name = new Map([me, twin, rival, hidden, quiet].map((user) => [String(user._id), user.username]));
        const ours = pairs.filter((pair) => name.has(pair.a) && name.has(pair.b)).map((pair) => [[name.get(pair.a), name.get(pair.b)].sort().join(" & "), pair.agreement, pair.shared]);
        const both = (x, y) => [x.username, y.username].sort().join(" & ");
        assert.deepEqual(ours[0], [both(me, twin), 100, 4], "theirs with twin, most alike");
        assert.deepEqual(ours.slice(1).sort(), [[both(me, rival), 0, 4], [both(twin, rival), 0, 4]].sort(), "and two other members' pair");
        assert.equal(users[0].username, me.username, "themselves first");
        assert.ok(!users.some((user) => user.username === hidden.username || user.username === quiet.username), "not a private profile, nor a ranking that isn't finished");
        const at = (x, y) => pairs.findIndex((pair) => [pair.a, pair.b].sort().join() === [String(x._id), String(y._id)].sort().join());
        assert.ok(at(me, twin) < at(twin, rival), "most alike first, whoever's in it");

        const side = await picker.compareOthers(me._id, twin._id, rival._id, "all");
        assert.deepEqual([side.me.username, side.them.username, side.agreement, side.mine.length, side.films.length], [twin.username, rival.username, 0, 4, 4]);
        assert.equal(side.agreement, pairs[at(twin, rival)].agreement, "the same as the list");
        await assert.rejects(picker.compareOthers(me._id, twin._id, hidden._id, "all"), { status: 404 });
        await assert.rejects(picker.compareOthers(me._id, twin._id, quiet._id, "all"), { status: 404 });
        await assert.rejects(picker.compareOthers(me._id, twin._id, twin._id, "all"), { status: 404 });
        await assert.rejects(picker.compareOthers(quiet._id, me._id, twin._id, "all"), { status: 403 });
        await assert.rejects(picker.compareOthers(me._id, twin._id, rival._id, "mcu"), { status: 403 });
        assert.deepEqual((await picker.comparePairs(me._id, "mcu")).pairs, [], "no Rank MCU of their own: no pairs for it");
    });
});
