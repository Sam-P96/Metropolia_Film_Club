const mongoose = require("mongoose");

const Schema = mongoose.Schema;

// The MCU list for Favourite Film Picker's Rank MCU (utils/pickerMcu.js):
// one record, made with shared/picker/rules.js MCU_DEFAULTS the first time
// it's needed. Admins change it on /admin/mcu.
const mcuFilmSchema = new Schema(
    {
        tmdbId: { type: Number, required: true },
        title: { type: String, required: true },
        year: { type: Number, default: null },
        posterPath: { type: String, default: null },
        phase: { type: Number, default: null },
        addedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
        addedAt: { type: Date, default: null },
    },
    { _id: false }
);

const pickerMcuSchema = new Schema(
    {
        key: { type: String, required: true, unique: true, default: "mcu" },
        films: { type: [mcuFilmSchema], default: [] },
    },
    { timestamps: true }
);

module.exports = mongoose.model("PickerMcu", pickerMcuSchema);
