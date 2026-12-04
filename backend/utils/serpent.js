const crypto = require("crypto");
const mongoose = require("mongoose");
const User = require("../models/userModel");
const SerpentRun = require("../models/serpentRunModel");
const SerpentDay = require("../models/serpentDayModel");
const { WalletError, changeWallet, playDay, spend } = require("./wallet");
const { splitPayout } = require("./forrest");
const { feedFromSerpent } = require("./jackpotFeed");
const { noteSerpentCashOut, noteSerpentBest } = require("./notify");
const { SERPENT, payoutFor } = require("../../shared/serpent/rules.js");
const engine = require("../../shared/serpent/engine.js");

// Wormhole Serpent in the database: runs from start (the bet taken, the
// seed picked here) to finish (the page's inputs played again here:
// shared/serpent/engine.js replay, so the longest length is the server's),
// the day's cash-outs, and the best runs. Every balance change goes through
// utils/wallet.js. Everything a run loses goes to the Box Office Scratch
// jackpots (config/jackpotFeed.js): see letGo. Run like Forrest Bounce's
// (utils/forrest.js): the same day, cash-outs and free play.

class SerpentError extends Error {
    constructor(message, status = 400) {
        super(message);
        this.status = status;
    }
}

// A run can't have played more steps than the clock allows since it
// started, give or take this much (the page starts a moment after).
const SLACK_MS = 3000;
// The inputs have to come back within this long of the start: a run lasts
// 20 minutes of play at most, and the rest is for waiting to begin and
// pausing.
const RUN_LIFETIME_MS = (engine.MAX_TICKS / engine.TICK_HZ) * 1000 + 25 * 60 * 1000;
// A run still playing this long after it started is let go by the sweep.
const ABANDONED_MS = RUN_LIFETIME_MS + 5 * 60 * 1000;

const isId = (id) => mongoose.isValidObjectId(id);

// How many of the site's best runs the start page shows.
const LEADERBOARD_SIZE = 10;
// The order runs rank in: the longest length, then the earlier run.
const BEST_FIRST = { length: -1, finishedAt: 1 };

// ---- The best runs ----
// Every run that was played (the server's replay gave it ticks: never one
// let go before it came back, or one faster than the clock), free play
// included.

const bestRunOf = (filter) => SerpentRun.findOne({ ticks: { $gt: 0 }, ...filter }).sort(BEST_FIRST).select("length").lean();

// The site's best runs, best first, one a member (their best):
// [{ user, length, at }].
async function leaderboard(limit = LEADERBOARD_SIZE) {
    const rows = await SerpentRun.aggregate([
        { $match: { ticks: { $gt: 0 }, length: { $gt: 0 }, user: { $ne: null } } },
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
// run still to be cashed out or thrown away, after a refresh) }.
async function statusOf(userId, day = playDay()) {
    const [user, today, best, top, waiting] = await Promise.all([
        User.findById(userId).select("wallet").lean(),
        SerpentDay.findOne({ user: userId, day }).select("cashOuts").lean(),
        bestRunOf({ user: userId }),
        leaderboard(),
        SerpentRun.findOne({ user: userId, status: "finished" }).sort({ finishedAt: -1 }).lean(),
    ]);
    return {
        pp: user?.wallet?.pp ?? 0,
        ppp: user?.wallet?.ppp ?? 0,
        points: (user?.wallet?.pp ?? 0) + (user?.wallet?.ppp ?? 0),
        cashOutsLeft: Math.max(0, SERPENT.cashOutsPerDay - (today?.cashOuts ?? 0)),
        best: best?.length ?? 0,
        leaderboard: top,
        waiting: waiting ? runView(waiting) : null,
    };
}

// ---- A run ----

// What a run lost: what its bet took, less what came back (`back`: a
// cash-out's payout). Free play loses nothing.
const lostBy = (run, back = 0) => Math.max(0, (run.paid?.pp ?? 0) + (run.paid?.ppp ?? 0) - back);

// Lets a run go (discarded, with `set`) if it's still as `filter` says, and
// its whole bet goes to the scratch jackpots. Only the call that lets it go
// feeds them, so a bet is only ever fed once. Resolves to the run, or null.
async function letGo(filter, set = {}) {
    const run = await SerpentRun.findOneAndUpdate(filter, { $set: { ...set, status: "discarded" } }, { new: true }).lean();
    if (run) await feedFromSerpent(lostBy(run));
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

    const waiting = await SerpentRun.find({ user: userId, status: { $in: ["playing", "finished"] } }).select("_id").lean();
    for (const { _id } of waiting) await letGo({ _id, status: { $in: ["playing", "finished"] } });

    const id = new mongoose.Types.ObjectId();
    let paid = { pp: 0, ppp: 0 };
    if (!free) {
        const taken = await spend(userId, bet, { reason: "serpentBet", serpent: id });
        paid = { pp: 0 - taken.pp, ppp: 0 - taken.ppp };
    }
    const run = await SerpentRun.create({ _id: id, user: userId, day, seed: crypto.randomInt(0, 0x7fffffff), bet, free, paid });
    return { ...runView(run), seed: run.seed };
}

// The inputs the page sends (engine.js encodeInput: step × 16 + a turn,
// an arrow held, let go, or the cheat): whole numbers, real codes, steps in order,
// never past the end, and no more than a few a step.
function checkInputs(inputs, endTick) {
    const bad = () => new SerpentError("That run doesn't add up.");
    if (!Number.isInteger(endTick) || endTick < 1 || endTick > engine.MAX_TICKS) throw bad();
    if (!Array.isArray(inputs) || inputs.length > endTick * 4) throw bad();
    for (let i = 0; i < inputs.length; i++) {
        const value = inputs[i];
        if (!Number.isInteger(value) || value < 0 || engine.inputCode(value) > engine.CHEAT || engine.inputTick(value) >= endTick) throw bad();
        if (i > 0 && engine.inputTick(value) < engine.inputTick(inputs[i - 1])) throw bad();
    }
}

// A run is over on the page: `inputs` (its turns, and arrows held and let
// go) and `endTick` (the steps it played).
// Played again here: that's the longest length, and what it's worth. A new
// best (theirs, or the site's) goes out to every member.
// Resolves to { run, best: { personal, site, previous } }.
async function finishRun(userId, runId, { inputs, endTick } = {}, now = new Date()) {
    if (!isId(runId)) throw new SerpentError("That run is over.", 404);
    checkInputs(inputs, endTick);
    const run = await SerpentRun.findOne({ _id: runId, user: userId, status: "playing" }).lean();
    if (!run) throw new SerpentError("That run is over.", 404);

    const elapsed = now.getTime() - run.startedAt.getTime();
    const tooFast = (endTick / engine.TICK_HZ) * 1000 > elapsed + SLACK_MS;
    if (tooFast || elapsed > RUN_LIFETIME_MS) {
        await letGo({ _id: run._id, status: "playing" }, { finishedAt: now });
        throw new SerpentError(tooFast ? "That run went faster than the clock, so it doesn't count." : "That run took too long to come back, so it doesn't count.", 409);
    }

    const result = engine.replay({ seed: run.seed, inputs, endTick });
    const finished = await SerpentRun.findOneAndUpdate(
        { _id: run._id, status: "playing" },
        {
            $set: {
                // Free play is never cashed out: nothing to wait for.
                status: run.free ? "discarded" : "finished",
                finishedAt: now,
                ticks: result.ticks,
                inputs: inputs.length,
                length: result.length,
                speed: result.speed,
                eaten: result.eaten,
                endedBy: result.over ? result.endedBy : "stopped",
                worth: run.free ? 0 : payoutFor(run.bet, result.length, result.speed),
            },
        },
        { new: true }
    ).lean();
    if (!finished) throw new SerpentError("That run is over.", 404);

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
// are let go, their bets to the scratch jackpots. Resolves to how many.
async function sweepSerpentRuns(now = Date.now()) {
    const stale = await SerpentRun.find({ status: "playing", startedAt: { $lt: new Date(now - ABANDONED_MS) } }).select("_id").lean();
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

async function forgetSerpentPlayer(userId) {
    await Promise.all([SerpentRun.deleteMany({ user: userId }), SerpentDay.deleteMany({ user: userId })]);
}

// Developer tool only (routes/serpentRouter.js): today's cash-outs back.
function resetDay(userId, day = playDay()) {
    return SerpentDay.deleteOne({ user: userId, day });
}

module.exports = {
    SerpentError,
    WalletError,
    statusOf,
    leaderboard,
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
