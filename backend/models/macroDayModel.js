const mongoose = require("mongoose");

const Schema = mongoose.Schema;

// Macro Log Kaverit (utils/macro.js): one day of a member's diary, saved on
// its own so the diary can grow for years without every save getting bigger.
//   date     the member's own day, YYYY-MM-DD
//   rev      goes up with every save of this day, like the log's
//   entries  what they ate (shared/macro/log.js), each with its own copy of
//            the numbers
const macroDaySchema = new Schema(
    {
        user: { type: Schema.Types.ObjectId, ref: "User", required: true },
        date: { type: String, required: true },
        rev: { type: Number, default: 0 },
        entries: { type: [Schema.Types.Mixed], default: [] },
    },
    { timestamps: true, minimize: false }
);

macroDaySchema.index({ user: 1, date: 1 }, { unique: true });

module.exports = mongoose.model("MacroDay", macroDaySchema);
