const mongoose = require("mongoose");

const Schema = mongoose.Schema;

// One run of Wormhole Serpent (utils/serpent.js). The server picks its seed
// as it starts (and takes the bet); the page plays it and sends back the
// inputs; the server plays it again from those (shared/serpent/engine.js
// replay) and keeps what it got: the longest length is the server's, never
// the page's.
//   playing    started, not back yet (a page closed mid-run stays here
//              until the sweep lets it go: its bet is gone)
//   finished   scored: waiting to be cashed out or thrown away
//   cashed     paid out (one of the day's cash-outs)
//   discarded  thrown away (the cash-out kept), or left when a new run
//              started, or free play (never cashed out)
//   entered    an Endurance Mode run, scored: on its round's standings
//              (never cashed out: the round's best takes the pot)
//   refunded   handed back unscored, its bet returned (an Endurance entry
//              out of the pot): the server was updated while it was being
//              played, so it couldn't be played again by the same engine
const serpentRunSchema = new Schema(
    {
        user: { type: Schema.Types.ObjectId, ref: "User", default: null },
        // A normal run, or Endurance Mode (shared/serpent/rules.js
        // ENDURANCE): no red orbs, a 1,000 PP entry into the round's pot.
        mode: { type: String, enum: ["normal", "endurance"], default: "normal" },
        // Endurance Mode: the round it's in, by the Monday it pays out on
        // (rules.js enduranceRound).
        round: { type: String, default: null },
        // The play day it started on (12:00 to 12:00 Helsinki).
        day: { type: String, required: true },
        seed: { type: Number, required: true },
        // What it was played for (0: free play).
        bet: { type: Number, required: true },
        free: { type: Boolean, default: false },
        // How the bet was paid: PP first, then P-PP.
        paid: {
            pp: { type: Number, default: 0 },
            ppp: { type: Number, default: 0 },
        },
        status: { type: String, enum: ["playing", "finished", "cashed", "discarded", "entered", "refunded"], default: "playing" },
        // The engine it was started under (shared/serpent/fingerprint.js),
        // the page's and the server's both. null: from before there was one.
        engine: { type: String, default: null },
        startedAt: { type: Date, default: Date.now },
        finishedAt: { type: Date, default: null },
        // From the server's replay: steps played, inputs sent, the longest the
        // tail got, the yellow orbs eaten, and how it ended.
        ticks: { type: Number, default: 0 },
        inputs: { type: Number, default: 0 },
        length: { type: Number, default: 0 },
        // The step it first got to that length (Endurance Mode's tie-break).
        reachTicks: { type: Number, default: 0 },
        // The fastest it got, in tenths of the starting speed (1.8× is 18).
        speed: { type: Number, default: 0 },
        eaten: { type: Number, default: 0 },
        endedBy: { type: String, enum: ["tail", "red", "chaser", "time", "stopped", null], default: null },
        // What it's worth: its top speed × its longest length × 0.1 × the
        // bet, to the nearest 1 PP (0: free play).
        worth: { type: Number, default: 0 },
        // What a cash-out paid: the bet back in its own coins, the rest in
        // P-PP (less than the bet: split like it).
        payout: {
            pp: { type: Number, default: 0 },
            ppp: { type: Number, default: 0 },
        },
    },
    { timestamps: true }
);

serpentRunSchema.index({ user: 1, status: 1 });
serpentRunSchema.index({ user: 1, startedAt: -1 });
// For the sweep: runs still playing long after they started.
serpentRunSchema.index({ status: 1, startedAt: 1 });
// For the best runs.
serpentRunSchema.index({ length: -1, finishedAt: 1 });
// For Endurance Mode's rounds: their runs, best first.
serpentRunSchema.index({ mode: 1, round: 1, length: -1, reachTicks: 1, finishedAt: 1 });

module.exports = mongoose.model("SerpentRun", serpentRunSchema);
