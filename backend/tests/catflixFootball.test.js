// Catflix No Chill's Football Mode: the match itself (public/pet-forge/
// football-engine.js) on its own first, then the server's side
// (utils/catflix/football.js) through the real API, against a real MongoDB:
// it only plays while someone's watching, every goal pays the team that
// scored 1% of their daily PP for each member watching, and each member has
// one notification that grows with every goal. Then Soccer Spells: bought
// in the shop, worn by a pet in place of its room's spell, and the only
// spells house cats have. Then watching: an invite for everyone else, and
// a free pack for watching 3 days in a row, once a week.
//
// From backend/, with a MongoDB running:
//   PowerShell:  $env:MONGO_TEST_URI="mongodb://127.0.0.1:27017/kino_test"; npm test
//   bash:        MONGO_TEST_URI=mongodb://127.0.0.1:27017/kino_test npm test
// The database is wiped first, so its name has to end in "_test".
const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");

process.env.SECRET ??= "catflix-football-test-secret";
const engine = require("../public/pet-forge/football-engine.js");
const { CATFLIX } = require("../../shared/catflix/rules.js");

const STYLES = ["scifi", "cute", "punk", "gothic", "cozy"];
const SOCCER = ["shadowClone", "kiWave", "impactCharge", "waterPrison"];
const F = engine.FIELD;
const styles = (m) => Array.from({ length: 10 }, (_, i) => STYLES[(i * 3 + m) % 5]);

// A match in play with every cat but `free` stunned for good, so a test
// can set a moment up and see what one cat does.
function moment({ free, style = {}, at = {}, ball = -1, map = "stadium" }) {
    const s = engine.newMatch({ seed: 42, map, styles: Array.from({ length: 10 }, (_, i) => style[i] ?? null) });
    s.phase = "play";
    for (const c of s.cats) {
        c.stun = free.includes(c.i) ? 0 : 100000;
        c.spellCd = style[c.i] ? 0 : 100000;
        c.vx = c.vy = 0;
        if (at[c.i]) [c.x, c.y] = at[c.i];
    }
    if (ball >= 0) {
        s.ball.owner = ball;
        s.ball.last = ball;
    }
    return s;
}
const until = (s, ticks, done) => {
    for (let i = 0; i < ticks; i++) {
        const events = engine.step(s);
        const hit = events.find(done);
        if (hit) return hit;
    }
    return null;
};

describe("Football Mode's match (no database)", () => {
    test("the same seed is the same match, also carried on from its JSON (what the server sends)", () => {
        const a = engine.newMatch({ seed: 7, map: "space", styles: styles(0) });
        const b = engine.newMatch({ seed: 7, map: "space", styles: styles(0) });
        engine.play(a, 3000);
        engine.play(b, 1234);
        const c = JSON.parse(JSON.stringify(b));
        engine.play(c, 3000 - 1234);
        assert.deepEqual(c, a);
    });

    test("five minutes of play, then the final whistle; goals add up to the score; nobody leaves the pitch", () => {
        let goals = 0;
        for (let m = 0; m < 6; m++) {
            const s = engine.newMatch({ seed: 100 + m, map: Object.keys(engine.MAPS)[m % 3], styles: styles(m) });
            const events = [];
            while (s.phase !== "over") {
                events.push(...engine.step(s));
                for (const c of s.cats) if (!c.out) assert.ok(c.x >= F.x0 && c.x <= F.x1 && c.y >= F.y0 && c.y <= F.y1, "on the pitch");
                assert.ok(s.tick < engine.MATCH_TICKS + engine.sec(10), "it ends");
            }
            const scored = events.filter((e) => e.k === "goal");
            assert.deepEqual(s.score, [0, 1].map((team) => scored.filter((e) => e.team === team).length));
            assert.equal(events.at(-1).k, "whistle");
            assert.ok(s.tick >= engine.MATCH_TICKS);
            goals += scored.length;
        }
        assert.ok(goals >= 12 && goals <= 80, `goals happen, but not every few seconds (${goals} in 6 matches)`);
    });

    test("cats pass, back-heel, dash, steal, jump over the ball and the keepers save", () => {
        const seen = new Set();
        for (let m = 0; m < 4; m++) {
            const s = engine.newMatch({ seed: 300 + m, map: "stadium", styles: styles(m) });
            for (const e of engine.play(s, engine.MATCH_TICKS)) seen.add(e.k === "kick" ? e.kind : e.k);
        }
        for (const kind of ["pass", "backheel", "shot", "dash", "steal", "jump", "save", "phase", "intercept"]) assert.ok(seen.has(kind), kind);
    });

    test("a keeper lets about half the shots it reaches go straight through it", () => {
        let phased = 0;
        let saved = 0;
        for (let m = 0; m < 30; m++) {
            const s = engine.newMatch({ seed: 900 + m, map: "stadium", styles: styles(m) });
            for (const e of engine.play(s, engine.MATCH_TICKS)) {
                if (e.k === "phase") phased++;
                if (e.k === "save") saved++;
            }
        }
        const share = phased / (phased + saved);
        assert.ok(share > 0.38 && share < 0.62, `${phased} through, ${saved} saved`);
    });

    test("Sci-fi: lightning stuns every other cat near it for 3 s, and the ball comes loose", () => {
        const s = moment({ free: [3], style: { 3: "scifi" }, at: { 3: [1500, 800], 8: [1600, 800], 4: [1450, 820], 9: [2500, 800] }, ball: 8 });
        s.cats[8].stun = 0;
        const bolt = until(s, 1, (e) => e.k === "bolt");
        assert.ok(bolt, "it cast");
        assert.deepEqual([...bolt.hit].sort(), [4, 8], "the other team's cat and its own teammate, not the one far away");
        assert.equal(s.cats[8].stun, engine.sec(3));
        assert.equal(s.cats[9].stun > engine.sec(3), true, "far away: still as it was");
        assert.equal(s.ball.owner, -1, "knocked loose");
        assert.equal(engine.SPELLS.cooldown, engine.sec(15));
        assert.equal(s.cats[3].spellCd, engine.SPELLS.cooldown, "then 15 s before the next");
    });

    test("Cute: a charmed cat's next kick goes the opposite way", () => {
        // Cat 8 attacks the left goal (x0), the ball at its feet; the cute cat near it.
        const s = moment({ free: [3, 8], style: { 3: "cute" }, at: { 3: [700, 760], 8: [520, 830] }, ball: 8 });
        const charm = until(s, 1, (e) => e.k === "charm");
        assert.equal(charm?.b, 8);
        assert.equal(s.cats[3].spellCd, engine.sec(20), "Charm waits 20 s, not the 15 s other room spells do");
        s.cats[3].stun = 100000; // out of the way now
        const kicked = until(s, 400, (e) => e.k === "kick" && e.a === 8);
        assert.ok(kicked?.charmed, "the kick was the charmed one");
        assert.ok(s.ball.vx > 0, "away from the goal it wanted");
        assert.equal(s.cats[8].charm, 0, "only once");
    });

    test("Punk: a fire dash stuns who it hits for 5 s, takes the ball, and its fire can't be crossed", () => {
        const s = moment({ free: [3], style: { 3: "punk" }, at: { 3: [1300, 800], 8: [1750, 800] }, ball: 8 });
        s.cats[8].stun = 0;
        s.cats[8].stumble = 100000; // stands still, ball and all
        const burn = until(s, 40, (e) => e.k === "burn");
        assert.equal(burn?.b, 8);
        assert.equal(s.cats[8].stun, engine.sec(5));
        assert.equal(s.ball.owner, 3, "the punk cat has it");
        assert.ok(s.fires.length > 3, "a trail of fire behind it");
        // Nobody crosses it, whatever they're doing, as long as it burns.
        const cross = (ax, ay, bx, by, cx, cy, dx, dy) => {
            const d1 = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax), d2 = (bx - ax) * (dy - ay) - (by - ay) * (dx - ax);
            const d3 = (dx - cx) * (ay - cy) - (dy - cy) * (ax - cx), d4 = (dx - cx) * (by - cy) - (dy - cy) * (bx - cx);
            return d1 * d2 < 0 && d3 * d4 < 0;
        };
        const g = engine.newMatch({ seed: 5, map: "stadium", styles: Array(10).fill("punk") });
        let burned = 0;
        while (g.phase !== "over") {
            const was = g.cats.map((c) => [c.x, c.y]);
            const fires = g.fires.map((f) => ({ ...f }));
            const events = engine.step(g);
            if (events.some((e) => e.k === "portal" || e.k === "whistle")) continue;
            for (const c of g.cats) for (const f of fires) if (f.by !== c.i && f.t > 1) assert.ok(!cross(was[c.i][0], was[c.i][1], c.x, c.y, f.x0, f.y0, f.x1, f.y1), `cat ${c.i} crossed fire`);
            burned += events.filter((e) => e.k === "burn").length;
        }
        assert.ok(burned > 0, "there was fire");
    });

    test("Gothic: through a shadow portal the way it's going, and the cats near it run off scared for 2 s", () => {
        const s = moment({ free: [3, 8], style: { 3: "gothic" }, at: { 3: [1400, 800], 8: [1520, 800] }, ball: 3 });
        const portal = until(s, 1, (e) => e.k === "portal");
        assert.ok(portal, "it cast");
        assert.ok(portal.x1 - portal.x0 > 300, "a long way towards the goal it attacks");
        assert.equal(s.ball.owner, 3, "the ball went with it");
        assert.equal(s.cats[8].scared, engine.sec(2));
        const before = Math.abs(s.cats[8].x - portal.x0);
        engine.step(s);
        assert.ok(Math.abs(s.cats[8].x - portal.x0) > before, "running from the portal");
    });

    test("Cozy: a brawl keeps both cats busy for 3 s, and the ball comes loose", () => {
        const s = moment({ free: [3, 8], style: { 3: "cozy" }, at: { 3: [1500, 800], 8: [1580, 800] }, ball: 8 });
        const fight = until(s, 1, (e) => e.k === "fight");
        assert.deepEqual([fight?.a, fight?.b], [3, 8]);
        assert.equal(s.cats[3].fight, engine.sec(3));
        assert.equal(s.cats[8].fight, engine.sec(3));
        assert.equal(s.ball.owner, -1);
        const [x, y] = [s.cats[8].x, s.cats[8].y];
        engine.play(s, engine.sec(2));
        assert.deepEqual([s.cats[8].x, s.cats[8].y], [x, y], "busy fighting: going nowhere");
    });

    test("Shadow Clone: a copy of the cat for 20 s, playing on its own; two at once at most; its goal is the cat's", () => {
        // Three cats with it, near the ball.
        const s = moment({ free: [2, 3, 4], style: { 2: "shadowClone", 3: "shadowClone", 4: "shadowClone" }, at: { 2: [1400, 700], 3: [1450, 850], 4: [1500, 950] } });
        const events = engine.step(s);
        const clones = events.filter((e) => e.k === "clone");
        assert.equal(clones.length, 2, "only two at once");
        const waiting = [2, 3, 4].find((i) => !clones.some((e) => e.a === i));
        assert.equal(s.cats[waiting].spellCd, 0, "the third waits its turn");
        const clone = s.cats[clones[0].b];
        assert.equal(clone.out, false);
        assert.equal(clone.team, 0);
        assert.equal(clone.of, clones[0].a);
        assert.equal(clone.life, engine.SPELLS.shadowClone.lasts - 1);
        assert.equal(s.cats[clones[0].a].spellCd, engine.SPELLS.shadowClone.cooldown, "then 30 s before the next");
        // A cat of its own: it goes its own way, not the way its cat goes.
        const at = [clone.x, clone.y];
        engine.play(s, engine.sec(1));
        assert.notDeepEqual([clone.x, clone.y], at, "it moves");
        assert.notDeepEqual([clone.x - s.cats[clone.of].x, clone.y - s.cats[clone.of].y], [at[0] - s.cats[clone.of].x, at[1] - s.cats[clone.of].y]);
        // Its time up, it's gone, and the third gets its turn. (Everyone still meanwhile: no goal, which would end it early.)
        for (const c of s.cats) c.stumble = 100000;
        assert.equal(engine.SPELLS.shadowClone.lasts, engine.sec(20));
        const gone = until(s, engine.sec(20), (e) => e.k === "unclone");
        assert.equal(gone?.a, clones[0].b, "gone after 20 s");
        assert.equal(s.cats[gone.a].out, true);
        s.cats[waiting].stumble = 0;
        Object.assign(s.ball, { x: s.cats[waiting].x + 60, y: s.cats[waiting].y, vx: 0, vy: 0, z: 0, owner: -1 }); // the game near it
        const third = until(s, 2, (e) => e.k === "clone" && e.a === waiting);
        assert.ok(third, "the cat that waited casts it now");
        // A clone's goal goes to the cat it's a copy of.
        const g = moment({ free: [3], style: { 3: "shadowClone" }, at: { 3: [1500, 800] } });
        until(g, 1, (e) => e.k === "clone");
        Object.assign(g.ball, { x: F.x1 - 40, y: F.mid, vx: 1200, vy: 0, owner: -1, last: 10, passTo: -1 });
        const goal = until(g, 5, (e) => e.k === "goal");
        assert.deepEqual([goal?.a, goal?.clone, goal?.team], [3, true, 0]);
    });

    test("Shadow Clone: the cat and its copy each get one Brawl, to start when they like, so two in all", () => {
        const s = moment({ free: [3], style: { 3: "shadowClone" }, at: { 3: [1500, 800] } });
        const made = until(s, 1, (e) => e.k === "clone");
        const clone = s.cats[made.b];
        assert.deepEqual([s.cats[3].brawls, clone.brawls], [1, 1], "one each");
        [clone.x, clone.y] = [1500, 1300];
        // One of theirs on the ball next to the cat: a Brawl, though the spell's 30 s wait has only just begun.
        const near = (foe, to) => {
            Object.assign(s.cats[foe], { stun: 0, x: to.x + 60, y: to.y });
            Object.assign(s.ball, { owner: foe, last: foe, x: to.x + 60, y: to.y, vx: 0, vy: 0, z: 0 });
            return until(s, 2, (e) => e.k === "fight");
        };
        let fight = near(8, s.cats[3]);
        assert.deepEqual([fight?.a, fight?.b], [3, 8], "the cat's");
        assert.equal(s.cats[3].fight, engine.SPELLS.cozy.fight);
        assert.equal(s.cats[3].brawls, 0);
        fight = near(7, clone);
        assert.deepEqual([fight?.a, fight?.b], [clone.i, 7], "and its copy's");
        assert.equal(clone.brawls, 0);
        // Both used: no more till it's cast again.
        engine.play(s, engine.sec(3.5));
        assert.equal(near(9, s.cats[3]), null, "not the cat");
        assert.equal(near(6, clone), null, "nor its copy");
        assert.equal(clone.out, false, "still on the pitch");
    });

    test("Ki Wave: an orb of light where most of the other team are; every one of them it lands on is stunned for 5 s", () => {
        const s = moment({ free: [3, 4, 7, 8], style: { 3: "kiWave" }, at: { 3: [1200, 800], 7: [1650, 800], 8: [1700, 870], 4: [1690, 760], 9: [2400, 800] } });
        const cast = until(s, 1, (e) => e.k === "kiwave");
        assert.ok(cast, "it cast");
        for (const i of [4, 7, 8]) s.cats[i].stumble = 100000; // they stand where they are
        assert.equal(s.cats[3].spellCd, engine.SPELLS.kiWave.cooldown, "then 15 s before the next");
        const boom = until(s, engine.sec(2), (e) => e.k === "boom");
        assert.ok(boom, "it landed");
        assert.deepEqual([...boom.hit].sort(), [7, 8], "the other team's cats there, not its own teammate");
        assert.equal(engine.SPELLS.kiWave.stun, engine.sec(5));
        assert.equal(s.cats[7].stun, engine.SPELLS.kiWave.stun);
        assert.equal(s.cats[4].stun, 0);
    });

    test("Impact Charge: a golden dash takes the ball and knocks its cat flying to the edge, and whoever of its team it flies into, stunned there for 2 s", () => {
        // Cat 8 has the ball; its teammate 9 is behind it, and cat 4 (the charging cat's own team) beside the way.
        const s = moment({ free: [3], style: { 3: "impactCharge" }, at: { 3: [1300, 800], 8: [1600, 800], 9: [1900, 800], 4: [2200, 900] }, ball: 8 });
        for (const i of [8, 9]) {
            s.cats[i].stun = 0;
            s.cats[i].stumble = 100000; // stands still (cat 8 with the ball)
        }
        const charge = until(s, 1, (e) => e.k === "charge");
        assert.deepEqual([charge?.a, charge?.b], [3, 8]);
        assert.ok(s.cats[3].gold > 0, "in its golden aura");
        const impact = until(s, engine.sec(1), (e) => e.k === "impact");
        assert.ok(impact?.steal);
        assert.equal(s.ball.owner, 3, "the ball's the charging cat's");
        assert.ok(s.cats[8].fly > 0, "flying");
        const chain = until(s, engine.sec(1), (e) => e.k === "chain");
        assert.deepEqual([chain?.a, chain?.b], [8, 9], "it flew into its teammate, who flies too");
        const lie = engine.SPELLS.impactCharge.stun;
        assert.equal(lie, engine.sec(2));
        const landed = {};
        until(s, engine.sec(3), (e) => {
            if (e.k === "land") landed[e.a] = s.cats[e.a].stun;
            return landed[8] !== undefined && landed[9] !== undefined;
        });
        assert.deepEqual([landed[8], landed[9]], [lie, lie], "each stunned for 2 s as it lands");
        for (const i of [8, 9]) {
            assert.equal(s.cats[i].fly, 0, "landed");
            assert.equal(s.cats[i].x, F.x1 - 20, "at the edge, straight on the way it was knocked");
            assert.equal(s.cats[i].y, 800);
        }
        assert.deepEqual([s.cats[4].x, s.cats[4].y, s.cats[4].fly], [2200, 900, 0], "the charging cat's teammate: left alone");
        assert.equal(s.cats[3].spellCd > engine.SPELLS.impactCharge.cooldown - engine.sec(5), true, "10 s before the next");
        // There they lie, stunned (free to go after that: nothing else holds them).
        s.cats[3].stun = 100000;
        for (const i of [8, 9]) {
            s.cats[i].stumble = 0;
            assert.ok(s.cats[i].stun > 0 && s.cats[i].stun <= lie, `still stunned (${s.cats[i].stun} ticks left)`);
        }
        until(s, Math.min(s.cats[8].stun, s.cats[9].stun) - 1, () => false);
        for (const i of [8, 9]) {
            assert.ok(s.cats[i].stun > 0, "still stunned");
            assert.equal(s.cats[i].x, F.x1 - 20, "still at the edge");
        }
        until(s, engine.sec(0.5), () => false);
        for (const i of [8, 9]) assert.equal(s.cats[i].stun, 0, "after 2 s, free");
    });

    test("Water Prison: a bubble traps a cat of the other team for 10 s, and the ball comes loose", () => {
        const s = moment({ free: [3, 8], style: { 3: "waterPrison" }, at: { 3: [1300, 800], 8: [1750, 800] }, ball: 8 });
        const shot = until(s, 1, (e) => e.k === "bubble");
        assert.deepEqual([shot?.a, shot?.b], [3, 8]);
        assert.equal(s.cats[3].spellCd, engine.SPELLS.waterPrison.cooldown, "then 25 s before the next");
        assert.deepEqual([engine.SPELLS.waterPrison.cooldown, engine.SPELLS.waterPrison.lasts], [engine.sec(25), engine.sec(10)]);
        const trap = until(s, engine.sec(2), (e) => e.k === "trap");
        assert.equal(trap?.b, 8);
        assert.equal(s.cats[8].bubble, engine.SPELLS.waterPrison.lasts);
        assert.notEqual(s.ball.owner, 8, "the ball came loose");
        s.cats[3].stumble = 100000; // no goal (which would end it early) while it waits
        const [x, y] = [s.cats[8].x, s.cats[8].y];
        engine.play(s, engine.sec(9.5));
        assert.deepEqual([s.cats[8].x, s.cats[8].y], [x, y], "trapped: going nowhere");
        const pop = until(s, engine.sec(1), (e) => e.k === "pop");
        assert.equal(pop?.a, 8, "out again after 10 s");
    });
});

const uri = process.env.MONGO_TEST_URI;
const dbName = uri ? new URL(uri).pathname.slice(1) : "";

describe("Football Mode on the server", { skip: !uri ? "set MONGO_TEST_URI to run these" : !dbName.endsWith("_test") ? "MONGO_TEST_URI's database must end in _test" : false }, () => {
    const mongoose = require("mongoose");
    const express = require("express");
    const jwt = require("jsonwebtoken");
    let base;
    let server;
    let User;
    let CatflixPet;
    let CatflixFootball;
    let Notification;
    let WalletTx;
    let football;
    const tokens = new Map();
    const members = [];

    before(async () => {
        await mongoose.connect(uri);
        await mongoose.connection.dropDatabase();
        User = require("../models/userModel");
        CatflixPet = require("../models/catflixPetModel");
        CatflixFootball = require("../models/catflixFootballModel");
        Notification = require("../models/notificationModel");
        WalletTx = require("../models/walletTxModel");
        football = require("../utils/catflix/football");
        await Promise.all([User, CatflixPet, CatflixFootball, Notification, require("../models/petFormModel"), require("../models/catflixPlayerModel")].map((model) => model.syncIndexes()));
        await require("../models/petBaseFormModel").create({ _id: "catbase1", name: "Cat", anims: {}, fur: [] });
        const PetForm = require("../models/petFormModel");
        for (const id of ["common1", "common2", "common3"]) await PetForm.create({ _id: id, name: id, baseFormId: "catbase1", rarity: "common" });

        const app = express();
        app.use(express.json());
        app.use("/api/catflix", require("../routes/catflixRouter"));
        app.use("/api/feed", require("../routes/feedRouter"));
        app.use((error, req, res, next) => {
            console.error(error);
            res.status(500).json({ error: "Something went wrong" });
        });
        server = app.listen(0);
        base = `http://127.0.0.1:${server.address().port}/api/catflix`;

        // Six members with cats (the other four are house cats), with 250
        // reviews each (2.5 P-PP a goal, so 3), but the last with none.
        const Review = require("../models/reviewModel");
        for (let n = 1; n <= 6; n++) {
            const user = await User.create({ username: `striker${n}`, email: `st${n}@test.invalid`, password: "x", wallet: { pp: 0, ppp: 0 } });
            tokens.set(String(user._id), jwt.sign({ _id: user._id }, process.env.SECRET));
            await call(user, "POST", "/egg/hatch", { name: `Paws ${n}` });
            if (n < 6) await Review.collection.insertMany(Array.from({ length: 250 }, (_, i) => ({ user: user._id, tmdbId: i + 1 })));
            members.push(user);
        }
    });

    after(async () => {
        server?.close();
        await mongoose.disconnect();
    });

    async function call(user, method, path, body) {
        const response = await fetch(base + path, {
            method,
            headers: { Authorization: `Bearer ${tokens.get(String(user._id))}`, "Content-Type": "application/json" },
            body: body === undefined ? undefined : JSON.stringify(body),
        });
        return { status: response.status, body: await response.json().catch(() => null) };
    }
    const live = () => CatflixFootball.findOne({ slot: football.LIVE }).lean();

    test("opening the tab starts a match: every member's cat with its room's spell, house cats with Soccer Spells to make ten", async () => {
        const { status, body } = await call(members[0], "GET", "/football");
        assert.equal(status, 200);
        const { match } = body;
        assert.equal(match.cats.length, 10);
        assert.equal(match.cats.filter((cat) => cat.owner).length, 6);
        assert.equal(match.cats.filter((cat) => cat.mine).length, 1, "theirs is marked");
        assert.ok(match.cats.every((cat) => (cat.owner ? STYLES : SOCCER).includes(cat.style)));
        assert.ok(Object.keys(engine.MAPS).includes(match.map));
        assert.equal(match.state.tick, 0);
        assert.equal(match.status, "playing");
    });

    test("it only plays while someone's watching, and never twice over for two looks at once", async () => {
        const start = (await live()).clockAt.getTime();
        const at = (ms) => new Date(start + ms);
        let m = (await football.watch(members[0]._id, { now: at(3000) })).match;
        assert.equal(m.state.tick, 60, "3 s watched: 3 s played");
        m = (await football.watch(members[1]._id, { now: at(4000) })).match;
        assert.equal(m.state.tick, 80);
        // Nobody for a minute: it stood still.
        m = (await football.watch(members[0]._id, { now: at(64000) })).match;
        assert.equal(m.state.tick, 80, "no time passed in the match");
        // Two looks at the same moment (two servers): played once.
        const both = await Promise.all([football.watch(members[0]._id, { now: at(66000) }), football.watch(members[1]._id, { now: at(66000) })]);
        assert.deepEqual(both.map((r) => r.match.state.tick), [120, 120]);
        assert.equal((await live()).state.tick, 120);
    });

    test("a goal pays everyone on the team that scored 1% of their daily PP, as P-PP, watching or not", async () => {
        const match = await live();
        let now = match.clockAt.getTime();
        let first = null;
        for (let look = 0; look < 400 && !first; look++) {
            now += 1000;
            const m = (await football.watch(members[0]._id, { now: new Date(now) })).match;
            first = m.goals[0] ?? null;
        }
        assert.ok(first, "a goal within the first few minutes");
        const scored = (await live()).cats.slice(first.team * 5, first.team * 5 + 5);
        const conceded = (await live()).cats.slice((1 - first.team) * 5, (1 - first.team) * 5 + 5);
        for (const cat of scored.filter((c) => c.owner)) {
            const reviews = members.findIndex((u) => String(u._id) === String(cat.owner)) < 5 ? 250 : 0;
            // 1% of their daily PP for each member watching it go in.
            const ours = (await live()).goals.filter((g) => g.team === first.team);
            assert.ok(ours.every((g) => g.watching >= 1), "how many were watching, kept with each goal");
            const want = ours.reduce((sum, g) => sum + Math.ceil(reviews * CATFLIX.football.goalShare * g.watching), 0);
            const user = await User.findById(cat.owner).lean();
            const goals = ours.length;
            assert.equal(user.wallet.ppp, want, `${cat.name}: ${want} P-PP from ${goals} goals`);
            assert.equal(await WalletTx.countDocuments({ user: cat.owner, reason: "catflixGoal" }), want ? goals : 0);
            const notes = await Notification.find({ recipient: cat.owner, type: "footballGoal" }).lean();
            assert.equal(notes.length, 1, "one notification");
            assert.equal(notes[0].amount, want);
            assert.equal(notes[0].catflix.petName, cat.name);
        }
        for (const cat of conceded.filter((c) => c.owner)) {
            const goals = (await live()).goals.filter((g) => g.team !== first.team).length;
            if (goals === 0) assert.equal(await Notification.countDocuments({ recipient: cat.owner, type: "footballGoal" }), 0, "the other team: nothing");
        }
    });

    test("one notification each, growing with every goal, back on top (and their phone) at most once an hour", async () => {
        const match = await live();
        const team = match.cats.findIndex((cat) => cat.owner && String(cat.owner) === String(members[0]._id)) < 5 ? 0 : 1;
        await Notification.deleteMany({ recipient: members[0]._id });
        const t0 = Date.now();
        const goal = (score) => ({ k: "goal", team, a: team * 5 + 3, own: false, score });
        await football.payGoal(match, goal([1, 0]), new Date(t0));
        await football.payGoal(match, goal([2, 0]), new Date(t0 + 20 * 60 * 1000));
        let notes = await Notification.find({ recipient: members[0]._id, type: "footballGoal" }).lean();
        assert.equal(notes.length, 1);
        assert.equal(notes[0].amount, 6, "3 + 3");
        assert.equal(notes[0].football.goals, 2);
        assert.equal(notes[0].football.last, 3);
        assert.equal(notes[0].at.getTime(), t0, "20 minutes on: grown, but not back on top");
        assert.equal(notes[0].football.lastAt.getTime(), t0 + 20 * 60 * 1000);
        await football.payGoal(match, goal([3, 0]), new Date(t0 + 61 * 60 * 1000));
        notes = await Notification.find({ recipient: members[0]._id, type: "footballGoal" }).lean();
        assert.equal(notes.length, 1);
        assert.equal(notes[0].amount, 9);
        assert.equal(notes[0].at.getTime(), t0 + 61 * 60 * 1000, "over an hour since: back on top");
    });

    test("it's on their Notifications page, with Games too", async () => {
        for (const filter of ["all", "games"]) {
            const response = await fetch(`${base.replace("/catflix", "/feed")}?filter=${filter}`, { headers: { Authorization: `Bearer ${tokens.get(String(members[0]._id))}` } });
            const item = (await response.json()).items.find((entry) => entry.type === "footballGoal");
            assert.ok(item, filter);
            assert.equal(item.amount, 9);
            assert.equal(item.football.goals, 3);
            assert.deepEqual(item.football.score, [3, 0]);
            assert.ok(item.catflix.petName.startsWith("Paws"));
        }
    });

    test("no reviews, no daily PP: told about the goal, but nothing paid", async () => {
        const match = await live();
        const i = match.cats.findIndex((cat) => cat.owner && String(cat.owner) === String(members[5]._id));
        const before = (await User.findById(members[5]._id).lean()).wallet.ppp;
        await football.payGoal(match, { k: "goal", team: i < 5 ? 0 : 1, a: i, own: false, score: [1, 1] }, new Date());
        assert.equal((await User.findById(members[5]._id).lean()).wallet.ppp, before);
        const note = await Notification.findOne({ recipient: members[5]._id, type: "footballGoal" }).lean();
        assert.equal(note.football.last, 0);
    });

    test("after the final whistle the score shows a while, then a new match starts; so does one left unwatched for an hour", async () => {
        const doc = await live();
        // Near the end of its five minutes.
        doc.state.tick = engine.MATCH_TICKS - 5;
        await CatflixFootball.updateOne({ _id: doc._id }, { $set: { state: doc.state } });
        let t = doc.clockAt.getTime();
        let over = null;
        // (A goal being cheered when the time's up ends it once the cheering's done.)
        for (let look = 0; look < 10 && over?.status !== "over"; look++) {
            t += 1000;
            over = (await football.watch(members[0]._id, { now: new Date(t) })).match;
        }
        assert.equal(over.status, "over");
        assert.equal(over.state.phase, "over");
        assert.ok(over.nextIn > 0);
        const still = (await football.watch(members[0]._id, { now: new Date(t + 1000) })).match;
        assert.equal(still.id, over.id, "the score's still showing");
        assert.equal(still.state.tick, over.state.tick, "and the match isn't played on");
        const next = (await football.watch(members[0]._id, { now: new Date(t + CATFLIX.football.resultMs + 10) })).match;
        assert.notEqual(next.id, over.id, "a new one");
        assert.equal(next.status, "playing");
        assert.equal(await CatflixFootball.countDocuments({ slot: football.LIVE }), 1, "one live match at a time");
        const later = (await football.watch(members[0]._id, { now: new Date(t + CATFLIX.football.resultMs + 10 + CATFLIX.football.staleMs + 1000) })).match;
        assert.notEqual(later.id, next.id, "an hour with nobody watching: called off for a new one");
    });

    test("Soccer Spells: 1,000 PP each (then P-PP), kept for good; a pet wears one at a time, in place of its room's spell", async () => {
        const buyer = members[5];
        await User.updateOne({ _id: buyer._id }, { $set: { "wallet.pp": 300, "wallet.ppp": 1800 } });
        const buy = (spell) => call(buyer, "POST", "/shop/buy", { item: "soccerSpell", spell });
        const first = await buy("shadowClone");
        assert.equal(first.status, 200);
        assert.deepEqual(first.body.player.soccerSpells, ["shadowClone"]);
        const { pp, ppp } = (await User.findById(buyer._id).lean()).wallet;
        assert.deepEqual({ pp, ppp }, { pp: 0, ppp: 1100 }, "the PP first, then P-PP");
        assert.equal((await buy("shadowClone")).status, 409, "once is for good");
        assert.equal((await buy("kiWave")).status, 200);
        const broke = await buy("waterPrison");
        assert.equal(broke.status, 400, "100 left: not enough");
        assert.equal((await buy("fireball")).status, 400, "no such spell");
        const mine = (await call(buyer, "GET", "/me")).body;
        assert.deepEqual(mine.player.soccerSpells, ["shadowClone", "kiWave"], "the one it couldn't pay for isn't theirs");
        assert.equal(mine.pet.soccerSpell, null, "its room's spell until they choose one");
        assert.equal(await WalletTx.countDocuments({ user: buyer._id, reason: "catflixShop" }), 2);

        const wear = (spell) => call(buyer, "POST", "/pet/soccer-spell", { spell });
        assert.equal((await wear("kiWave")).body.pet.soccerSpell, "kiWave");
        assert.equal((await wear("waterPrison")).status, 400, "only one they have");
        assert.equal((await wear("shadowClone")).body.pet.soccerSpell, "shadowClone", "one at a time: the other's off");
        assert.equal((await wear(null)).body.pet.soccerSpell, null, "back to its room's");
        await wear("shadowClone");

        // In the next match, it has its Soccer Spell, not its room's.
        await CatflixFootball.deleteMany({});
        const { match } = (await call(members[0], "GET", "/football")).body;
        const pet = await CatflixPet.findOne({ owner: buyer._id }).lean();
        assert.equal(match.cats.find((cat) => cat.owner?._id === String(buyer._id)).style, "shadowClone");
        assert.ok(match.cats.filter((cat) => !cat.owner).every((cat) => SOCCER.includes(cat.style)), "house cats: Soccer Spells only");
        assert.equal(pet.roomStyle, "cozy", "its room is as it was");
    });

    test("playing does a cat good: +1 happiness every second it plays, +2 confidence every minute, up to 100", async () => {
        await CatflixFootball.deleteMany({});
        const owners = members.map((m) => m._id);
        await CatflixPet.updateMany({ owner: { $in: owners } }, { $set: { "meters.happiness": 10, "meters.confidence": 10 } });
        await CatflixPet.updateOne({ owner: members[1]._id }, { $set: { "meters.happiness": 95, "meters.confidence": 99 } }); // nearly full: stops at 100
        const start = Date.now();
        const at = (ms) => new Date(start + ms);
        const { match } = await football.watch(members[0]._id, { now: at(0) });
        assert.equal(match.cats.filter((cat) => cat.owner).length, 6, "every member's cat is playing");
        for (let ms = 5000; ms <= 65000; ms += 5000) await football.watch(members[0]._id, { now: at(ms) });
        assert.equal((await live()).state.tick, engine.sec(65), "65 s played");
        const meters = async (member) => (await CatflixPet.findOne({ owner: member._id }).lean()).meters;
        for (const member of members) {
            const { happiness, confidence } = await meters(member);
            if (member === members[1]) assert.deepEqual([happiness, confidence], [100, 100], "up to 100, no more");
            else assert.deepEqual([happiness, confidence], [10 + 65, 10 + 2], `${member.username}: +65 happiness for 65 s, +2 confidence for a minute`);
        }
        // A minute with nobody watching: the match stood still, and so did they.
        await football.watch(members[0]._id, { now: at(125000) });
        assert.deepEqual([(await meters(members[0])).happiness, (await meters(members[0])).confidence], [75, 12]);
    });

    test("watching together: every goal pays 1% of daily PP for each member watching it", async () => {
        assert.equal(await football.goalWorth(members[0]._id), 3, "one watching: 1% of 250, rounded up");
        assert.equal(await football.goalWorth(members[0]._id, 2), 5, "two: 2%");
        assert.equal(await football.goalWorth(members[0]._id, 3), 8, "three: 3%, rounded up");
        // Two members looking in turn: both are watching, and a goal pays for two.
        await CatflixFootball.deleteMany({});
        const start = Date.now() + 10 * 60 * 1000;
        let m = null;
        for (let look = 0; look < 600 && !(m?.goals ?? []).length; look++) {
            const who = members[look % 2];
            m = (await football.watch(who._id, { name: who.username, now: new Date(start + look * 1000) })).match;
        }
        assert.ok(m.goals.length, "a goal");
        assert.equal(m.goals[0].watching, 2, "two watching when it went in");
        assert.deepEqual(m.watching.map((w) => w.name).sort(), [members[0].username, members[1].username].sort());
        assert.equal(m.watching.filter((w) => w.me).length, 1, "the one looking is marked");
        assert.equal(m.share, 0.02, "a goal pays 2% now");
    });

    test("starting to watch invites everyone else, one notification each, back on top at most once an hour", async () => {
        await CatflixFootball.deleteMany({});
        await Notification.deleteMany({ type: "footballWatch" });
        const start = Date.now() + 2 * 60 * 60 * 1000;
        const at = (ms) => new Date(start + ms);
        const [a, b, c] = members;
        await football.watch(a._id, { name: a.username, now: at(0) });
        const invites = async () => Notification.find({ type: "footballWatch" }).lean();
        let notes = await invites();
        assert.equal(notes.length, members.length - 1, "everyone but the one watching");
        assert.ok(notes.every((n) => String(n.actors[0]) === String(a._id) && n.at.getTime() === start));
        // Watching on: nobody's asked again.
        await football.watch(a._id, { name: a.username, now: at(5000) });
        assert.equal((await invites()).length, members.length - 1);
        // Someone else starts watching too: everyone but the two of them hears who, but it's not back on top within the hour.
        await football.watch(b._id, { name: b.username, now: at(6000) });
        notes = await invites();
        assert.equal(notes.length, members.length - 1, "not the first watcher: they're watching");
        assert.ok(!notes.some((n) => String(n.recipient) === String(a._id)));
        const forC = notes.find((n) => String(n.recipient) === String(c._id));
        assert.equal(String(forC.actors[0]), String(b._id), "the latest to start watching");
        assert.equal(forC.at.getTime(), start, "not back on top within the hour");
        assert.equal(notes.filter((n) => String(n.recipient) === String(b._id)).length, 1, "the second watcher keeps the one they had");
        // On the Notifications page: who's watching right now (not the reader).
        const feed = await fetch(`${base.replace("/catflix", "/feed")}?filter=games`, { headers: { Authorization: `Bearer ${tokens.get(String(c._id))}` } });
        const item = (await feed.json()).items.find((entry) => entry.type === "footballWatch");
        assert.ok(item);
        assert.equal(item.actors[0].username, b.username);
        // An hour later, someone starts again: back on top for everyone else.
        await football.watch(c._id, { name: c.username, now: at(61 * 60 * 1000) });
        const later = (await invites()).find((n) => String(n.recipient) === String(a._id));
        assert.equal(later.at.getTime(), start + 61 * 60 * 1000);
        assert.equal(String(later.actors[0]), String(c._id));
    });

    test("watch streak: 5 minutes a day, 3 days in a row, a free Single Pack once a week; a streak is the week's it starts in", async () => {
        const CatflixPlayer = require("../models/catflixPlayerModel");
        const S = CATFLIX.football.watchStreak;
        assert.deepEqual([S.minutes, S.days, S.pack], [5, 3, "single"]);
        let n = 0;
        const viewer = async () => User.create({ username: `watcher${++n}`, email: `w${n}@test.invalid`, password: "x" });
        // `day` ("2027-01-08"), from `hour` in Helsinki (UTC+2 in January): a look every 5 s for `minutes`.
        const watchDay = async (user, day, minutes = S.minutes, hour = 12) => {
            const noon = Date.parse(`${day}T${String(hour - 2).padStart(2, "0")}:00:00Z`);
            let last;
            for (let s = 0; s <= minutes * 60; s += 5) last = await football.watchLook(user._id, new Date(noon + s * 1000));
            return last.streak;
        };
        const packs = async (user) => (await CatflixPlayer.findOne({ user: user._id }).lean()).packs.single;
        const notes = async (user) => Notification.find({ recipient: user._id, type: "footballStreak" }).lean();
        assert.equal(football.weekOf("2027-01-10"), "2027-01-04", "Sunday's week starts on Monday");
        assert.equal(football.weekOf("2027-01-11"), "2027-01-11");

        // Friday, Saturday, Sunday: a pack. Monday to Wednesday: next week's.
        const a = await viewer();
        let st = await watchDay(a, "2027-01-08");
        assert.deepEqual([st.today, st.days, st.ms, st.weekDone, st.earned], [true, 1, S.minutes * 60000, false, false]);
        assert.equal((await watchDay(a, "2027-01-09")).days, 2);
        st = await watchDay(a, "2027-01-10");
        assert.deepEqual([st.earned, st.weekDone, st.days], [true, true, 3], "3 days in a row");
        assert.equal(await packs(a), 1);
        const [note] = await notes(a);
        assert.equal(note.packKind, "single", "and a notification");
        for (const day of ["2027-01-11", "2027-01-12"]) await watchDay(a, day);
        assert.equal((await watchDay(a, "2027-01-13")).earned, true, "next week's");
        assert.equal(await packs(a), 2);
        assert.equal((await notes(a)).length, 2);

        // Saturday to Monday is the week it started in: Tuesday to Thursday is still next week's; then not again that week.
        const b = await viewer();
        for (const day of ["2027-01-09", "2027-01-10"]) await watchDay(b, day);
        st = await watchDay(b, "2027-01-11");
        assert.equal(st.earned, true, "Saturday to Monday");
        assert.equal(st.weekDone, false, "it was last week's: this week's is still to be had");
        assert.equal(st.days, 3, "today shows the streak done");
        assert.equal((await watchDay(b, "2027-01-12", 1)).days, 0, "and the next one starts the day after");
        for (const day of ["2027-01-12", "2027-01-13"]) await watchDay(b, day, S.minutes, 15);
        assert.equal((await watchDay(b, "2027-01-14")).earned, true, "Tuesday to Thursday, this week's");
        for (const day of ["2027-01-15", "2027-01-16", "2027-01-17"]) assert.equal((await watchDay(b, day)).earned, false, "once a week");
        assert.equal(await packs(b), 2);

        // A day missed starts it again; 4 minutes isn't a day.
        const c = await viewer();
        for (const day of ["2027-01-04", "2027-01-05"]) await watchDay(c, day);
        assert.equal((await watchDay(c, "2027-01-07")).days, 1, "Wednesday missed: Thursday starts again");
        assert.equal((await watchDay(c, "2027-01-08", 4)).today, false, "4 minutes: not yet");
        st = await watchDay(c, "2027-01-08", 1, 15);
        assert.deepEqual([st.today, st.days], [true, 2], "a minute more in the afternoon makes Friday's 5");
        assert.equal(await packs(c), 0);
        st = await watchDay(c, "2027-01-09");
        assert.deepEqual([st.days, st.earned], [3, true], "Thursday to Saturday");

        // Watching with a break of more than a few seconds: the break isn't watching.
        const d = await viewer();
        const noon = Date.parse("2027-01-04T10:00:00Z");
        await football.watchLook(d._id, new Date(noon));
        await football.watchLook(d._id, new Date(noon + 5000));
        st = (await football.watchLook(d._id, new Date(noon + 65000))).streak;
        assert.equal(st.ms, 5000, "a minute away isn't a minute watched");

        // And the page gets it with the match.
        const { status, body } = await call(members[0], "GET", "/football");
        assert.equal(status, 200);
        assert.deepEqual(Object.keys(body.streak).sort(), ["days", "earned", "ms", "need", "of", "pack", "today", "weekDone"]);
    });

    test("only for members who are logged in", async () => {
        const response = await fetch(base + "/football");
        assert.equal(response.status, 401);
    });
});
