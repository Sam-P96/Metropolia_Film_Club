// Infinite Gomoku against Clanker for PP (utils/gomokuClanker.js): Clanker
// thinking in its worker thread on its own, then games against a real
// MongoDB (stakes, who starts, what a win pays, draws, giving up, running
// out of time, the scratch jackpots' share of a loss).
//
// From backend/, with a MongoDB running:
//   MONGO_TEST_URI=mongodb://127.0.0.1:27017/kino_test npm test
// The database is wiped first, so its name has to end in "_test".
const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");

const { CLANKER_STAKE, emptyBoard } = require("../../shared/gomoku/rules.js");
const { botPrize } = require("../../shared/farkle/rules.js");

describe("Clanker's worker thread (no database)", () => {
    test("thinks a move on an empty point, the same Clanker as Play For Fun's", async () => {
        const { think } = require("../games/gomoku/clankerPool");
        const board = emptyBoard(15);
        board[7 * 15 + 7] = 0;
        const [x, y] = await think(board, 15, 1);
        assert.ok(Number.isInteger(x) && Number.isInteger(y));
        assert.equal(board[y * 15 + x], null);
        assert.deepEqual(await think(emptyBoard(15), 15, 0), [7, 7], "opens in the middle");
    });

    test("stakes 2 to 100,000; a win pays 150% if you start, 200% if Clanker does", () => {
        assert.deepEqual(CLANKER_STAKE, { min: 2, max: 100000 });
        assert.equal(botPrize(100000), 150000);
        assert.equal(botPrize(100000, true), 200000);
        assert.equal(require("../config/jackpotFeed").JACKPOT_FEED.gomokuClanker, 0.9, "90% of a stake lost goes to the scratch jackpots");
    });
});

const uri = process.env.MONGO_TEST_URI;
const dbName = uri ? new URL(uri).pathname.slice(1) : "";

describe("Infinite Gomoku against Clanker, for PP", { skip: !uri ? "set MONGO_TEST_URI to run these" : !dbName.endsWith("_test") ? "MONGO_TEST_URI's database must end in _test" : false }, () => {
    const mongoose = require("mongoose");
    let User;
    let GomokuClankerGame;
    let clanker;

    // Clanker's moves, scripted: the points in `list`, in turn.
    const scripted = (list) => async () => list.shift();
    // The die: `face`, then the first of each list for Clanker's look.
    const die = (face) => (a) => (a === 1 ? face : 0);

    before(async () => {
        await mongoose.connect(uri);
        await mongoose.connection.dropDatabase();
        User = require("../models/userModel");
        GomokuClankerGame = require("../models/gomokuClankerGameModel");
        await Promise.all([User, GomokuClankerGame, require("../models/walletTxModel")].map((model) => model.syncIndexes()));
        clanker = require("../utils/gomokuClanker");
    });

    after(async () => {
        await mongoose.disconnect();
    });

    let count = 0;
    async function member({ pp = 0, ppp = 0 } = {}) {
        count += 1;
        return User.create({ username: `clanker${count}`, email: `clanker${count}@example.com`, password: "x".repeat(60), wallet: { pp, ppp } });
    }
    const walletOf = async (user) => {
        const { wallet } = await User.findById(user._id).select("wallet").lean();
        return { pp: wallet.pp, ppp: wallet.ppp };
    };

    test("you start (4 to 6): five in a row beats Clanker and pays 150% of the stake, in P-PP", async () => {
        const user = await member({ pp: 60, ppp: 100 });
        await assert.rejects(clanker.startGame(user._id, 1), /2 to 100,000/);
        await assert.rejects(clanker.startGame(user._id, 100001), /2 to 100,000/);
        const game = await clanker.startGame(user._id, 100, { random: die(4) });
        assert.deepEqual([game.status, game.firstRoll, game.clankerSeat, game.prize, game.moves.length], ["active", 4, 1, 150, 0]);
        assert.deepEqual(game.paid, { pp: 60, ppp: 40 }, "PP first, then P-PP");
        assert.deepEqual(await walletOf(user), { pp: 0, ppp: 60 });
        await assert.rejects(clanker.startGame(user._id, 10), /already have a game/);

        const think = scripted([[0, 14], [1, 14], [2, 14], [3, 14]]);
        let now = game;
        for (let x = 0; x < 5; x++) now = await clanker.playMove(user._id, { x, y: 7, version: now.version }, { think });
        assert.deepEqual([now.status, now.winner, now.endedBy, now.moves.length], ["over", 0, "five", 9]);
        assert.equal(clanker.gameView(now).outcome, "won");
        assert.deepEqual(await walletOf(user), { pp: 0, ppp: 210 });
        assert.equal(await clanker.openGameOf(user._id), null);
    });

    test("Clanker starts (1 to 3): it moves first, and beating it pays 200%; a stale move is refused", async () => {
        const user = await member({ pp: 1000 });
        const game = await clanker.startGame(user._id, 500, { random: die(2), think: scripted([[7, 7]]) });
        assert.deepEqual([game.clankerSeat, game.prize, game.moves.length], [0, 1000, 1]);
        await assert.rejects(clanker.playMove(user._id, { x: 0, y: 0, version: game.version - 1 }), /moved on/);
        await assert.rejects(clanker.playMove(user._id, { x: 7, y: 7, version: game.version }, { think: scripted([]) }), /already a stone/);
    });

    test("losing: giving up (or Clanker's five) loses the stake", async () => {
        const user = await member({ pp: 1000 });
        await clanker.startGame(user._id, 1000, { random: die(5) });
        const lost = await clanker.giveUp(user._id);
        assert.deepEqual([lost.status, lost.winner, lost.endedBy, lost.settled], ["over", 1, "resign", true]);
        assert.equal(clanker.gameView(lost).outcome, "lost");
        assert.deepEqual(await walletOf(user), { pp: 0, ppp: 0 });
    });

    test("three days without a move: you lose", async () => {
        const user = await member({ pp: 100 });
        const game = await clanker.startGame(user._id, 100, { random: die(6) });
        const later = new Date(new Date(game.lastMoveAt).getTime() + clanker.IDLE_LIMIT_MS + 1000);
        assert.equal(await clanker.openGameOf(user._id, later.getTime()), null);
        const ended = await GomokuClankerGame.findById(game._id).lean();
        assert.deepEqual([ended.status, ended.endedBy, ended.winner], ["over", "forfeit", 1]);
    });
});
