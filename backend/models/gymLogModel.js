const mongoose = require("mongoose");

const Schema = mongoose.Schema;

// Gym Kaverit (utils/gym.js): one member's whole log, as the page keeps it
// (shared/gym/plans.js emptyLog): their exercises, workouts, the workout
// they're doing now and every finished one. Only they ever see it.
//   rev        goes up with every save, so a second tab or phone can't
//              save over a newer log without seeing it first
//   restAlert  the push notification due when their rest timer runs out,
//              while the page isn't open (utils/push.js): { at, body },
//              or null
const gymLogSchema = new Schema(
    {
        user: { type: Schema.Types.ObjectId, ref: "User", required: true, unique: true },
        rev: { type: Number, default: 0 },
        data: { type: Schema.Types.Mixed, default: null },
        restAlert: {
            type: new Schema({ at: { type: Date, required: true }, body: { type: String, default: "" } }, { _id: false }),
            default: null,
        },
    },
    // Empty objects in the log stay as they are.
    { timestamps: true, minimize: false }
);

gymLogSchema.index({ "restAlert.at": 1 }, { sparse: true });

module.exports = mongoose.model("GymLog", gymLogSchema);
