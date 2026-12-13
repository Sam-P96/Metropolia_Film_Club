const mongoose = require("mongoose");

const Schema = mongoose.Schema;

// A member's Favourite Film Picker ranking (utils/picker.js). `state` is
// the ranking as shared/picker/engine.js keeps it; `rev` goes up with
// every change, so two tabs can't pick over each other.
const pickerRankingSchema = new Schema(
    {
        user: { type: Schema.Types.ObjectId, ref: "User", required: true, unique: true },
        state: { type: Schema.Types.Mixed, default: null },
        // Which films are in play: the mode, and Rank Top Movies' minimum
        // stars.
        mode: { type: String, enum: ["all", "top", "mcu"], default: "all" },
        minStars: { type: Number, default: 4 },
        rev: { type: Number, default: 0 },

        // When they last finished Rank All, and the most films a finished
        // Rank All has held. 100 or more doubles their daily PP and PP cap
        // (utils/wallet.js). A reset clears both.
        allDoneAt: { type: Date, default: null },
        allDoneFilms: { type: Number, default: 0 },
        // When they first finished Rank MCU. Rank All or Rank MCU opens
        // Compare.
        mcuDoneAt: { type: Date, default: null },
        // When their friends were told they'd finished Rank All and Rank
        // MCU (utils/notify.js notePickerDone). Only ever once each: a
        // reset doesn't clear them.
        allAnnouncedAt: { type: Date, default: null },
        mcuAnnouncedAt: { type: Date, default: null },
    },
    { timestamps: true, minimize: false }
);

pickerRankingSchema.index({ allDoneFilms: 1 });

module.exports = mongoose.model("PickerRanking", pickerRankingSchema);
