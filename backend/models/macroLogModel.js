const mongoose = require("mongoose");

const Schema = mongoose.Schema;

// Macro Log Kaverit (utils/macro.js): one member's log, as the page keeps it
// (shared/macro/log.js emptyLog): settings, goals, weights and the foods,
// meals and recipes they've made. Their diary is in macroDayModel.js. Only
// they see it, apart from the foods, meals and recipes they share.
//   rev  goes up with every save, so a second tab or phone can't save over
//        a newer log without seeing it first
const macroLogSchema = new Schema(
    {
        user: { type: Schema.Types.ObjectId, ref: "User", required: true, unique: true },
        rev: { type: Number, default: 0 },
        data: { type: Schema.Types.Mixed, default: null },
    },
    // Empty objects in the log stay as they are.
    { timestamps: true, minimize: false }
);

module.exports = mongoose.model("MacroLog", macroLogSchema);
