const mongoose = require("mongoose");

const Schema = mongoose.Schema;

// A Wormhole Serpent Endurance Mode round that's been paid out
// (utils/serpent.js settleEnduranceRounds), keyed by the Monday it paid out
// on (shared/serpent/rules.js enduranceRound). Made before the pot is paid,
// so a round is only ever paid once.
//   paying  claimed: the pot is on its way
//   paid    done
// `pot`: every run's entry and the house's match, and anything carried
// from the round before. `winner` null: nobody finished a run in it, so the
// pot carries into the next round.
const serpentRoundSchema = new Schema({
    round: { type: String, required: true },
    status: { type: String, enum: ["paying", "paid"], default: "paying" },
    pot: { type: Number, default: 0 },
    carried: { type: Number, default: 0 },
    runs: { type: Number, default: 0 },
    players: { type: Number, default: 0 },
    winner: { type: Schema.Types.ObjectId, ref: "User", default: null },
    run: { type: Schema.Types.ObjectId, ref: "SerpentRun", default: null },
    length: { type: Number, default: 0 },
    reachTicks: { type: Number, default: 0 },
    paidAt: { type: Date, default: null },
});

serpentRoundSchema.index({ round: 1 }, { unique: true });

module.exports = mongoose.model("SerpentRound", serpentRoundSchema);
