const mongoose = require("mongoose");

const Schema = mongoose.Schema;

// A member's Wormhole Serpent cash-outs on a play day (12:00 to 12:00
// Helsinki), up to shared/serpent/rules.js cashOutsPerDay, and their
// Endurance Mode runs, up to ENDURANCE.playsPerDay. utils/serpent.js claims
// one here atomically as a run is cashed out (or an Endurance run starts),
// so two at once can't both take the last one.
const serpentDaySchema = new Schema({
    user: { type: Schema.Types.ObjectId, ref: "User", required: true },
    day: { type: String, required: true },
    cashOuts: { type: Number, default: 0 },
    endurance: { type: Number, default: 0 },
});

serpentDaySchema.index({ user: 1, day: 1 }, { unique: true });

module.exports = mongoose.model("SerpentDay", serpentDaySchema);
