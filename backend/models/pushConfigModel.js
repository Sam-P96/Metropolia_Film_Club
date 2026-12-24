const mongoose = require("mongoose");

const Schema = mongoose.Schema;

// Push notifications' own settings (utils/push.js), one document each:
//   "keys"      the site's VAPID keys, made the first time they're needed
//               when VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY aren't set, so
//               phones that subscribed keep working after a restart
//   "dispatch"  how far the sender has got through the notifications
//               (`since`), and which server is sending (`owner`, until
//               `until`), so two servers never send the same one twice
const pushConfigSchema = new Schema(
    {
        _id: { type: String, required: true },
        publicKey: { type: String },
        privateKey: { type: String },
        since: { type: Date },
        owner: { type: String },
        until: { type: Date },
    },
    { timestamps: true }
);

module.exports = mongoose.model("PushConfig", pushConfigSchema);
