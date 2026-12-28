const mongoose = require("mongoose");

const Schema = mongoose.Schema;

// A Box Office Scratch jackpot: one document per star ticket type, "main" for
// Standard (the pool from before there were ticket types), "premium" and
// "vip" (utils/scratch.js jackpotId). `amount` is the pool in P-PP: every
// ticket of that type adds to it, and so does a share of what's lost to
// Clanker at Kino Farkle, taken by King Loan Shark, and lost at Box Office
// Crash and Forrest Bounce (config/jackpotFeed.js), and it grows by 1% a
// day (`grewOn`: the Helsinki day it last grew), all up to a cap
// (shared/scratch/config.js jackpotGrowth, jackpotMax; utils/scratch.js
// growJackpots). Finding the Golden Ticket on one wins
// all of it and puts it back to the type's seed (shared/scratch/config.js).
// `recent` are the latest wins, newest first, for "Recent jackpots"; each
// win is added in the same step that empties the pool (utils/scratch.js
// claimJackpot), so the two can never disagree. Gamma has no pool of its
// own: its Golden Ticket wins the whole of the biggest pool (utils/scratch.js
// claimPool). A win's `ticketType` is the ticket it was won on: the pool's,
// or "gamma". Wins from before there were ticket types don't have one, and
// were all Standard.
const jackpotWinSchema = new Schema(
    {
        user: {type: Schema.Types.ObjectId, ref: "User"},
        username: String,
        amount: Number,
        card: {type: Schema.Types.ObjectId, ref: "ScratchCard"},
        ticketType: String,
        at: Date,
    },
    {_id: false}
);

const jackpotSchema = new Schema({
    _id: {type: String},
    amount: {type: Number, required: true},
    grewOn: {type: String, default: null},
    recent: {type: [jackpotWinSchema], default: []},
});

module.exports = mongoose.model("Jackpot", jackpotSchema);
