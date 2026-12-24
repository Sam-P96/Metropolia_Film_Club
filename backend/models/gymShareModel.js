const mongoose = require("mongoose");

const Schema = mongoose.Schema;

// Gym Kaverit (utils/gym.js): `from` shared a workout plan with `to`, a
// friend (they follow each other). `workouts` is a copy of the plan as it
// was then (shared/gym/plans.js planOf): the exercises, sets, reps and rest
// times, never weights, notes or history.
//   status  new (waiting for an answer), accepted or declined. Sharing
//           again with someone who hasn't answered replaces the old one.
const gymShareSchema = new Schema(
    {
        from: { type: Schema.Types.ObjectId, ref: "User", required: true },
        to: { type: Schema.Types.ObjectId, ref: "User", required: true },
        status: { type: String, enum: ["new", "accepted", "declined"], default: "new" },
        workouts: { type: Schema.Types.Mixed, default: [] },
        answeredAt: { type: Date, default: null },
    },
    { timestamps: true, minimize: false }
);

gymShareSchema.index({ to: 1, status: 1, createdAt: -1 });
gymShareSchema.index({ from: 1, to: 1, createdAt: -1 });

module.exports = mongoose.model("GymShare", gymShareSchema);
