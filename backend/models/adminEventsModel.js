const mongoose = require("mongoose");

const Schema = mongoose.Schema;

// What admins have switched on or changed on the Admin Event Page
// (/admin/events, utils/adminEvents.js): one record, "events". Anything
// left at its default plays the game's traditional way. RTPs are kept as
// shares of 1 (0.99 is 99%), like games/slots/luck.js LUCK; null is the
// traditional one.
const adminEventsSchema = new Schema(
    {
        _id: { type: String, default: "events" },
        // A Golden Rush an admin started: on until one ends it, on top of the
        // two a day (games/happyHours.js). `notify`: who was told as it
        // started ("everyone", "random", "someone", or none); `someone`: the
        // member picked for "someone"; `told`: how many members heard.
        goldenRush: {
            on: { type: Boolean, default: false },
            since: { type: Date, default: null },
            by: { type: Schema.Types.ObjectId, ref: "User", default: null },
            notify: { type: [String], default: [] },
            someone: { type: Schema.Types.ObjectId, ref: "User", default: null },
            told: { type: Number, default: 0 },
        },
        // Box Office Scratch's VIP tickets on sale all day, not only in their
        // hours (shared/scratch/config.js).
        vipAllDay: { type: Boolean, default: false },
        // Kino Kasino's RTPs (games/slots/luck.js LUCK), each null for the
        // traditional one.
        slots: {
            richestRtp: { type: Number, default: null },
            poorestRtp: { type: Number, default: null },
            soloRtp: { type: Number, default: null },
            inactiveRtp: { type: Number, default: null },
        },
        // Box Office Crash: its RTP (where every round starts,
        // games/crash/engine.js CRASH.start), whether the daily rounds are
        // capped (shared/crash/rules.js roundsPerDay), and whether every
        // round gets the half of a loss back, not only rounds of 5 or more.
        crash: {
            rtp: { type: Number, default: null },
            dailyLimits: { type: Boolean, default: true },
            protectAll: { type: Boolean, default: false },
        },
        updatedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
    },
    { timestamps: true, minimize: false }
);

module.exports = mongoose.model("AdminEvents", adminEventsSchema);
