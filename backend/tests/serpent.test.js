// Wormhole Serpent: the engine on its own (shared/serpent/engine.js), then
// the server's side (utils/serpent.js) against a test database: bets, the
// replayed length, the clock check and cash-outs.
//
// From backend/: npm test (or node --test tests/serpent.test.js), with
// MONGO_TEST_URI set to a database whose name ends in _test for the second
// part.
const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");
const engine = require("../../shared/serpent/engine.js");
const { SERPENT, payoutFor } = require("../../shared/serpent/rules.js");

const wrapD = (d, L) => {
    const m = engine.mod(d, L);
    return m > L / 2 ? m - L : m;
};

// A simple player: every so often heads for the nearest yellow orb (through
// the edges if that's shorter), and holds the arrow it's going in for a
// while now and then. What it does depends only on the seed. `visual`: as
// the browser plays it, keeping the cues.
function play(seed, { maxTicks = engine.MAX_TICKS, visual = false } = {}) {
    const s = engine.newRun({ seed, visual });
    const inputs = [];
    const send = (code) => {
        if (engine.applyInput(s, code)) inputs.push(engine.encodeInput(s.tick, code));
    };
    while (!s.over && s.tick < maxTicks) {
        if (s.tick % 9 === 0 && s.yellows.length) {
            let best = null;
            for (const y of s.yellows) {
                const dx = wrapD(y.x - s.x, engine.W);
                const dy = wrapD(y.y - s.y, engine.H);
                const d = dx * dx + dy * dy;
                if (!best || d < best.d) best = { dx, dy, d };
            }
            const want = Math.abs(best.dx) > Math.abs(best.dy) ? (best.dx > 0 ? 1 : 3) : best.dy > 0 ? 2 : 0;
            send(want);
        }
        if (s.tick % 200 === 50) send(4 + s.dir);
        if (s.tick % 200 === 130) send(engine.RELEASE);
        engine.step(s);
    }
    return { s, inputs };
}

describe("the engine", () => {
    test("its own sine and cosine match Math's to within 1e-7", () => {
        let worst = 0;
        for (let x = -60; x <= 60; x += 0.0071) worst = Math.max(worst, Math.abs(engine.dsin(x) - Math.sin(x)), Math.abs(engine.dcos(x) - Math.cos(x)));
        assert.ok(worst < 1e-7, `worst ${worst}`);
    });

    test("a run played again from its seed and inputs comes out exactly the same", () => {
        let grew = 0;
        for (const seed of [1, 42, -5, 777, 2024, 31337]) {
            const { s, inputs } = play(seed);
            const again = engine.replay({ seed, inputs, endTick: s.tick });
            assert.deepEqual([again.length, again.eaten, again.ticks, again.over, again.endedBy], [s.maxTail, s.eaten, s.tick, s.over, s.endedBy], `seed ${seed}`);
            if (s.maxTail > 3) grew += 1;
        }
        assert.ok(grew > 0, "the test player grows a tail on some seeds");
    });

    test("the cues are only kept in the browser, and never change the run", () => {
        for (const seed of [1, 42, 2024]) {
            const server = play(seed);
            const browser = play(seed, { visual: true });
            const outcome = ({ s }) => [s.maxTail, s.eaten, s.tick, s.over, s.endedBy, s.rng];
            assert.deepEqual(outcome(browser), outcome(server), `seed ${seed}`);
            assert.deepEqual(browser.inputs, server.inputs);
            assert.equal(server.s.cues.length, 0);
            assert.equal(browser.s.cues.filter((cue) => cue.type === "eat").length, browser.s.eaten);
        }
    });

    test("never straight back on itself, and at most two turns waiting", () => {
        const s = engine.newRun({ seed: 1, visual: false });
        assert.equal(engine.steer(s, 3), false, "heading right: no reversing to the left");
        assert.equal(engine.steer(s, 1), false, "already heading right");
        assert.equal(engine.steer(s, 0), true);
        assert.equal(engine.steer(s, 0), false, "already queued");
        assert.equal(engine.steer(s, 3), true);
        assert.equal(engine.steer(s, 2), false, "two waiting");
        assert.equal(engine.steer(s, 7), false);
    });

    test("holding the arrow the head is going in: 30% faster, for as long as it's held; chasers don't get it", () => {
        const s = engine.newRun({ seed: 5, visual: false });
        s.yellows = [];
        const x0 = s.x;
        engine.step(s);
        const plain = s.x - x0;
        assert.equal(engine.applyInput(s, 4 + 1), true, "hold right (the way it's going)");
        assert.equal(engine.applyInput(s, 4 + 1), false, "already held");
        const x1 = s.x;
        engine.step(s);
        assert.ok(Math.abs(s.x - x1 - plain * 1.3) < 1e-9, `${s.x - x1} vs ${plain * 1.3}`);
        assert.equal(engine.moveSpeed(s), s.speed * 1.3);
        // Held the other way (not the way it's going): no boost.
        engine.applyInput(s, 4 + 0);
        assert.equal(engine.moveSpeed(s), s.speed);
        assert.equal(engine.applyInput(s, engine.RELEASE), true);
        assert.equal(engine.boosted(s), false);

        // A chaser goes by the run's speed, boost or not.
        const chase = (held) => {
            const r = engine.newRun({ seed: 5, visual: false });
            r.yellows = [];
            if (held) engine.applyInput(r, 4 + 1);
            r.reds.push({ x: 600, y: 400, id: 1, state: "chase", t: 0, hx: -1, hy: 0, born: 0, trail: [] });
            engine.step(r);
            return [r.reds[0].x, r.reds[0].y];
        };
        const [ax] = chase(false);
        const [bx] = chase(true);
        assert.ok(Math.abs(600 - ax - (600 - bx)) < 0.01, "the same chaser step either way");
    });

    test("a held arrow comes back the same in the replay, and really changes the run", () => {
        const { s, inputs } = play(2024);
        assert.ok(inputs.some((value) => engine.inputCode(value) >= 4), "the player held arrows");
        const again = engine.replay({ seed: 2024, inputs, endTick: s.tick });
        assert.equal(again.ticks, s.tick);
        // Dropping the holds changes the run: they're really played.
        const unheld = engine.replay({ seed: 2024, inputs: inputs.filter((value) => engine.inputCode(value) < 4), endTick: s.tick });
        assert.notDeepEqual([unheld.length, unheld.ticks, unheld.endedBy], [again.length, again.ticks, again.endedBy]);
    });

    test("the rainbowserpent cheat destroys every red orb; they only come back with the next yellow orb", () => {
        // The test player (turns only) until 12 red orbs have come, past the
        // keep-10 minimum, on the first seed that gets there alive.
        const upTo12 = (seed) => {
            const s = engine.newRun({ seed, visual: true });
            const inputs = [];
            const send = (code) => {
                if (engine.applyInput(s, code)) inputs.push(engine.encodeInput(s.tick, code));
            };
            while (!s.over && s.spawns < 12 && s.tick < engine.MAX_TICKS) {
                if (s.tick % 9 === 0 && s.yellows.length) {
                    let best = null;
                    for (const y of s.yellows) {
                        const dx = wrapD(y.x - s.x, engine.W);
                        const dy = wrapD(y.y - s.y, engine.H);
                        const d = dx * dx + dy * dy;
                        if (!best || d < best.d) best = { dx, dy, d };
                    }
                    send(Math.abs(best.dx) > Math.abs(best.dy) ? (best.dx > 0 ? 1 : 3) : best.dy > 0 ? 2 : 0);
                }
                engine.step(s);
            }
            return s.over || s.spawns < 12 ? null : { s, inputs, send };
        };
        let found = 0;
        let played = null;
        for (let seed = 1; seed < 200 && !played; seed++) {
            played = upTo12(seed);
            found = seed;
        }
        assert.ok(played, "a seed that reaches 12 red orbs");
        const { s, inputs, send } = played;
        const before = s.reds.length;
        assert.ok(before >= 10, `${before} red orbs`);
        send(engine.CHEAT);
        assert.equal(s.reds.length, 0, "all gone at once");
        const cue = s.cues.find((c) => c.type === "rainbow");
        assert.equal(cue.orbs.length, before);
        for (let i = 0; i < 30 && !s.over; i++) engine.step(s);
        assert.equal(s.reds.filter((r) => r.state === "idle").length, 0, "not topped straight back up");
        const eaten = s.eaten;
        s.yellows = [{ x: s.x + 12 * engine.DIRS[s.dir].x, y: s.y + 12 * engine.DIRS[s.dir].y }];
        engine.step(s);
        assert.equal(s.eaten, eaten + 1);
        assert.ok(s.reds.filter((r) => r.state === "idle").length >= 10, "back with the next yellow orb");

        // The server's replay clears them too.
        const end = s.tick;
        const again = engine.replay({ seed: found, inputs, endTick: end });
        assert.equal(again.ticks, end);
        assert.equal(again.over, s.over);
    });

    test("chasers pull sleeping red orbs their way, so they crash into ones a little off their path", () => {
        // A chaser running straight at the serpent, a sleeping orb `off` px
        // to the side of its path: does it end in a crash?
        const crashes = (off, pull) => {
            const saved = engine.C.pullAccel;
            if (!pull) engine.C.pullAccel = 0;
            try {
                const s = engine.newRun({ seed: 1, visual: true });
                s.yellows = [];
                s.speed = 150;
                s.reds = [
                    { x: 100, y: 240, id: 1, state: "chase", t: 0, hx: 1, hy: 0, vx: 0, vy: 0, born: 0, trail: [] },
                    { x: 300, y: 240 + off, id: 2, state: "idle", t: 0, hx: 1, hy: 0, vx: 0, vy: 0, born: 0, trail: [] },
                ];
                for (let i = 0; i < 300 && !s.over; i++) {
                    s.x = 650;
                    s.y = 240;
                    engine.step(s);
                    if (s.cues.some((cue) => cue.type === "boom")) return true;
                }
                return false;
            } finally {
                engine.C.pullAccel = saved;
            }
        };
        assert.equal(crashes(10, false), true, "right in its path: a crash either way");
        assert.equal(crashes(25, false), false, "25 px off: missed without the pull");
        assert.equal(crashes(25, true), true, "25 px off: pulled in");
        assert.equal(crashes(80, true), false, "far off: only drifts a little");

        // The pull wears off: an orb left behind slows to a stop.
        const s = engine.newRun({ seed: 1, visual: false });
        s.yellows = [];
        s.reds = [{ x: 300, y: 300, id: 2, state: "idle", t: 0, hx: 1, hy: 0, vx: 100, vy: 0, born: 0, trail: [] }];
        for (let i = 0; i < 4 * engine.TICK_HZ; i++) engine.step(s);
        assert.deepEqual([s.reds[0].vx, s.reds[0].vy], [0, 0]);
        assert.ok(s.reds[0].x > 300 && s.reds[0].x < 360, `drifted to ${s.reds[0].x}`);
    });

    test("a red orb a chaser pulled that runs into another red orb destroys both", () => {
        const s = engine.newRun({ seed: 1, visual: true });
        s.yellows = [];
        s.reds = [
            { x: 300, y: 300, id: 1, state: "idle", t: 0, hx: 1, hy: 0, vx: 120, vy: 0, born: 0, trail: [] },
            { x: 330, y: 300, id: 2, state: "idle", t: 0, hx: 1, hy: 0, vx: 0, vy: 0, born: 0, trail: [] },
            { x: 500, y: 100, id: 3, state: "idle", t: 0, hx: 1, hy: 0, vx: 0, vy: 0, born: 0, trail: [] },
        ];
        for (let i = 0; i < engine.TICK_HZ && s.reds.length === 3; i++) engine.step(s);
        assert.deepEqual(
            s.reds.map((r) => r.id),
            [3],
            "the drifting one and the one it hit are gone"
        );
        assert.ok(s.cues.some((cue) => cue.type === "boom"));

        // Two still ones next to each other don't count: nothing is moving.
        const still = engine.newRun({ seed: 1, visual: false });
        still.yellows = [];
        still.reds = [
            { x: 300, y: 300, id: 1, state: "idle", t: 0, hx: 1, hy: 0, vx: 0, vy: 0, born: 0, trail: [] },
            { x: 305, y: 300, id: 2, state: "idle", t: 0, hx: 1, hy: 0, vx: 0, vy: 0, born: 0, trail: [] },
        ];
        engine.step(still);
        assert.equal(still.reds.length, 2);
    });

    // A run with a chaser parked on its head, and one on its tail.
    function withChaser(where) {
        const s = engine.newRun({ seed: 9, visual: false });
        for (let i = 0; i < 20; i++) engine.step(s);
        s.yellows = [];
        s.tail = 6;
        s.maxTail = 6;
        const at = where === "head" ? { x: s.x + 4, y: s.y } : engine.segPos(s, 3);
        s.reds.push({ x: at.x, y: at.y, id: 99, state: "chase", t: 0, hx: 1, hy: 0, born: 0, trail: [] });
        return s;
    }

    test("a blue orb's shield: a chaser on the head or the tail is destroyed, for 3 seconds", () => {
        const bare = withChaser("head");
        engine.step(bare);
        assert.deepEqual([bare.over, bare.endedBy], [true, "chaser"]);

        const shielded = withChaser("head");
        shielded.shield = engine.SHIELD_TICKS;
        engine.step(shielded);
        assert.deepEqual([shielded.over, shielded.reds.length], [false, 0], "no death, and the chaser is gone");

        const tailHit = withChaser("tail");
        engine.step(tailHit);
        assert.equal(tailHit.tail, 5, "without the shield a chaser takes a tail orb");

        const tailSafe = withChaser("tail");
        tailSafe.shield = engine.SHIELD_TICKS;
        engine.step(tailSafe);
        assert.deepEqual([tailSafe.tail, tailSafe.reds.length, tailSafe.over], [6, 0, false], "no shortening, and the chaser is gone");

        assert.equal(engine.SHIELD_TICKS, 3 * engine.TICK_HZ);
    });

    test("eating a blue orb gives the shield; a sleeping red orb on the head or tail is destroyed under it", () => {
        const s = engine.newRun({ seed: 3, visual: true });
        s.yellows = [];
        s.blue = { x: s.x + 12, y: s.y };
        engine.step(s);
        assert.equal(s.blue, null);
        assert.ok(s.shield > engine.SHIELD_TICKS - 2);
        assert.ok(s.cues.some((cue) => cue.type === "shield"));

        s.cues.length = 0;
        s.reds.push({ x: s.x + 6, y: s.y, id: 50, state: "idle", t: 0, hx: 1, hy: 0, born: 0, trail: [] });
        engine.step(s);
        assert.deepEqual([s.over, s.reds.length], [false, 0]);
        assert.ok(s.cues.some((cue) => cue.type === "zap"));

        s.tail = 6;
        const seg = engine.segPos(s, 4);
        s.reds.push({ x: seg.x, y: seg.y, id: 51, state: "idle", t: 0, hx: 1, hy: 0, born: 0, trail: [] });
        engine.step(s);
        assert.deepEqual([s.over, s.reds.length, s.tail], [false, 0, 6], "on the tail: gone, nothing lost");

        // Once the shield is over, a sleeping red orb ends the run again.
        s.shield = 0;
        s.reds.push({ x: s.x + 6, y: s.y, id: 52, state: "idle", t: 0, hx: 1, hy: 0, born: 0, trail: [] });
        engine.step(s);
        assert.deepEqual([s.over, s.endedBy], [true, "red"]);
    });

    test("a blue orb comes with about 1 in 10 yellow orbs eaten", () => {
        let eaten = 0;
        let blues = 0;
        for (let seed = 1; seed <= 40; seed++) {
            const { s } = play(seed, { visual: true });
            eaten += s.eaten;
            blues += s.cues.filter((cue) => cue.type === "blueSpawn").length;
        }
        assert.ok(eaten > 100, `eaten ${eaten}`);
        // Never more than 1 in 10 (one on the field at a time), and not far under.
        assert.ok(blues <= eaten * 0.1 + 10 && blues >= eaten * 0.04, `${blues} blue for ${eaten} eaten`);
    });

    test("a run pays its top speed × its longest length × 0.1 × the bet, to the nearest 1 PP", () => {
        assert.equal(payoutFor(100, 12, 18), 216, "1.8 × 12 × 0.1 × 100");
        assert.equal(payoutFor(10, 1, 35), 4, "3.5 rounds up");
        assert.equal(payoutFor(10, 3, 15), 5, "4.5 rounds up");
        assert.equal(payoutFor(10, 1, 11), 1, "1.1");
        assert.equal(payoutFor(25, 1, 13), 3, "3.25");
        assert.equal(payoutFor(1000, 40, 36), 14400);
        assert.equal(payoutFor(500, 0, 20), 0);
        assert.equal(payoutFor(250, 7, 10), 175, "never sped up: 1.0×");
        assert.equal(Math.max(...SERPENT.bets), SERPENT.maxBet);
        assert.equal(SERPENT.maxBet, 1000);
    });

    test("the top speed: the HUD's speed (without the boost), in tenths, and only ever up", () => {
        const s = engine.newRun({ seed: 2, visual: false });
        assert.equal(s.topSpeed, 10);
        s.hold = s.dir;
        engine.step(s);
        assert.equal(s.topSpeed, 10, "holding to speed up doesn't count");
        for (const [eaten, tenths] of [[1, 11], [12, 18], [30, 29], [60, 36]]) {
            const r = engine.newRun({ seed: 2, visual: false });
            r.eaten = eaten - 1;
            r.yellows = [{ x: r.x + 4, y: r.y }];
            engine.step(r);
            assert.equal(r.topSpeed, tenths, `${eaten} eaten`);
        }
        assert.equal(Math.max(...SERPENT.bets), SERPENT.maxBet);
        assert.equal(SERPENT.maxBet, 1000);
    });
});

const uri = process.env.MONGO_TEST_URI;
const dbName = uri ? new URL(uri).pathname.slice(1) : "";

describe("the server", { skip: !uri ? "set MONGO_TEST_URI to run these" : !dbName.endsWith("_test") ? "MONGO_TEST_URI's database must end in _test" : false }, () => {
    const mongoose = require("mongoose");
    let User;
    let SerpentRun;
    let SerpentDay;
    let WalletTx;
    let serpent;
    let playDay;

    before(async () => {
        await mongoose.connect(uri);
        await mongoose.connection.dropDatabase();
        User = require("../models/userModel");
        SerpentRun = require("../models/serpentRunModel");
        SerpentDay = require("../models/serpentDayModel");
        WalletTx = require("../models/walletTxModel");
        serpent = require("../utils/serpent");
        ({ playDay } = require("../utils/wallet"));
        await SerpentDay.syncIndexes();
    });
    after(async () => {
        await mongoose.disconnect();
    });

    let count = 0;
    const member = async ({ pp = 100, ppp = 100 } = {}) => {
        count += 1;
        return User.create({ username: `serpent${count}`, email: `serpent${count}@test.invalid`, password: "x", wallet: { pp, ppp } });
    };
    const walletOf = async (user) => {
        const { wallet } = await User.findById(user._id).select("wallet").lean();
        return { pp: wallet.pp, ppp: wallet.ppp };
    };
    // Plays a run the way the page would, on seed `seed` (set on the run, as
    // if the server had picked it), as if it started long enough ago.
    async function playRun(user, bet, seed) {
        const run = await serpent.startRun(user._id, bet);
        await SerpentRun.updateOne({ _id: run.id }, { $set: { seed, startedAt: new Date(Date.now() - 21 * 60 * 1000) } });
        const { s, inputs } = play(seed);
        return { run, s, inputs, finish: () => serpent.finishRun(user._id, run.id, { inputs, endTick: s.tick }) };
    }

    test("a bet is taken (PP first, then P-PP), never over 1000; free play only once the day's cash-outs are used", async () => {
        const player = await member({ pp: 15, ppp: 100 });
        await assert.rejects(serpent.startRun(player._id, 0), /Free play opens once your 3 cash-outs/);
        await assert.rejects(serpent.startRun(player._id, 30), /Pick one of the bets/);
        await assert.rejects(serpent.startRun(player._id, 5000), /Pick one of the bets/);
        const run = await serpent.startRun(player._id, 25);
        assert.deepEqual([run.bet, run.free, typeof run.seed], [25, false, "number"]);
        assert.deepEqual(await walletOf(player), { pp: 0, ppp: 90 });
        assert.deepEqual((await SerpentRun.findById(run.id).lean()).paid, { pp: 15, ppp: 10 });
        const poor = await member({ pp: 5, ppp: 0 });
        await assert.rejects(serpent.startRun(poor._id, 10), /need 10 points/);
    });

    test("the length is the server's own replay; a run faster than the clock, or with turns out of order, doesn't count", async () => {
        const player = await member();
        const { run, s, finish } = await playRun(player, 10, 42);
        const { run: scored } = await finish();
        assert.deepEqual([scored.status, scored.length, scored.eaten, scored.worth], ["finished", s.maxTail, s.eaten, payoutFor(10, s.maxTail, s.topSpeed)]);
        await assert.rejects(serpent.finishRun(player._id, run.id, { inputs: [], endTick: 100 }), /That run is over/, "only once");

        const quick = await serpent.startRun(player._id, 10);
        await assert.rejects(serpent.finishRun(player._id, quick.id, { inputs: [160, 17], endTick: 100 }), /doesn't add up/, "out of order");
        await assert.rejects(serpent.finishRun(player._id, quick.id, { inputs: [10 + 16], endTick: 100 }), /doesn't add up/, "no such input");
        await assert.rejects(serpent.finishRun(player._id, quick.id, { inputs: [], endTick: 120 * 60 }), /faster than the clock/);
        assert.equal((await SerpentRun.findById(quick.id).lean()).status, "discarded");
    });

    test("cash-outs: the bet back in its own coins and the rest in P-PP; three a day; throwing a run away keeps the cash-out", async () => {
        const player = await member({ pp: 1000, ppp: 0 });
        const { run, s, finish } = await playRun(player, 100, 42);
        await finish();
        const { payout } = await serpent.cashOut(player._id, run.id);
        assert.equal(payout, payoutFor(100, s.maxTail, s.topSpeed));
        const tx = await WalletTx.findOne({ user: player._id, reason: "serpentCashOut" }).lean();
        if (payout >= 100) assert.deepEqual([tx.pp, tx.ppp, String(tx.serpent)], [100, payout - 100, run.id]);
        await assert.rejects(serpent.cashOut(player._id, run.id), /can't be cashed out/, "only once");

        const second = await playRun(player, 10, 1);
        await second.finish();
        await serpent.discard(player._id, second.run.id);
        assert.equal((await serpent.statusOf(player._id)).cashOutsLeft, 2);

        for (const seed of [2024, 777]) {
            const next = await playRun(player, 10, seed);
            await next.finish();
            await serpent.cashOut(player._id, next.run.id);
        }
        assert.equal((await serpent.statusOf(player._id)).cashOutsLeft, 0);
        await assert.rejects(serpent.startRun(player._id, 10), /cash-outs today are used/);
        const freeRun = await playRun(player, 0, 42);
        const { run: freeScored } = await freeRun.finish();
        assert.deepEqual([freeScored.free, freeScored.worth, freeScored.status], [true, 0, "discarded"], "free play is never cashed out");
        assert.equal((await SerpentDay.findOne({ user: player._id, day: playDay() }).lean()).cashOuts, 3);
    });

    const until = async (check, ms = 5000) => {
        for (let waited = 0; waited < ms; waited += 20) {
            if (await check()) return;
            await new Promise((resolve) => setTimeout(resolve, 20));
        }
        throw new Error("timed out");
    };

    test("a cash-out goes to the player's followers; 5 times the bet or more, to every member", async () => {
        const Follow = require("../models/followModel");
        const Notification = require("../models/notificationModel");
        const { noteSerpentCashOut } = require("../utils/notify");
        const player = await member({ pp: 1000, ppp: 0 });
        const fan = await member();
        const stranger = await member();
        await Follow.create({ follower: fan._id, following: player._id });

        const { run, s, finish } = await playRun(player, 10, 42);
        await finish();
        const { payout } = await serpent.cashOut(player._id, run.id);
        const type = payout >= 50 ? "serpentBigWin" : "serpentCashOut";
        await until(async () => (await Notification.countDocuments({ type, actors: player._id })) > 0);
        const notes = await Notification.find({ type, actors: player._id }).lean();
        if (type === "serpentCashOut") {
            assert.deepEqual(notes.map((note) => String(note.recipient)), [String(fan._id)], "a follower, not the stranger");
            assert.equal(await Notification.countDocuments({ recipient: stranger._id, type: { $in: ["serpentCashOut", "serpentBigWin"] } }), 0);
        }
        assert.deepEqual([notes[0].amount, notes[0].serpent.bet, notes[0].serpent.length, notes[0].serpent.net], [payout, 10, s.maxTail, payout - 10]);

        const lucky = await member();
        await noteSerpentCashOut({ user: lucky._id, bet: 100, length: 15 }, 500);
        assert.equal(await Notification.countDocuments({ type: "serpentBigWin", actors: lucky._id }), await User.countDocuments(), "5× the bet: everyone");
        await noteSerpentCashOut({ user: lucky._id, bet: 100, length: 14 }, 490);
        assert.equal(await Notification.countDocuments({ type: "serpentCashOut", actors: lucky._id }), 0, "490 back on 100: only followers (none)");
    });

    test("bests: beating the site's longest goes to everyone as a record; beating your own, as a personal best; a first run sets one quietly", async () => {
        const Notification = require("../models/notificationModel");
        await SerpentRun.deleteMany({});
        // Runs of known lengths, from seeds the test player plays.
        const lengthOf = (seed) => play(seed).s.maxTail;
        const seeds = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 42, 777, 2024].map((seed) => [seed, lengthOf(seed)]).sort((a, b) => a[1] - b[1]);
        const [low] = seeds.find(([, length]) => length > 0);
        const mid = seeds.find(([, length]) => length > lengthOf(low))[0];
        const high = seeds.find(([, length]) => length > lengthOf(mid))[0];
        const ace = await member();
        const rookie = await member();
        const count = (type, user) => Notification.countDocuments({ type, actors: user._id });

        const first = await (await playRun(ace, 10, high)).finish();
        assert.deepEqual([first.best.site, first.best.personal], [true, false]);
        await until(async () => (await count("serpentRecord", ace)) === (await User.countDocuments()));

        const quiet = await (await playRun(rookie, 10, low)).finish();
        assert.deepEqual([quiet.best.site, quiet.best.personal], [false, false]);
        const better = await (await playRun(rookie, 10, mid)).finish();
        assert.deepEqual([better.best.site, better.best.personal, better.best.previous], [false, true, lengthOf(low)]);
        await until(async () => (await count("serpentBest", rookie)) === (await User.countDocuments()));
        const note = await Notification.findOne({ type: "serpentBest", actors: rookie._id }).lean();
        assert.deepEqual([note.serpent.length, note.serpent.previous], [lengthOf(mid), lengthOf(low)]);

        const board = await serpent.leaderboard();
        assert.deepEqual(board.map((entry) => [entry.user.username, entry.length]), [[ace.username, lengthOf(high)], [rookie.username, lengthOf(mid)]]);
    });

    test("the best runs: one a member, longest first", async () => {
        const top = await serpent.leaderboard();
        const lengths = top.map((row) => row.length);
        assert.deepEqual(lengths, [...lengths].sort((a, b) => b - a));
        assert.equal(new Set(top.map((row) => String(row.user._id))).size, top.length);
    });
});
