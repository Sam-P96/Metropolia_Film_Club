const mongoose = require("mongoose");
const { TICKET_TYPES } = require("../../shared/scratch/tickets.js");

const Schema = mongoose.Schema;

// A Box Office Scratch FREE PLAY ticket a member is holding: one ticket of
// `ticketType` that costs them nothing (utils/scratch.js buyCard with
// `freePlay`). Given for attending an event (utils/catflix/awards.js, a
// Gamma one), and used up when they play it. One per member per ticket
// type (the unique index): they don't stack, so another award while they
// still hold one changes nothing.
const scratchFreePlaySchema = new Schema({
    user: {type: Schema.Types.ObjectId, ref: "User", required: true},
    ticketType: {type: String, enum: TICKET_TYPES, required: true},
    // Where it came from: the admin who gave it, and the event it was for
    // (its title as it was then), if any.
    by: {type: Schema.Types.ObjectId, ref: "User", default: null},
    event: {type: Schema.Types.ObjectId, ref: "Event", default: null},
    eventTitle: {type: String, default: null},
    at: {type: Date, default: Date.now},
});

scratchFreePlaySchema.index({user: 1, ticketType: 1}, {unique: true});

module.exports = mongoose.model("ScratchFreePlay", scratchFreePlaySchema);
