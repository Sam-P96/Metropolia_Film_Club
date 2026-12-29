const mongoose = require("mongoose");
const Schema = mongoose.Schema;

// A Football Mode match in Catflix No Chill (utils/catflix/football.js):
// ten cats, five a side, played by public/pet-forge/football-engine.js.
// There's one at a time: the one being played (or showing its score) has
// `slot` "live", and loses it once a new one starts.
const catSchema = new Schema(
    {
        // A member's cat, or a house cat (no pet, no owner).
        pet: { type: Schema.Types.ObjectId, default: null },
        owner: { type: Schema.Types.ObjectId, ref: "User", default: null },
        username: { type: String, default: null },
        name: { type: String, required: true },
        skinId: { type: String, default: null },
        // Its Pet room's style, for its spell (football-engine.js SPELLS).
        style: { type: String, default: null },
    },
    { _id: false }
);

const catflixFootballSchema = new Schema(
    {
        slot: { type: String, default: "live" },
        seed: { type: Number, required: true },
        map: { type: String, required: true },
        // Cats 0 to 4 are one team (0 in goal), 5 to 9 the other (5 in goal).
        cats: { type: [catSchema], default: [] },
        // The match as football-engine.js keeps it, played up to `clockAt`.
        state: { type: Schema.Types.Mixed, required: true },
        clockAt: { type: Date, required: true },
        // The last time anyone was watching. Nobody for a while, and the
        // match stands still.
        viewedAt: { type: Date, required: true },
        // Goes up with every save, so two servers never play the same
        // ticks twice (or pay for a goal twice).
        rev: { type: Number, default: 0 },
        status: { type: String, enum: ["playing", "over"], default: "playing" },
        endedAt: { type: Date, default: null },
        score: { type: [Number], default: [0, 0] },
        // Every goal: its tick, the team, who scored (a cat's number),
        // whether it was an own goal, and how many members were watching
        // (what it paid: goalShare for each).
        goals: { type: [{ _id: false, t: Number, team: Number, a: Number, own: Boolean, watching: Number }], default: [] },
        // The P-PP each member's been paid in this match, by their user id.
        paid: { type: Map, of: Number, default: () => new Map() },
        // Who's had the tab open, by user id: { at, name }, when they last
        // looked (written at most every few seconds) and their username.
        // Watching now: looked in the last pauseMs.
        viewers: { type: Object, default: () => ({}) },
    },
    { timestamps: true, minimize: false }
);

catflixFootballSchema.index({ slot: 1 }, { unique: true, sparse: true });

module.exports = mongoose.model("CatflixFootball", catflixFootballSchema);
