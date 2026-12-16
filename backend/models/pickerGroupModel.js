const mongoose = require("mongoose");
const { FRIENDS } = require("../../shared/picker/rules.js");

const Schema = mongoose.Schema;

// A Favourite Film Picker Rank With Friends ranking (utils/pickerFriends.js):
// up to 20 films and a title, picked by `owner`, and the members invited to
// rank them. Deleted by the database FRIENDS.keepDays (2 years) after it was
// made (the TTL index on createdAt).

const filmSchema = new Schema(
    {
        tmdbId: { type: Number, required: true },
        title: { type: String, required: true },
        year: { type: Number, default: null },
        posterPath: { type: String, default: null },
    },
    { _id: false }
);

// One player: the owner (joined from the start) or a member they invited.
//   status    invited, joined (accepted) or declined
//   state     their ranking of the films they've rated or reviewed, as
//             shared/picker/engine.js keeps it (null until they start).
//             Rank Again starts it over, marked `again`
//   finished  the order of their last finished ranking (null until then).
//             Pairs and comparisons go by it, so ranking again still
//             counts as it was until it's finished again
//   rev       goes up with every change to their ranking, so two tabs
//             can't pick over each other
const playerSchema = new Schema(
    {
        user: { type: Schema.Types.ObjectId, ref: "User", required: true },
        status: { type: String, enum: ["invited", "joined", "declined"], default: "invited" },
        invitedAt: { type: Date, default: Date.now },
        joinedAt: { type: Date, default: null },
        state: { type: Schema.Types.Mixed, default: null },
        finished: { type: Schema.Types.Mixed, default: null },
        finishedAt: { type: Date, default: null },
        rev: { type: Number, default: 0 },
    },
    { _id: false, minimize: false }
);

const pickerGroupSchema = new Schema(
    {
        title: { type: String, required: true, trim: true, maxlength: FRIENDS.maxTitle },
        owner: { type: Schema.Types.ObjectId, ref: "User", required: true },
        films: { type: [filmSchema], default: [] },
        players: { type: [playerSchema], default: [] },
    },
    { timestamps: true, minimize: false }
);

pickerGroupSchema.index({ createdAt: 1 }, { expireAfterSeconds: FRIENDS.keepDays * 24 * 60 * 60 });
// A member's Current and Past Rankings.
pickerGroupSchema.index({ "players.user": 1, createdAt: -1 });

module.exports = mongoose.model("PickerGroup", pickerGroupSchema);
