const mongoose = require("mongoose");

const Schema = mongoose.Schema;

// A member's Favourite Film Picker rankings (utils/picker.js). `rev` goes
// up with every change, so two tabs can't pick over each other.
const pickerRankingSchema = new Schema(
    {
        user: { type: Schema.Types.ObjectId, ref: "User", required: true, unique: true },
        // Each mode's ranking, as shared/picker/engine.js keeps it: { all,
        // top, mcu }. Rank Again starts one over, marked `again`.
        states: { type: Schema.Types.Mixed, default: {} },
        // The order of their last finished Rank All and Rank MCU: { all,
        // mcu }. Compare, friends' notifications and the bonus go by it.
        finished: { type: Schema.Types.Mixed, default: {} },
        // Rank Top Movies' minimum stars.
        minStars: { type: Number, default: 4 },
        rev: { type: Number, default: 0 },

        // When they last finished Rank All, and the most films a finished
        // Rank All has held. 100 or more doubles their daily PP and PP cap
        // (utils/wallet.js). A reset clears both.
        allDoneAt: { type: Date, default: null },
        allDoneFilms: { type: Number, default: 0 },
        // When they last finished Rank MCU. Rank All or Rank MCU opens
        // Compare.
        mcuDoneAt: { type: Date, default: null },
    },
    { timestamps: true, minimize: false }
);

pickerRankingSchema.index({ allDoneFilms: 1 });

module.exports = mongoose.model("PickerRanking", pickerRankingSchema);
