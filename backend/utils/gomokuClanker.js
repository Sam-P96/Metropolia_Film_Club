const crypto = require("crypto");
const GomokuClankerGame = require("../models/gomokuClankerGameModel");
const WalletTx = require("../models/walletTxModel");
const { WalletError, changeWallet, credit, spend } = require("./wallet");
const { feedFromGomokuClanker } = require("./jackpotFeed");
const { MoveError, placeStone, resign } = require("../games/gomoku/engine");
const clankerPool = require("../games/gomoku/clankerPool");
const { itemsOfKind } = require("../../shared/gomoku/catalogue.js");
const { CLANKER_STAKE, DEFAULT_SIZE, boardOf, formatPoints } = require("../../shared/gomoku/rules.js");
const { botPrize, clankerStarts } = require("../../shared/farkle/rules.js");

// Infinite Gomoku against Clanker, for PP (routes/gomokuRouter.js /clanker).
// The member puts up a stake (shared/gomoku/rules.js CLANKER_STAKE), the
// server rolls the die for who starts (1 to 3, Clanker), and plays
// Clanker's moves itself (games/gomoku/clankerPool.js: the same Clanker as
// Play For Fun's), so nobody can play its moves for it. Beating it pays
// botPrize, in P-PP: 150% of the stake if they started, 200% if Clanker
// did. A draw gives the stake back. A loss (five in a row, giving up, or
// three days without a move) loses it, and `gomokuClanker` of it goes to
// the Box Office Scratch jackpots (config/jackpotFeed.js).

const IDLE_LIMIT_MS = 3 * 24 * 60 * 60 * 1000;
const STUCK_STARTING_MS = 10 * 60 * 1000;

const GAME_FIELDS = ["moves", "current", "status", "winner", "winLine", "endedBy"];
const gameOf = (doc) => Object.fromEntries([["size", doc.size], ...GAME_FIELDS.map((field) => [field, doc[field]])]);

// A game as the page gets it.
function gameView(doc) {
    const mySeat = 1 - doc.clankerSeat;
    const over = doc.status === "over";
    const draw = over && (doc.winner === null || doc.winner === undefined);
    return {
        _id: String(doc._id),
        status: doc.status,
        version: doc.version,
        size: doc.size,
        stake: doc.stake,
        prize: doc.prize,
        firstRoll: doc.firstRoll,
        clankerSeat: doc.clankerSeat,
        mySeat,
        clankerLook: doc.clankerLook,
        moves: doc.moves.map(({ x, y, seat }) => ({ x, y, seat })),
        current: doc.current,
        winner: doc.winner ?? null,
        winLine: doc.winLine ?? [],
        endedBy: doc.endedBy,
        // How it went: won (the prize, in P-PP), a draw (the stake back), or lost.
        outcome: !over ? null : draw ? "draw" : doc.winner === mySeat ? "won" : "lost",
        forfeitAt: doc.status === "active" ? new Date(new Date(doc.lastMoveAt).getTime() + IDLE_LIMIT_MS) : null,
    };
}

// Pays out a finished game, once (it's claimed first, settled false -> true;
// let go again if paying fails, for the sweep to try later).
async function settleGame(gameId) {
    const doc = await GomokuClankerGame.findOneAndUpdate({ _id: gameId, status: "over", settled: false }, { $set: { settled: true } }, { returnDocument: "after" }).lean();
    if (!doc) return;
    const mySeat = 1 - doc.clankerSeat;
    try {
        if (doc.winner === mySeat) await credit(doc.user, doc.prize, { reason: "gomokuWin", gomoku: doc._id });
        else if (doc.winner === null || doc.winner === undefined) {
            const paid = { pp: doc.paid?.pp ?? 0, ppp: doc.paid?.ppp ?? 0 };
            if (paid.pp + paid.ppp > 0) await changeWallet(doc.user, () => paid, { reason: "gomokuRefund", gomoku: doc._id });
        } else await feedFromGomokuClanker(doc.stake);
    } catch (error) {
        if (error instanceof WalletError && error.status === 404) return;
        await GomokuClankerGame.updateOne({ _id: doc._id }, { $set: { settled: false } });
        throw error;
    }
}

async function settleSafely(gameId) {
    try {
        await settleGame(gameId);
    } catch (error) {
        console.error(`Couldn't pay out Gomoku game ${gameId} against Clanker yet:`, error.message);
    }
}

// Saves `game` onto `doc` if nobody has changed it since (the same
// version), paying it out if it's over. Resolves to the saved game, or null.
async function saveGame(doc, game, now = new Date()) {
    const set = { lastMoveAt: now };
    for (const field of GAME_FIELDS) set[field] = game[field];
    const update = { $set: set, $inc: { version: 1 } };
    if (game.status === "over") {
        set.endedAt = now;
        update.$unset = { openFor: 1 };
    }
    const saved = await GomokuClankerGame.findOneAndUpdate({ _id: doc._id, version: doc.version, status: "active" }, update, { returnDocument: "after" }).lean();
    if (saved?.status === "over") await settleSafely(saved._id);
    return saved;
}

// A game three days without a move: the member loses. Resolves to the game as it is now.
async function expireIfIdle(doc, now = Date.now()) {
    if (doc.status !== "active" || new Date(doc.lastMoveAt).getTime() + IDLE_LIMIT_MS > now) return doc;
    const ended = await saveGame(doc, resign(gameOf(doc), 1 - doc.clankerSeat, "forfeit"), new Date(now));
    return ended ?? (await GomokuClankerGame.findById(doc._id).lean());
}

// Their game against Clanker going now, or null.
async function openGameOf(userId, now = Date.now()) {
    const doc = await GomokuClankerGame.findOne({ user: userId, status: "active" }).lean();
    if (!doc) return null;
    const current = await expireIfIdle(doc, now);
    return current?.status === "active" ? current : null;
}

// Starts a game for `stake`. `random(a, b)`: a to b - 1 (crypto.randomInt;
// tests pass their own), `think`: Clanker's move (the worker; tests too).
async function startGame(userId, stake, { random = crypto.randomInt, think = clankerPool.think, now = new Date() } = {}) {
    if (!Number.isInteger(stake) || stake < CLANKER_STAKE.min || stake > CLANKER_STAKE.max) {
        throw new MoveError(`Stakes against Clanker are ${CLANKER_STAKE.min} to ${formatPoints(CLANKER_STAKE.max)} points.`);
    }
    if (await openGameOf(userId, now.getTime())) throw new MoveError("You already have a game going against Clanker. Finish it or give up first.", 409);

    let doc;
    try {
        doc = await GomokuClankerGame.create({ user: userId, openFor: userId, size: DEFAULT_SIZE, stake });
    } catch (error) {
        if (error.code === 11000) throw new MoveError("You already have a game going against Clanker. Finish it or give up first.", 409);
        throw error;
    }

    let taken;
    try {
        taken = await spend(userId, stake, { reason: "gomokuBet", gomoku: doc._id });
    } catch (error) {
        await GomokuClankerGame.deleteOne({ _id: doc._id });
        throw error;
    }

    // Who starts: a die rolled here (there are points on it).
    const firstRoll = random(1, 7);
    const clankerFirst = clankerStarts(firstRoll);
    const clankerSeat = clankerFirst ? 0 : 1;
    let game = { size: DEFAULT_SIZE, moves: [], current: 0, status: "active", winner: null, winLine: [], endedBy: null };
    if (clankerFirst) {
        const [x, y] = await think(boardOf(DEFAULT_SIZE, []), DEFAULT_SIZE, clankerSeat);
        game = placeStone(game, clankerSeat, x, y, now);
    }
    const pick = (kind) => {
        const items = itemsOfKind(kind);
        return items[random(0, items.length)].id;
    };
    const started = await GomokuClankerGame.findOneAndUpdate(
        { _id: doc._id, status: "starting" },
        {
            $set: {
                status: "active",
                paid: { pp: 0 - taken.pp, ppp: 0 - taken.ppp },
                firstRoll,
                clankerSeat,
                prize: botPrize(stake, clankerFirst),
                clankerLook: { piece: pick("piece"), shockwave: pick("shockwave") },
                moves: game.moves,
                current: game.current,
                lastMoveAt: now,
            },
            $inc: { version: 1 },
        },
        { returnDocument: "after" }
    ).lean();
    if (!started) throw new Error(`Gomoku game ${doc._id} against Clanker changed before it started`);
    return started;
}

// The member's stone on (x, y), made on `version`; then, if the game's
// still on, Clanker's answer. Resolves to the game.
async function playMove(userId, { x, y, version } = {}, { think = clankerPool.think, now = new Date() } = {}) {
    const doc = await openGameOf(userId, now.getTime());
    if (!doc) throw new MoveError("You have no game going against Clanker.", 404);
    if (version !== doc.version) throw new MoveError("This game has moved on: have another look.", 409);
    const mySeat = 1 - doc.clankerSeat;
    let game = placeStone(gameOf(doc), mySeat, x, y, now);
    if (game.status === "active") {
        const [cx, cy] = await think(boardOf(game.size, game.moves), game.size, doc.clankerSeat);
        game = placeStone(game, doc.clankerSeat, cx, cy, new Date());
    }
    const saved = await saveGame(doc, game, now);
    if (!saved) throw new MoveError("This game has moved on: have another look.", 409);
    return saved;
}

// The member gives up: Clanker wins.
async function giveUp(userId) {
    const doc = await openGameOf(userId);
    if (!doc) throw new MoveError("You have no game going against Clanker.", 404);
    const saved = await saveGame(doc, resign(gameOf(doc), 1 - doc.clankerSeat));
    if (!saved) throw new MoveError("This game has moved on: have another look.", 409);
    return saved;
}

// A game stuck starting (the server stopped while taking the stake): the
// stake back, from its receipts, and the game gone.
async function cancelStuckStart(gameId) {
    const claimed = await GomokuClankerGame.findOneAndDelete({ _id: gameId, status: "starting" }).lean();
    if (!claimed) return;
    const receipts = await WalletTx.find({ gomoku: gameId, user: claimed.user, reason: { $in: ["gomokuBet", "gomokuRefund"] } }).lean();
    const pp = receipts.reduce((sum, tx) => sum + tx.pp, 0);
    const ppp = receipts.reduce((sum, tx) => sum + tx.ppp, 0);
    if (pp < 0 || ppp < 0) await changeWallet(claimed.user, () => ({ pp: Math.max(0, -pp), ppp: Math.max(0, -ppp) }), { reason: "gomokuRefund", gomoku: gameId });
}

// The sweep (jobs/gomokuSweep.js): games gone three days quiet lost, games
// whose payout failed paid, games stuck starting given back.
async function sweepClankerGames(now = Date.now()) {
    const counts = { forfeited: 0, paid: 0, refunded: 0 };
    const each = async (docs, job, label) => {
        for (const doc of docs) {
            try {
                await job(doc);
                counts[label] += 1;
            } catch (error) {
                console.error(`Gomoku sweep couldn't handle ${doc._id} against Clanker:`, error.message);
            }
        }
    };
    await each(await GomokuClankerGame.find({ status: "active", lastMoveAt: { $lt: new Date(now - IDLE_LIMIT_MS) } }).lean(), (doc) => expireIfIdle(doc, now), "forfeited");
    await each(await GomokuClankerGame.find({ status: "over", settled: false }).select("_id").lean(), (doc) => settleGame(doc._id), "paid");
    await each(await GomokuClankerGame.find({ status: "starting", createdAt: { $lt: new Date(now - STUCK_STARTING_MS) } }).select("_id").lean(), (doc) => cancelStuckStart(doc._id), "refunded");
    return counts;
}

module.exports = { IDLE_LIMIT_MS, gameView, openGameOf, startGame, playMove, giveUp, settleGame, sweepClankerGames };
