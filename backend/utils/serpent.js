const crypto = require("crypto");
const mongoose = require("mongoose");
const User = require("../models/userModel");
const SerpentRun = require("../models/serpentRunModel");
const SerpentDay = require("../models/serpentDayModel");
const SerpentRound = require("../models/serpentRoundModel");
const { WalletError, changeWallet, playDay, spend } = require("./wallet");
const { splitPayout } = require("./forrest");
const { feedFromSerpent } = require("./jackpotFeed");
const { noteSerpentCashOut, noteSerpentBest, noteSerpentEnduranceWin } = require("./notify");
const { ENDURANCE, ENDURANCE_PER_RUN, SERPENT, enduranceRound, payoutFor, roundBefore } = require("../../shared/serpent/rules.js");
const engine = require("../../shared/serpent/engine.js");
const { engineFingerprint } = require("../../shared/serpent/fingerprint.js");

// Wormhole Serpent in the database: runs from start (the bet taken, the
// seed picked here) to finish (the page's inputs played again here:
// shared/serpent/engine.js replay, so the longest length is the server's),
// the day's cash-outs, and the best runs. Every balance change goes through
// utils/wallet.js. Everything a run loses goes to the Box Office Scratch
// jackpots (config/jackpotFeed.js): see letGo. Run like Forrest Bounce's
// (utils/forrest.js): the same day, cash-outs and free play.
//
// Endurance Mode (shared/serpent/rules.js ENDURANCE) is played the same way,
// with no red orbs: each run's entry and the house's match go in its
// round's pot, it's never cashed out, and every two weeks the round's
// longest serpent takes the pot (settleEnduranceRounds).

// `code`, if any, goes back with the message, for the page to act on
// (OUTDATED: reload).
class SerpentError extends Error {
    constructor(message, status = 400, code = null) {
        super(message);
        this.status = status;
        this.code = code;
    }
}

// ---- The engine the page plays ----
// The server scores a run by playing it again (shared/serpent/engine.js
// replay), so the page has to be running the same engine as the server. A
// page loaded before an update would play by the old rules and be scored
// by the new: a phone's 15 scored as 2. ENGINE is this server's engine
// fingerprint (shared/serpent/fingerprint.js); the page's build has its own
// and sends it with every run it starts (checkEngine). Each run keeps the
// one it started under, and a run the server was updated during is handed
// back instead of scored (finishRun).
const ENGINE = engineFingerprint();
const OUTDATED = "OUTDATED";

// Refuses to start a run for a page whose engine (`pageEngine`, what it
// sent; nothing, from a page older than the check) isn't the server's:
// before anything is taken.
function checkEngine(pageEngine) {
    if (pageEngine !== ENGINE) {
        throw new SerpentError("Wormhole Serpent has been updated. Reload the page to play the new version.", 409, OUTDATED);
    }
}

// A run can't have played more steps than the clock allows since it
// started, give or take this much (the page starts a moment after).
const SLACK_MS = 3000;
// The most steps a run of `mode` can play: 20 minutes, or Endurance Mode's 10.
const maxTicksOf = (mode) => (mode === "endurance" ? engine.ENDURANCE_MAX_TICKS : engine.MAX_TICKS);
// The inputs have to come back within this long of the start: a run lasts
// 20 minutes of play at most (Endurance Mode, 10), and the rest is for
// waiting to begin and pausing.
const lifetimeOf = (mode) => (maxTicksOf(mode) / engine.TICK_HZ) * 1000 + 25 * 60 * 1000;
const RUN_LIFETIME_MS = lifetimeOf("normal");
// A run still playing this long after it started is let go by the sweep.
const abandonedAfter = (mode) => lifetimeOf(mode) + 5 * 60 * 1000;
// Runs that aren't Endurance Mode's (from before it, they have no mode).
const NORMAL = { mode: { $ne: "endurance" } };

const isId = (id) => mongoose.isValidObjectId(id);

// How many of the site's best runs the start page shows.
const LEADERBOARD_SIZE = 10;
// The order runs rank in: the longest length, then the earlier run.
const BEST_FIRST = { length: -1, finishedAt: 1 };

// ---- The best runs ----
// Every run that was played (the server's replay gave it ticks: never one
// let go before it came back, or one faster than the clock), free play
// included. Endurance Mode's runs (no red orbs) have their own standings.

const bestRunOf = (filter) => SerpentRun.findOne({ ticks: { $gt: 0 }, ...NORMAL, ...filter }).sort(BEST_FIRST).select("length").lean();

// The site's best runs, best first, one a member (their best):
// [{ user, length, at }].
async function leaderboard(limit = LEADERBOARD_SIZE) {
    const rows = await SerpentRun.aggregate([
        { $match: { ticks: { $gt: 0 }, length: { $gt: 0 }, user: { $ne: null }, ...NORMAL } },
        { $sort: BEST_FIRST },
        { $group: { _id: "$user", length: { $first: "$length" }, at: { $first: "$finishedAt" } } },
        { $sort: { length: -1, at: 1 } },
        { $limit: limit },
    ]);
    const users = await User.find({ _id: { $in: rows.map((row) => row._id) } }).select("username avatarUrl").lean();
    const byId = new Map(users.map((user) => [String(user._id), user]));
    return rows.filter((row) => byId.has(String(row._id))).map((row) => ({ user: byId.get(String(row._id)), length: row.length, at: row.at }));
}

// Whether `run` (just played) beat a best: `site` if it beat every other
// run, `personal` if it beat a run they'd played before (a first run sets
// one quietly). `previous`: their best length before it (0: none).
async function bestsBeaten(userId, run) {
    const [mine, top] = await Promise.all([bestRunOf({ user: userId, _id: { $ne: run._id } }), bestRunOf({ _id: { $ne: run._id } })]);
    const previous = mine?.length ?? 0;
    return { personal: previous > 0 && run.length > previous, site: run.length > 0 && run.length > (top?.length ?? 0), previous };
}

function runView(run) {
    return {
        id: String(run._id),
        mode: run.mode ?? "normal",
        round: run.round ?? null,
        reachTicks: run.reachTicks ?? 0,
        bet: run.bet,
        free: run.free,
        status: run.status,
        length: run.length,
        speed: run.speed,
        eaten: run.eaten,
        endedBy: run.endedBy,
        worth: run.worth,
        startedAt: run.startedAt,
    };
}

// Everything the page shows: { pp, ppp, points (the two together),
// cashOutsLeft, best (their longest length), leaderboard, waiting (a scored
// run still to be cashed out or thrown away, after a refresh), endurance
// (Endurance Mode: enduranceStatus), engine (the server's engine
// fingerprint: a page with another one is out of date and reloads) }.
async function statusOf(userId, day = playDay()) {
    const [user, today, best, top, waiting, endurance] = await Promise.all([
        User.findById(userId).select("wallet").lean(),
        SerpentDay.findOne({ user: userId, day }).select("cashOuts").lean(),
        bestRunOf({ user: userId }),
        leaderboard(),
        SerpentRun.findOne({ user: userId, status: "finished", ...NORMAL }).sort({ finishedAt: -1 }).lean(),
        enduranceStatus(userId, day),
    ]);
    return {
        pp: user?.wallet?.pp ?? 0,
        ppp: user?.wallet?.ppp ?? 0,
        points: (user?.wallet?.pp ?? 0) + (user?.wallet?.ppp ?? 0),
        cashOutsLeft: Math.max(0, SERPENT.cashOutsPerDay - (today?.cashOuts ?? 0)),
        best: best?.length ?? 0,
        leaderboard: top,
        waiting: waiting ? runView(waiting) : null,
        endurance,
        engine: ENGINE,
    };
}

// ---- Endurance Mode ----

const ENDURANCE_FIRST = { length: -1, reachTicks: 1, finishedAt: 1 };

// The runs whose entries are in round `round`'s pot: all of them but any
// handed back (refundRun).
const potRuns = (round) => ({ mode: "endurance", round, status: { $ne: "refunded" } });

// A round's standings, best first, one a member (their best run): the
// longest, then the one that got there soonest, then the one played
// first. [{ user (an id), run, length, reachTicks }]. Members who've left
// aren't on them.
async function standingsOf(round) {
    const rows = await SerpentRun.aggregate([
        { $match: { mode: "endurance", round, status: "entered", user: { $ne: null } } },
        { $sort: ENDURANCE_FIRST },
        { $group: { _id: "$user", run: { $first: "$_id" }, length: { $first: "$length" }, reachTicks: { $first: "$reachTicks" }, at: { $first: "$finishedAt" } } },
        { $sort: { length: -1, reachTicks: 1, at: 1 } },
    ]);
    const there = new Set((await User.find({ _id: { $in: rows.map((row) => row._id) } }).distinct("_id")).map(String));
    return rows.filter((row) => there.has(String(row._id))).map((row) => ({ user: row._id, run: row.run, length: row.length, reachTicks: row.reachTicks }));
}

// What the round before `round` left in the pot: all of it, if nobody won
// it (no run finished), once it's been settled.
async function carriedInto(round) {
    const before = roundBefore(round);
    const settled = before ? await SerpentRound.findOne({ round: before }).select("pot winner").lean() : null;
    return settled && !settled.winner ? settled.pot : 0;
}

// Endurance Mode on the page: { entry, playsPerDay, playsLeft (today's),
// round (the Monday it pays out on), pot, runs, players, standings (the top
// 10: { user, length, reachTicks }), mine (their place: { rank, length,
// reachTicks }, or null), last (the last round won: { round, winner, pot,
// length }) }.
async function enduranceStatus(userId, day = playDay()) {
    const round = enduranceRound(day);
    const [today, runs, rows, carried, last] = await Promise.all([
        userId ? SerpentDay.findOne({ user: userId, day }).select("endurance").lean() : null,
        SerpentRun.countDocuments(potRuns(round)),
        standingsOf(round),
        carriedInto(round),
        SerpentRound.findOne({ status: "paid", winner: { $ne: null } }).sort({ round: -1 }).populate("winner", "username avatarUrl").lean(),
    ]);
    const top = rows.slice(0, LEADERBOARD_SIZE);
    const users = await User.find({ _id: { $in: top.map((row) => row.user) } }).select("username avatarUrl").lean();
    const byId = new Map(users.map((user) => [String(user._id), user]));
    const mine = userId ? rows.findIndex((row) => String(row.user) === String(userId)) : -1;
    return {
        entry: ENDURANCE.entry,
        playsPerDay: ENDURANCE.playsPerDay,
        playsLeft: Math.max(0, ENDURANCE.playsPerDay - (today?.endurance ?? 0)),
        round,
        pot: runs * ENDURANCE_PER_RUN + carried,
        runs,
        players: rows.length,
        standings: top.map((row) => ({ user: byId.get(String(row.user)), length: row.length, reachTicks: row.reachTicks })),
        mine: mine >= 0 ? { rank: mine + 1, length: rows[mine].length, reachTicks: rows[mine].reachTicks } : null,
        last: last?.winner ? { round: last.round, winner: last.winner, pot: last.pot, length: last.length } : null,
    };
}

// Starts an Endurance Mode run: one of today's plays (three a play day),
// and the entry (PP first, then P-PP), which goes in the pot with the
// house's match. An Endurance run of theirs still playing is let go (its
// entry stays in the pot). Resolves to the run, with its seed.
async function startEnduranceRun(userId) {
    const day = playDay();
    const round = enduranceRound(day);
    try {
        await SerpentDay.updateOne(
            { user: userId, day, $or: [{ endurance: { $lt: ENDURANCE.playsPerDay } }, { endurance: { $exists: false } }] },
            { $inc: { endurance: 1 } },
            { upsert: true }
        );
    } catch (error) {
        // The day's there, but full: the upsert tried to make another.
        if (error.code === 11000) throw new SerpentError(`Your ${ENDURANCE.playsPerDay} Endurance runs today are used. More at 12:00.`, 409);
        throw error;
    }

    const id = new mongoose.Types.ObjectId();
    let taken;
    try {
        taken = await spend(userId, ENDURANCE.entry, { reason: "serpentEnduranceEntry", serpent: id });
    } catch (error) {
        await SerpentDay.updateOne({ user: userId, day, endurance: { $gt: 0 } }, { $inc: { endurance: -1 } });
        throw error;
    }
    await SerpentRun.updateMany({ user: userId, mode: "endurance", status: "playing" }, { $set: { status: "discarded", finishedAt: new Date() } });
    const run = await SerpentRun.create({
        _id: id,
        user: userId,
        mode: "endurance",
        round,
        day,
        seed: crypto.randomInt(0, 0x7fffffff),
        bet: ENDURANCE.entry,
        paid: { pp: 0 - taken.pp, ppp: 0 - taken.ppp },
        engine: ENGINE,
    });
    return { ...runView(run), seed: run.seed };
}

// Pays round `round` out, if none of its runs is still being played:
// everything in its pot, in P-PP, to its longest serpent, and every member
// hears. Nobody finished a run in it: the pot carries into the next round.
// Resolves to false if it has to wait.
async function settleRound(round, now = new Date()) {
    if (await SerpentRun.exists({ mode: "endurance", round, status: "playing" })) return false;
    const [runs, rows, carried] = await Promise.all([SerpentRun.countDocuments(potRuns(round)), standingsOf(round), carriedInto(round)]);
    const pot = runs * ENDURANCE_PER_RUN + carried;
    const top = rows[0] ?? null;
    let claimed;
    try {
        claimed = await SerpentRound.create({
            round,
            pot,
            carried,
            runs,
            players: rows.length,
            winner: top?.user ?? null,
            run: top?.run ?? null,
            length: top?.length ?? 0,
            reachTicks: top?.reachTicks ?? 0,
        });
    } catch (error) {
        // Settled already, by another call.
        if (error.code === 11000) return true;
        throw error;
    }
    if (top && pot > 0) await changeWallet(top.user, () => ({ pp: 0, ppp: pot }), { reason: "serpentEndurancePot", serpent: top.run });
    await SerpentRound.updateOne({ _id: claimed._id }, { $set: { status: "paid", paidAt: now } });
    if (top) {
        noteSerpentEnduranceWin(top.user, { pot, length: top.length, players: rows.length }).catch((error) =>
            console.error("Wormhole Serpent couldn't send an Endurance win:", error)
        );
    }
    return true;
}

// Every minute (jobs/serpentSweep.js): every round whose Monday 12:00 has
// come is paid out, in order (a round waits for its runs still being
// played, and the ones after it wait for it, for what it carries).
// Resolves to how many were.
async function settleEnduranceRounds(now = new Date()) {
    const today = playDay(now);
    const latest = await SerpentRound.findOne().sort({ round: -1 }).select("round").lean();
    let count = 0;
    for (let round = latest ? enduranceRound(latest.round) : ENDURANCE.firstPayout; round <= today; round = enduranceRound(round)) {
        if (!(await settleRound(round, now))) break;
        count += 1;
    }
    return count;
}

// ---- A run ----

// What a run lost: what its bet took, less what came back (`back`: a
// cash-out's payout). Free play loses nothing.
const lostBy = (run, back = 0) => Math.max(0, (run.paid?.pp ?? 0) + (run.paid?.ppp ?? 0) - back);

// Lets a run go (discarded, with `set`) if it's still as `filter` says, and
// its whole bet goes to the scratch jackpots. Only the call that lets it go
// feeds them, so a bet is only ever fed once. Resolves to the run, or null.
// An Endurance Mode run's entry stays in its round's pot instead.
async function letGo(filter, set = {}) {
    const run = await SerpentRun.findOneAndUpdate(filter, { $set: { ...set, status: "discarded" } }, { new: true }).lean();
    if (run && run.mode !== "endurance") await feedFromSerpent(lostBy(run));
    return run;
}

// Starts a run: `bet` one of the bets (at most 1000, taken now, PP first,
// then P-PP), or 0 for free play, which only opens once the day's
// cash-outs are used. Any run they had waiting is let go. Resolves to the
// run, with its seed for the page to play.
async function startRun(userId, bet) {
    const free = bet === 0;
    if (!free && (!SERPENT.bets.includes(bet) || bet > SERPENT.maxBet)) {
        throw new SerpentError(`Pick one of the bets: ${SERPENT.bets.map((b) => b.toLocaleString("en-US")).join(", ")} PP.`);
    }
    const day = playDay();
    const today = await SerpentDay.findOne({ user: userId, day }).select("cashOuts").lean();
    const used = today?.cashOuts ?? 0;
    if (free && used < SERPENT.cashOutsPerDay) throw new SerpentError(`Free play opens once your ${SERPENT.cashOutsPerDay} cash-outs today are used.`, 409);
    if (!free && used >= SERPENT.cashOutsPerDay) throw new SerpentError(`Your ${SERPENT.cashOutsPerDay} cash-outs today are used: free play until 12:00.`, 409);

    const waiting = await SerpentRun.find({ user: userId, status: { $in: ["playing", "finished"] }, ...NORMAL }).select("_id").lean();
    for (const { _id } of waiting) await letGo({ _id, status: { $in: ["playing", "finished"] } });

    const id = new mongoose.Types.ObjectId();
    let paid = { pp: 0, ppp: 0 };
    if (!free) {
        const taken = await spend(userId, bet, { reason: "serpentBet", serpent: id });
        paid = { pp: 0 - taken.pp, ppp: 0 - taken.ppp };
    }
    const run = await SerpentRun.create({ _id: id, user: userId, day, seed: crypto.randomInt(0, 0x7fffffff), bet, free, paid, engine: ENGINE });
    return { ...runView(run), seed: run.seed };
}

// Hands back a run still playing, as if it had never been played: its bet
// (or Endurance entry, out of the pot, and the day's play) returned in the
// coins it was paid in, and nothing fed to the jackpots. For a run the
// server was updated during (finishRun). Resolves to the run, or null if
// it wasn't still playing.
async function refundRun(run, now = new Date()) {
    const refunded = await SerpentRun.findOneAndUpdate({ _id: run._id, status: "playing" }, { $set: { status: "refunded", finishedAt: now } }, { new: true }).lean();
    if (!refunded) return null;
    const back = { pp: refunded.paid?.pp ?? 0, ppp: refunded.paid?.ppp ?? 0 };
    if (back.pp + back.ppp > 0) await changeWallet(refunded.user, () => back, { reason: "serpentRefund", serpent: refunded._id });
    if (refunded.mode === "endurance") {
        await SerpentDay.updateOne({ user: refunded.user, day: refunded.day, endurance: { $gt: 0 } }, { $inc: { endurance: -1 } });
    }
    return refunded;
}

// The inputs the page sends (engine.js encodeInput: step × 16 + a turn,
// an arrow held, let go, or the cheat): whole numbers, real codes, steps in order,
// never past the end (`maxTicks`), and no more than a few a step.
function checkInputs(inputs, endTick, maxTicks = engine.MAX_TICKS) {
    const bad = () => new SerpentError("That run doesn't add up.");
    if (!Number.isInteger(endTick) || endTick < 1 || endTick > maxTicks) throw bad();
    if (!Array.isArray(inputs) || inputs.length > endTick * 4) throw bad();
    for (let i = 0; i < inputs.length; i++) {
        const value = inputs[i];
        if (!Number.isInteger(value) || value < 0 || engine.inputCode(value) > engine.CHEAT || engine.inputTick(value) >= endTick) throw bad();
        if (i > 0 && engine.inputTick(value) < engine.inputTick(inputs[i - 1])) throw bad();
    }
}

// A run is over on the page: `inputs` (its turns, and arrows held and let
// go) and `endTick` (the steps it played).
// A run started under another engine (the server was updated while it was
// being played) can't be played again here as it was played there: it's
// handed back (refundRun) and refused with a 409 (code OUTDATED).
// Played again here: that's the longest length, and what it's worth. A new
// best (theirs, or the site's) goes out to every member. An Endurance Mode
// run goes on its round's standings instead (best: null).
// Resolves to { run, best: { personal, site, previous } }.
async function finishRun(userId, runId, { inputs, endTick } = {}, now = new Date()) {
    if (!isId(runId)) throw new SerpentError("That run is over.", 404);
    const run = await SerpentRun.findOne({ _id: runId, user: userId, status: "playing" }).lean();
    if (!run) throw new SerpentError("That run is over.", 404);
    const endurance = run.mode === "endurance";
    // Runs from before there was a fingerprint have none: scored as ever.
    if (run.engine && run.engine !== ENGINE) {
        if (!(await refundRun(run, now))) throw new SerpentError("That run is over.", 404);
        const what = endurance ? "entry" : "bet";
        const back = run.free ? "" : ` Your ${run.bet.toLocaleString("en-US")} PP ${what} is back.`;
        throw new SerpentError(`Wormhole Serpent was updated during your run, so it can't be scored.${back} Reload the page to play the new version.`, 409, OUTDATED);
    }
    checkInputs(inputs, endTick, maxTicksOf(run.mode));

    const elapsed = now.getTime() - run.startedAt.getTime();
    const tooFast = (endTick / engine.TICK_HZ) * 1000 > elapsed + SLACK_MS;
    if (tooFast || elapsed > lifetimeOf(run.mode)) {
        await letGo({ _id: run._id, status: "playing" }, { finishedAt: now });
        throw new SerpentError(tooFast ? "That run went faster than the clock, so it doesn't count." : "That run took too long to come back, so it doesn't count.", 409);
    }

    const result = engine.replay({ seed: run.seed, inputs, endTick, endurance });
    const finished = await SerpentRun.findOneAndUpdate(
        { _id: run._id, status: "playing" },
        {
            $set: {
                // Free play is never cashed out: nothing to wait for.
                status: endurance ? "entered" : run.free ? "discarded" : "finished",
                finishedAt: now,
                ticks: result.ticks,
                inputs: inputs.length,
                length: result.length,
                reachTicks: result.reachTicks,
                speed: result.speed,
                eaten: result.eaten,
                endedBy: result.over ? result.endedBy : "stopped",
                worth: run.free || endurance ? 0 : payoutFor(run.bet, result.length, result.speed),
            },
        },
        { new: true }
    ).lean();
    if (!finished) throw new SerpentError("That run is over.", 404);
    if (endurance) return { run: runView(finished), best: null };

    const best = await bestsBeaten(userId, finished);
    if (best.site || best.personal) {
        noteSerpentBest(userId, { length: finished.length, previous: best.previous, site: best.site }).catch((error) =>
            console.error("Wormhole Serpent couldn't send a best:", error)
        );
    }
    return { run: runView(finished), best };
}

// Cashes a scored run out: one of today's cash-outs, and what it's worth
// (its longest length × 0.35 × the bet). Their followers hear what they
// won or lost (every member, for 5 times the bet or more). Less back than
// the bet: the difference goes to the scratch jackpots.
async function cashOut(userId, runId) {
    if (!isId(runId)) throw new SerpentError("That run can't be cashed out.", 404);
    const run = await SerpentRun.findOne({ _id: runId, user: userId, status: "finished", free: false }).lean();
    if (!run) throw new SerpentError("That run can't be cashed out.", 404);

    const day = playDay();
    try {
        await SerpentDay.updateOne({ user: userId, day, cashOuts: { $lt: SERPENT.cashOutsPerDay } }, { $inc: { cashOuts: 1 } }, { upsert: true });
    } catch (error) {
        // The day's there, but full: the upsert tried to make another.
        if (error.code === 11000) throw new SerpentError(`Your ${SERPENT.cashOutsPerDay} cash-outs today are used. More at 12:00.`, 409);
        throw error;
    }

    const total = run.worth;
    const payout = splitPayout(run.paid, total);
    const cashed = await SerpentRun.findOneAndUpdate({ _id: run._id, status: "finished" }, { $set: { status: "cashed", payout } }, { new: true }).lean();
    if (!cashed) {
        await SerpentDay.updateOne({ user: userId, day, cashOuts: { $gt: 0 } }, { $inc: { cashOuts: -1 } });
        throw new SerpentError("That run can't be cashed out.", 404);
    }
    if (total > 0) await changeWallet(userId, () => payout, { reason: "serpentCashOut", serpent: run._id });
    await feedFromSerpent(lostBy(cashed, total));

    noteSerpentCashOut(cashed, total).catch((error) => console.error("Wormhole Serpent couldn't send a cash-out:", error));
    return { run: runView(cashed), payout: total };
}

// Throws a scored run away: no points, and the cash-out kept. Its bet goes
// to the scratch jackpots.
async function discard(userId, runId) {
    if (!isId(runId)) throw new SerpentError("That run is over.", 404);
    const run = await letGo({ _id: runId, user: userId, status: "finished" });
    if (!run) throw new SerpentError("That run is over.", 404);
    return runView(run);
}

// Every 10 minutes (jobs/serpentSweep.js): runs nobody came back to finish
// are let go, their bets to the scratch jackpots (Endurance Mode's entries
// stay in the pot). Resolves to how many.
async function sweepSerpentRuns(now = Date.now()) {
    const stale = await SerpentRun.find({
        status: "playing",
        $or: [
            { mode: "endurance", startedAt: { $lt: new Date(now - abandonedAfter("endurance")) } },
            { ...NORMAL, startedAt: { $lt: new Date(now - abandonedAfter("normal")) } },
        ],
    })
        .select("_id")
        .lean();
    let count = 0;
    for (const { _id } of stale) {
        if (await letGo({ _id, status: "playing" }, { finishedAt: new Date(now) })) count += 1;
    }
    return count;
}

// ---- Their data, and leaving ----

async function serpentDataOf(userId) {
    const [runs, days] = await Promise.all([
        SerpentRun.find({ user: userId }).sort({ startedAt: -1 }).select("-seed -user -__v").lean(),
        SerpentDay.find({ user: userId }).sort({ day: -1 }).select("day cashOuts -_id").lean(),
    ]);
    return { runs, days };
}

// Their Endurance Mode runs stay, with nobody's name on them, so what they
// put in a round's pot stays in it.
async function forgetSerpentPlayer(userId) {
    await Promise.all([
        SerpentRun.deleteMany({ user: userId, ...NORMAL }),
        SerpentRun.updateMany({ user: userId, mode: "endurance" }, { $set: { user: null } }),
        SerpentDay.deleteMany({ user: userId }),
    ]);
}

// Developer tool only (routes/serpentRouter.js): today's cash-outs and
// Endurance runs back.
function resetDay(userId, day = playDay()) {
    return SerpentDay.deleteOne({ user: userId, day });
}

module.exports = {
    SerpentError,
    WalletError,
    statusOf,
    leaderboard,
    enduranceStatus,
    startEnduranceRun,
    checkEngine,
    refundRun,
    ENGINE,
    OUTDATED,
    settleEnduranceRounds,
    startRun,
    finishRun,
    cashOut,
    discard,
    sweepSerpentRuns,
    serpentDataOf,
    forgetSerpentPlayer,
    resetDay,
    RUN_LIFETIME_MS,
};
