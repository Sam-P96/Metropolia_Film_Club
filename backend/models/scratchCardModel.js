const mongoose = require("mongoose");
const { DEFAULT_TICKET_TYPE, TICKET_TYPES } = require("../../shared/scratch/tickets.js");

const Schema = mongoose.Schema;

// One Box Office Scratch ticket. games/scratch/engine.js plays it and
// utils/scratch.js saves it and pays out. A Gamma card's layout has no
// stars, but a "golden" and a "radioactive" tile.
//   pending   just bought, the price not taken yet: can't be scratched
//   active    being scratched
//   complete  all scratches used, or collected early
// `layout` and `salt` never leave the server while the card is active: the
// page only ever gets the tiles already scratched (utils/scratch.js
// cardView). `hash` is sha256(JSON.stringify(layout) + salt), shown from the
// moment the card is bought, so that once it's done and the layout and salt
// are revealed, anyone can check the layout was never changed.
const scratchCardSchema = new Schema(
    {
        user: {type: Schema.Types.ObjectId, ref: "User", required: true},
        status: {type: String, enum: ["pending", "active", "complete"], default: "pending"},

        // Which ticket it is (a key in shared/scratch/config.js ticketTypes):
        // what it cost, what it pays and whose jackpot it can win. Cards
        // bought before there were ticket types don't have one, and count as
        // Standard (shared/scratch/tickets.js ticketTypeOf).
        ticketType: {type: String, enum: TICKET_TYPES, default: DEFAULT_TICKET_TYPE},

        layout: {type: [String], required: true},
        salt: {type: String, required: true},
        hash: {type: String, required: true},

        // What the ticket cost, and what that took from their wallet, so the
        // Straight to DVD tier can hand back exactly that.
        price: {type: Number, required: true},
        spent: {
            pp: {type: Number, default: 0},
            ppp: {type: Number, default: 0},
        },

        // The tiles scratched, in the order they were.
        scratched: {type: [Number], default: []},
        starsFound: {type: Number, default: 0},

        // The tier locked in when the last needed star turned up (its key in
        // shared/scratch/config.js), and whether it's been paid.
        tier: {type: String, default: null},
        // Bought in a Double Prize Weekend (shared/events.js): its prize is
        // doubled (a refund pays the price back and once more in P-PP).
        // The jackpot isn't.
        doublePrizes: {type: Boolean, default: false},
        // The Helsinki date it was bought on ("2026-11-28"), for a Double
        // Prize Weekend's cards a day (utils/scratch.js). Missing on cards
        // from before that.
        boughtDay: {type: String},
        prizePaid: {type: Boolean, default: false},

        // The Golden Ticket: found, how much of the jackpot it won, and
        // whether that's been paid.
        goldenFound: {type: Boolean, default: false},
        jackpotAmount: {type: Number, default: null},
        jackpotPaid: {type: Boolean, default: false},
        // Bought in a Golden Rush window (games/happyHours.js): dealt with
        // one in 50 hiding the Golden Ticket instead of one in 200. Never
        // sent to the page.
        goldenRush: {type: Boolean, default: false},
        // Played with a FREE PLAY ticket (models/scratchFreePlayModel.js):
        // it cost nothing, and doesn't count towards its ticket's buying
        // limits.
        freePlay: {type: Boolean, default: false},

        // The member's id while this card is pending or active, missing once
        // it's done. It's unique, so the database itself stops anyone having
        // two cards going at once, even with two taps on Buy.
        activeFor: {type: Schema.Types.ObjectId, ref: "User"},

        completedAt: {type: Date, default: null},
        // When they pressed "Reveal card".
        revealedAt: {type: Date, default: null},
    },
    {timestamps: true}
);

scratchCardSchema.index({activeFor: 1}, {unique: true, sparse: true});
scratchCardSchema.index({user: 1, status: 1, completedAt: -1});
// For the sweep: cards stuck pending, and prizes not yet paid.
scratchCardSchema.index({status: 1, createdAt: 1});

module.exports = mongoose.model("ScratchCard", scratchCardSchema);
