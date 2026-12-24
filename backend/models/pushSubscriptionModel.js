const mongoose = require("mongoose");

const Schema = mongoose.Schema;

// Push notifications (utils/push.js): one browser or phone that a member
// turned them on in. The browser gives us `endpoint` and `keys`, which is
// all it takes to send to it. A member can have several (a phone and a
// laptop). One the browser's push service turns down for good is deleted.
const pushSubscriptionSchema = new Schema(
    {
        user: { type: Schema.Types.ObjectId, ref: "User", required: true },
        endpoint: { type: String, required: true, unique: true },
        keys: {
            p256dh: { type: String, required: true },
            auth: { type: String, required: true },
        },
        device: { type: String, default: "" },
    },
    { timestamps: true }
);

pushSubscriptionSchema.index({ user: 1 });

module.exports = mongoose.model("PushSubscription", pushSubscriptionSchema);
