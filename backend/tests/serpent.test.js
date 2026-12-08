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
const { ENDURANCE, SERPENT, clockText, enduranceRound, payoutFor, roundBefore } = require("../../shared/serpent/rules.js");

const wrapD = (d, L) => {
    const m = engine.mod(d, L);
    return m > L / 2 ? m - L : m;
};

// A simple player: every so often heads for the nearest yellow orb (through
// the edges if that's shorter), and holds the arrow it's going in for a
// while now and then. What it does depends only on the seed. `visual`: as
// the browser plays it, keeping the cues.
function play(seed, { maxTicks = engine.MAX_TICKS, visual = false, endurance = false } = {}) {
    const s = engine.newRun({ seed, visual, endurance });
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

describe("the engine's fingerprint", () => {
    const fs = require("fs");
    const crypto = require("crypto");
    const { ENGINE_FILE, engineFingerprint } = require("../../shared/serpent/fingerprint.js");
    const hash = (text) => crypto.createHash("sha256").update(text).digest("hex").slice(0, 16);
    const source = () => fs.readFileSync(ENGINE_FILE, "utf8").replace(/\r\n/g, "\n");

    test("a hash of engine.js, the same with Windows line endings or Linux ones", () => {
        assert.match(engineFingerprint(), /^[0-9a-f]{16}$/);
        assert.equal(engineFingerprint(), hash(source()));
        assert.equal(hash(source().replace(/\n/g, "\r\n").replace(/\r\n/g, "\n")), engineFingerprint());
    });

    test("any change to the engine changes it (last night's: blue orbs 10% to 50%)", () => {
        assert.ok(source().includes("blueChance: 0.5,"));
        assert.notEqual(hash(source().replace("blueChance: 0.5,", "blueChance: 0.1,")), engineFingerprint());
    });
});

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
        s.blues = [{ x: s.x + 12, y: s.y }];
        engine.step(s);
        assert.deepEqual(s.blues, []);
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

    test("a blue orb comes with about 1 in 2 yellow orbs eaten", () => {
        let eaten = 0;
        let blues = 0;
        for (let seed = 1; seed <= 40; seed++) {
            const { s } = play(seed, { visual: true });
            eaten += s.eaten;
            blues += s.cues.filter((cue) => cue.type === "blueSpawn").length;
        }
        assert.ok(eaten > 100, `eaten ${eaten}`);
        // Never more than 1 in 2 (fewer when 3 are already out), and not far under.
        assert.ok(blues <= eaten * 0.5 + 10 && blues >= eaten * 0.25, `${blues} blue for ${eaten} eaten`);
    });

    test("chaser waves stop at 2; after that each yellow orb brings more and more sleeping red orbs", () => {
        const s = engine.newRun({ seed: 7 });
        const waves = [];
        while (s.eaten < 60 && !s.over) {
            s.shield = engine.SHIELD_TICKS; // nothing can end the run
            s.yellows = [{ x: s.x + 4 * engine.DIRS[s.dir].x, y: s.y + 4 * engine.DIRS[s.dir].y }];
            s.cues.length = 0;
            const before = s.eaten;
            engine.step(s);
            if (s.eaten > before) waves.push(s.cues.filter((cue) => cue.type === "wake").length);
        }
        assert.equal(s.eaten, 60);
        assert.ok(waves.slice(0, 15).every((n) => n === 0), "no chasers before the 16th");
        assert.ok(waves.slice(15, 22).every((n) => n === 1 || n === 2), "1, sometimes 2");
        assert.ok(waves.slice(22).every((n) => n === 2), `then always 2, never 3: ${waves.slice(22)}`);
        assert.equal(s.waveBase, engine.C.maxWave);
        // Orbs 23 to 29 take the chance from 1% past 100%: one more for good,
        // then every 7 orbs after that (30 to 36, 37 to 43, ...).
        assert.equal(s.sleepBase, Math.floor((60 - 22) / 7));
        assert.ok(s.sleepP >= engine.C.extraStart && s.sleepP < 1);
    });

    test("up to 3 blue orbs on the field at once", () => {
        const chance = engine.C.blueChance;
        engine.C.blueChance = 1;
        try {
            let most = 0;
            for (let seed = 1; seed <= 10; seed++) {
                const s = engine.newRun({ seed });
                while (!s.over && s.tick < 3000) {
                    if (s.tick % 9 === 0 && s.yellows.length) s.yellows = [{ x: s.x + 4, y: s.y }];
                    engine.step(s);
                    most = Math.max(most, s.blues.length);
                }
            }
            assert.equal(engine.C.maxBlue, 3);
            assert.equal(most, 3);
        } finally {
            engine.C.blueChance = chance;
        }
    });

    test("Endurance Mode: no red orbs and no blue ones, 10 minutes at most, and when the longest length came", () => {
        assert.equal(engine.ENDURANCE_MAX_TICKS, ENDURANCE.minutes * 60 * engine.TICK_HZ);
        let longest = 0;
        for (let seed = 1; seed <= 6; seed++) {
            const s = engine.newRun({ seed, visual: false, endurance: true });
            while (!s.over) {
                // Straight at the yellow orb, every step: nothing else can end it.
                if (s.yellows.length) {
                    const dx = wrapD(s.yellows[0].x - s.x, engine.W);
                    const dy = wrapD(s.yellows[0].y - s.y, engine.H);
                    engine.applyInput(s, Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 1 : 3) : dy > 0 ? 2 : 0);
                }
                engine.step(s);
                assert.deepEqual([s.reds.length, s.blues.length], [0, 0]);
            }
            assert.ok(["tail", "time"].includes(s.endedBy), s.endedBy);
            assert.ok(s.tick <= engine.ENDURANCE_MAX_TICKS);
            assert.ok(s.eaten > 15, "past where the chasers would have come");
            longest = Math.max(longest, s.maxTail);
        }
        assert.ok(longest > 20);

        // The same run comes back the same, with when it got to its longest.
        const { s, inputs } = play(11, { endurance: true });
        const again = engine.replay({ seed: 11, inputs, endTick: s.tick, endurance: true });
        assert.deepEqual([again.length, again.reachTicks, again.ticks], [s.maxTail, s.maxTailTick, s.tick]);
        assert.ok(again.reachTicks > 0 && again.reachTicks <= again.ticks);
        const normal = engine.replay({ seed: 11, inputs, endTick: s.tick });
        assert.notDeepEqual([normal.length, normal.ticks], [again.length, again.ticks], "not the same game");
    });

    test("Endurance Mode's rounds: Mondays every two weeks from 14 December, 12:00 to 12:00", () => {
        assert.deepEqual([ENDURANCE.entry, ENDURANCE.houseMatch, ENDURANCE.playsPerDay, ENDURANCE.roundDays], [1000, 1000, 3, 14]);
        assert.equal(enduranceRound("2026-12-06"), "2026-12-14");
        assert.equal(enduranceRound("2026-12-13"), "2026-12-14", "Monday 11:59 is still Sunday's play day");
        assert.equal(enduranceRound("2026-12-14"), "2026-12-28", "Monday 12:00 on: the next round");
        assert.equal(enduranceRound("2026-12-27"), "2026-12-28");
        assert.equal(enduranceRound("2027-01-11"), "2027-01-25");
        assert.equal(new Date("2027-01-25T00:00:00Z").getUTCDay(), 1, "a Monday");
        assert.deepEqual([roundBefore("2026-12-14"), roundBefore("2026-12-28")], [null, "2026-12-14"]);
        assert.deepEqual([clockText(0), clockText(120 * 83.45), clockText(engine.ENDURANCE_MAX_TICKS)], ["0:00.0", "1:23.4", "10:00.0"]);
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
    let SerpentRound;
    let Notification;
    let serpent;
    let playDay;

    before(async () => {
        await mongoose.connect(uri);
        await mongoose.connection.dropDatabase();
        User = require("../models/userModel");
        SerpentRun = require("../models/serpentRunModel");
        SerpentDay = require("../models/serpentDayModel");
        WalletTx = require("../models/walletTxModel");
        SerpentRound = require("../models/serpentRoundModel");
        Notification = require("../models/notificationModel");
        serpent = require("../utils/serpent");
        ({ playDay } = require("../utils/wallet"));
        await SerpentDay.syncIndexes();
        await SerpentRound.syncIndexes();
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

    // ---- A page running another engine than the server's ----

    test("a run is only started for a page running the server's engine: nothing taken otherwise", async () => {
        const player = await member({ pp: 100, ppp: 0 });
        for (const engineSent of [undefined, null, "0123456789abcdef", 42]) {
            assert.throws(() => serpent.checkEngine(engineSent), (error) => {
                assert.equal(error.status, 409);
                assert.equal(error.code, serpent.OUTDATED);
                assert.match(error.message, /has been updated\. Reload the page/);
                return true;
            });
        }
        assert.doesNotThrow(() => serpent.checkEngine(serpent.ENGINE));
        assert.deepEqual(await walletOf(player), { pp: 100, ppp: 0 });
        assert.equal((await serpent.statusOf(player._id)).engine, serpent.ENGINE, "the page can tell from any status too");
        const run = await serpent.startRun(player._id, 10);
        assert.equal((await SerpentRun.findById(run.id).lean()).engine, serpent.ENGINE, "each run keeps the engine it started under");
    });

    test("the server updated during a run: the bet back in its own coins, nothing scored, nothing to the jackpots; refused with OUTDATED", async () => {
        const player = await member({ pp: 60, ppp: 100 });
        const { run, inputs, s } = await playRun(player, 100, 42);
        assert.deepEqual(await walletOf(player), { pp: 0, ppp: 60 });
        await SerpentRun.updateOne({ _id: run.id }, { $set: { engine: "an older engine" } });
        await assert.rejects(serpent.finishRun(player._id, run.id, { inputs, endTick: s.tick }), (error) => {
            assert.equal(error.status, 409);
            assert.equal(error.code, serpent.OUTDATED);
            assert.match(error.message, /updated during your run, so it can't be scored\. Your 100 PP bet is back\./);
            return true;
        });
        assert.deepEqual(await walletOf(player), { pp: 60, ppp: 100 });
        const saved = await SerpentRun.findById(run.id).lean();
        assert.deepEqual([saved.status, saved.length, saved.worth], ["refunded", 0, 0]);
        const refund = await WalletTx.findOne({ user: player._id, reason: "serpentRefund" }).lean();
        assert.deepEqual([refund.pp, refund.ppp, String(refund.serpent)], [60, 40, run.id]);
        await assert.rejects(serpent.finishRun(player._id, run.id, { inputs, endTick: s.tick }), /That run is over/, "only once");
        assert.equal((await serpent.statusOf(player._id)).cashOutsLeft, 3, "no cash-out used");
    });

    test("a run from before there was a fingerprint is scored as ever", async () => {
        const player = await member();
        const { run, s, finish } = await playRun(player, 10, 42);
        await SerpentRun.updateOne({ _id: run.id }, { $set: { engine: null } });
        const { run: scored } = await finish();
        assert.deepEqual([scored.status, scored.length], ["finished", s.maxTail]);
    });

    test("an Endurance run the server was updated during: its entry back, out of the pot, and the day's play back", async () => {
        const player = await member({ pp: 1000, ppp: 0 });
        const potBefore = (await serpent.enduranceStatus(null)).pot;
        const { run, finish } = await enduranceRun(player, 31);
        assert.equal((await serpent.enduranceStatus(null)).pot, potBefore + 2000);
        await SerpentRun.updateOne({ _id: run.id }, { $set: { engine: "an older engine" } });
        await assert.rejects(finish(), /Your 1,000 PP entry is back/);
        assert.deepEqual(await walletOf(player), { pp: 1000, ppp: 0 });
        const status = await serpent.enduranceStatus(player._id);
        assert.deepEqual([status.pot, status.playsLeft, status.mine], [potBefore, 3, null]);
    });

    // ---- Endurance Mode ----

    // When round `round` pays out: its Monday at 12:00 in Helsinki.
    const paysAt = (round) => [9, 10].map((h) => new Date(`${round}T${String(h).padStart(2, "0")}:00:00Z`)).find((d) => playDay(d) === round && playDay(new Date(d - 1)) !== round);
    async function enduranceRun(user, seed) {
        const run = await serpent.startEnduranceRun(user._id);
        await SerpentRun.updateOne({ _id: run.id }, { $set: { seed, startedAt: new Date(Date.now() - 11 * 60 * 1000) } });
        const { s, inputs } = play(seed, { endurance: true });
        return { run, s, finish: () => serpent.finishRun(user._id, run.id, { inputs, endTick: s.tick }) };
    }

    test("Endurance Mode: 1,000 PP in (PP first), 1,000 more from the house, three a play day; scored on the round's standings, never cashed out", async () => {
        const round = enduranceRound(playDay());
        const before = (await serpent.enduranceStatus(null)).pot;
        const player = await member({ pp: 400, ppp: 5000 });
        const { run, s, finish } = await enduranceRun(player, 21);
        assert.deepEqual([run.mode, run.round, run.bet], ["endurance", round, 1000]);
        assert.deepEqual(await walletOf(player), { pp: 0, ppp: 4400 });
        assert.equal(await WalletTx.countDocuments({ user: player._id, reason: "serpentEnduranceEntry", serpent: run.id }), 1);

        const { run: scored, best } = await finish();
        assert.deepEqual([scored.status, scored.length, scored.reachTicks, scored.worth, best], ["entered", s.maxTail, s.maxTailTick, 0, null]);
        await assert.rejects(serpent.cashOut(player._id, run.id), /can't be cashed out/);
        await assert.rejects(serpent.discard(player._id, run.id), /That run is over/);

        await (await enduranceRun(player, 22)).finish();
        await (await enduranceRun(player, 23)).finish();
        await assert.rejects(serpent.startEnduranceRun(player._id), /3 Endurance runs today are used/);
        const status = await serpent.statusOf(player._id);
        assert.equal(status.endurance.playsLeft, 0);
        assert.equal(status.endurance.pot, before + 3 * 2000, "each run: its entry and the house's");
        assert.equal(status.endurance.mine.rank >= 1, true);
        assert.equal(status.cashOutsLeft, 3, "the normal game's cash-outs are untouched");
        assert.equal(status.best, 0, "Endurance runs aren't on the normal game's bests");
        assert.ok(!(await serpent.leaderboard()).some((row) => String(row.user._id) === String(player._id)));

        const poor = await member({ pp: 500, ppp: 0 });
        await assert.rejects(serpent.startEnduranceRun(poor._id), /need 1000 points/);
        assert.equal((await serpent.statusOf(poor._id)).endurance.playsLeft, 3, "a run that couldn't be paid for isn't one of the day's");
        await serpent.resetDay(player._id);
    });

    test("Endurance Mode standings: the longest, then the one that got there sooner, one a member; the pot to the best, in P-PP, once its Monday 12:00 comes", async () => {
        const round = enduranceRound(playDay());
        await SerpentRun.deleteMany({ mode: "endurance" });
        const [a, b, c] = [await member({ pp: 0, ppp: 3000 }), await member({ pp: 0, ppp: 3000 }), await member({ pp: 0, ppp: 3000 })];
        const runs = [];
        for (const [user, seed] of [[a, 31], [b, 32], [c, 33], [a, 34]]) {
            const played = await enduranceRun(user, seed);
            await played.finish();
            runs.push(played.run.id);
        }
        // a: 30 at 50 s and 28; b: 30 at 40 s; c: 31 at 90 s.
        const set = (id, length, reachTicks) => SerpentRun.updateOne({ _id: id }, { $set: { length, reachTicks } });
        await set(runs[0], 30, 6000);
        await set(runs[1], 30, 4800);
        await set(runs[2], 31, 10800);
        await set(runs[3], 28, 100);
        const status = await serpent.enduranceStatus(a._id);
        assert.deepEqual(status.standings.map((row) => [row.user.username, row.length, row.reachTicks]), [
            [c.username, 31, 10800],
            [b.username, 30, 4800],
            [a.username, 30, 6000],
        ]);
        assert.deepEqual([status.mine.rank, status.players, status.runs, status.pot], [3, 3, 4, 8000]);

        // Not yet: still before its Monday 12:00. Then, a run still being played holds it up.
        await serpent.settleEnduranceRounds(new Date(paysAt(round) - 60 * 1000));
        assert.equal(await SerpentRound.exists({ round }), null);
        const holding = await serpent.startEnduranceRun(b._id);
        await serpent.settleEnduranceRounds(paysAt(round));
        assert.equal(await SerpentRound.exists({ round }), null, "waits for the run still being played");
        await SerpentRun.updateOne({ _id: holding.id }, { $set: { status: "discarded" } });

        assert.ok((await serpent.settleEnduranceRounds(paysAt(round))) >= 1);
        assert.deepEqual(await walletOf(c), { pp: 0, ppp: 2000 + 10000 }, "all 5 runs' entries and the house's");
        const paid = await SerpentRound.findOne({ round }).lean();
        assert.deepEqual([paid.status, String(paid.winner), paid.pot, paid.players, paid.length], ["paid", String(c._id), 10000, 3, 31]);
        assert.equal((await WalletTx.findOne({ user: c._id, reason: "serpentEndurancePot" }).lean()).serpent.toString(), String(runs[2]));
        assert.equal(await serpent.settleEnduranceRounds(paysAt(round)), 0, "only ever once");
        assert.deepEqual(await walletOf(c), { pp: 0, ppp: 12000 });
        const until = async (check) => {
            for (let i = 0; i < 50 && !(await check()); i++) await new Promise((done) => setTimeout(done, 20));
        };
        await until(async () => (await Notification.countDocuments({ type: "serpentEndurance", actors: c._id })) === (await User.countDocuments()));
        assert.equal(await Notification.countDocuments({ type: "serpentEndurance", actors: c._id }), await User.countDocuments(), "every member hears");
        assert.equal((await serpent.enduranceStatus(a._id, round)).last.winner.username, c.username);

        // A round where nobody finished a run: its pot carries into the next one.
        const next = enduranceRound(round);
        await SerpentRun.create({ user: a._id, mode: "endurance", round: next, day: round, seed: 1, bet: 1000, status: "discarded" });
        await serpent.settleEnduranceRounds(paysAt(next));
        assert.deepEqual(
            await SerpentRound.findOne({ round: next }).select("-_id winner pot status").lean(),
            { winner: null, pot: 2000, status: "paid" }
        );
        assert.equal((await serpent.enduranceStatus(null, next)).pot, 2000, "carried into the round after");
    });
});
