const mongoose = require("mongoose");
const { BOARD_SIZES } = require("../../shared/gomoku/rules.js");

const Schema = mongoose.Schema;

// One game of Infinite Gomoku against Clanker, played for PP
// (utils/gomokuClanker.js). (Clanker For Fun is played in the browser and
// never comes here.) The server plays Clanker's moves.
//   starting  the stake being taken: nobody can move
//   active    being played
//   over      `winner` (a seat) won, by five in a row, or because the member
//             gave up or went three days without a move (`endedBy`); or a
//             draw (winner null): the board filled up
const moveSchema = new Schema(
    {
        x: { type: Number, required: true },
        y: { type: Number, required: true },
        seat: { type: Number, required: true },
        at: { type: Date },
    },
    { _id: false }
);

const gomokuClankerGameSchema = new Schema(
    {
        user: { type: Schema.Types.ObjectId, ref: "User", required: true },
        // The member while the game is open, missing once it's over: unique,
        // so they have one game against Clanker going at a time.
        openFor: { type: Schema.Types.ObjectId },
        status: { type: String, enum: ["starting", "active", "over"], default: "starting" },
        size: { type: Number, enum: BOARD_SIZES, required: true },
        stake: { type: Number, required: true, min: 1 },
        // What winning pays, in P-PP (shared/farkle/rules.js botPrize).
        prize: { type: Number, default: 0 },
        // What the stake took from their wallet, to hand back exactly after a draw.
        paid: {
            pp: { type: Number, default: 0 },
            ppp: { type: Number, default: 0 },
        },
        // The die that decided who starts (1 to 3: Clanker), and so Clanker's seat (0 moves first).
        firstRoll: { type: Number, default: null },
        clankerSeat: { type: Number, default: 1 },
        // Clanker's piece and shockwave for this game, from the shop.
        clankerLook: {
            piece: { type: String, default: null },
            shockwave: { type: String, default: null },
        },

        // The game itself, as games/gomoku/engine.js leaves it.
        moves: { type: [moveSchema], default: [] },
        current: { type: Number, default: 0 },
        winner: { type: Number, default: null },
        winLine: { type: [[Number]], default: [] },
        endedBy: { type: String, enum: ["five", "draw", "resign", "forfeit", null], default: null },

        version: { type: Number, default: 0 },
        lastMoveAt: { type: Date, default: Date.now },
        endedAt: { type: Date, default: null },
        // Whether it's been paid out: the prize, the stake back after a
        // draw, or (lost) the scratch jackpots' share of the stake.
        settled: { type: Boolean, default: false },
    },
    { timestamps: true }
);

gomokuClankerGameSchema.index({ openFor: 1 }, { unique: true, sparse: true });
gomokuClankerGameSchema.index({ user: 1, status: 1 });
gomokuClankerGameSchema.index({ status: 1, lastMoveAt: 1 });

module.exports = mongoose.model("GomokuClankerGame", gomokuClankerGameSchema);
