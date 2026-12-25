const mongoose = require("mongoose");

const Schema = mongoose.Schema;

// A small schema of its own so each favourite doesn't get a pointless _id.
const favouriteFilmSchema = new Schema(
    {
        tmdbId: { type: Number, required: true },
        title: { type: String, required: true },
        posterPath: { type: String, default: null },
    },
    { _id: false }
);

// How their First Place name effect looks (utils/firstPlace.js,
// shared/firstPlace/config.js). Kept for good, title or not.
const firstPlaceFxSchema = new Schema(
    {
        enabled: { type: Boolean },
        stones: { type: [String], default: undefined },
        order: { type: [String], default: undefined },
        intervals: {
            power: { type: Number },
            space: { type: Number },
            time: { type: Number },
            mind: { type: Number },
            soul: { type: Number },
            reality: { type: Number },
        },
        random: { type: Boolean },
    },
    { _id: false }
);

const userSchema = new Schema(
    {
        username: { type: String, required: true, unique: true, trim: true },
        email: { type: String, required: true, unique: true, lowercase: true, trim: true },
        password: { type: String, required: true },

        role: {
            type: String,
            enum: ["user", "moderator", "admin"],
            default: "user",
        },

        memberTitle: { type: String, default: "Human" },
        bio: { type: String, default: "", maxlength: 300 },
        avatarUrl: { type: String, default: null },

        // Mongoose treats a key called `type` as a type declaration, which is
        // why this looked like it had to be flattened. Writing the inner value
        // as `{type: String}` tells Mongoose it's a real field called `type`.
        reviewCardBanner: {
            type: {
                type: String,
                enum: ["color", "image"],
                default: "color",
            },
            color: { type: String, default: "#2D1B47" },
            imageUrl: { type: String, default: null },
            // Every banner is opaque now, and saving one always says so.
            // Kept so older saves (glass, translucent) still read as before.
            style: {
                type: String,
                enum: ["glass", "translucent", "opaque"],
                default: "opaque",
            },
            // Where the picture sits in the banner: x and y from 0 to 100,
            // as CSS background-position percentages. The picture always
            // covers the banner, so 0 is its left (or top) edge against the
            // banner's and 100 its right (or bottom); 50 is centred.
            position: {
                x: { type: Number, default: 50, min: 0, max: 100 },
                y: { type: Number, default: 50, min: 0, max: 100 },
            },
            // The small copies the server made of the picture
            // (utils/bannerMedia.js): `from` is the link they were made
            // from, `video` the looping MP4 (null for a still picture) and
            // `poster` its first frame, both paths on this site. None until
            // they're made; the pages show the original picture till then.
            converted: {
                from: { type: String },
                video: { type: String },
                poster: { type: String },
            },
        },

        // How "Level: X" looks on their review card when someone hovers over
        // their avatar. The fonts match frontend/src/utils/levelStyle.js.
        levelStyle: {
            textColor: { type: String, default: "#FFFFFF" },
            effect: { type: String, enum: ["none", "shadow", "glow"], default: "shadow" },
            effectColor: { type: String, default: "#000000" },
            backing: { type: String, enum: ["none", "glass", "frosted"], default: "none" },
            shape: { type: String, enum: ["round", "rounded", "sharp"], default: "round" },
            font: {
                type: String,
                enum: ["default", "bebas", "cinzel", "playfair", "orbitron", "pixel", "monoton", "pacifico", "marker"],
                default: "default",
            },
        },

        // PVP on: they can dislike, and be disliked by others with it on.
        // Off: likes only, their dislikes are hidden and don't count.
        pvp: { type: Boolean, default: false },

        // Off hides the comments under all their reviews (without deleting
        // them). Each review can also turn its own off.
        allowComments: { type: Boolean, default: true },

        // A gold, silver or bronze ring around their avatar on review cards
        // while they're in the top 3 on the Critics Leaderboard.
        showRank: { type: Boolean, default: true },

        // Kino Kaverit Extra: the member's extras that aren't about films or
        // the games, like Gym Kaverit. On puts Extra in the menu, after About
        // Us. Off hides it again; whatever they saved there is kept.
        extra: { type: Boolean, default: false },

        // Macro Log Kaverit (utils/macro.js), an Extra app only admins and
        // the members they invite can use. Admins always can; anyone else
        // has this: `status` invited (waiting for their answer), declined,
        // or member (they accepted). `by` is the admin who invited them,
        // `at` when. Taking their access away takes this away.
        macro: {
            type: new Schema(
                {
                    status: { type: String, enum: ["invited", "declined", "member"], required: true },
                    by: { type: Schema.Types.ObjectId, ref: "User", default: null },
                    at: { type: Date, default: Date.now },
                    joinedAt: { type: Date, default: null },
                },
                { _id: false }
            ),
            default: undefined,
        },

        // Push notifications to their phone or computer (utils/push.js):
        // off until they turn them on. `kinds` only has the kinds of
        // notification they've switched from how they start
        // (shared/push/kinds.js pushSettings fills in the rest).
        push: {
            enabled: { type: Boolean, default: false },
            kinds: { type: Schema.Types.Mixed, default: undefined },
        },

        // Who can open their Followers and Following lists. Friends (mutual
        // follows) can always open them, but with "nobody" they only see
        // themselves in them.
        // What's behind their Notifications page: the Upcoming events GIF ("default"),
        // plain white, or the site's usual dark purple ("dark").
        feedBackground: {
            type: String,
            enum: ["default", "white", "dark"],
            default: "default",
        },

        // When they last opened their Notifications page. Anything newer is
        // unread, and lights up the bell in the nav. null: never opened, so
        // everything is unread (controllers/feedController.js).
        notificationsSeenAt: { type: Date, default: null },

        // What moderators and admins have stopped them doing with the Ban
        // Hammer, each on its own (utils/bans.js).
        bans: {
            reviews: { type: Boolean, default: false },
            dislikeReviews: { type: Boolean, default: false },
            comments: { type: Boolean, default: false },
            dislikeComments: { type: Boolean, default: false },
            reports: { type: Boolean, default: false },
            cuts: { type: Boolean, default: false },
        },

        followPrivacy: {
            type: String,
            enum: ["public", "friends", "nobody"],
            default: "public",
        },

        privacy: {
            type: String,
            enum: ["public", "friends", "private"],
            default: "public",
        },

        // Resonance, the taste match from their film ratings
        // (utils/resonance.js). Off keeps them out of everyone's suggestions,
        // rankings and icons, and hides it from them too. Their matches are
        // still worked out, so turning it back on brings them straight back.
        resonance: { type: Boolean, default: true },

        // The Resonance icon after the names of members they share a Soul
        // Resonance with. Off: no icon after their name for anyone, and none
        // after anyone else's for them.
        resonanceIcon: { type: Boolean, default: true },

        // Recorded at signup so we can show, if ever asked, that the member
        // agreed to the privacy policy and which version they saw.
        consent: {
            acceptedPrivacyPolicy: { type: Boolean, default: false },
            acceptedAt: { type: Date, default: null },
            policyVersion: { type: String, default: null },
        },

        favouriteFilms: [favouriteFilmSchema],

        // Their points for the games (utils/wallet.js). PP comes from the
        // daily payout and is capped; P-PP ("ppp") is only won, and isn't.
        // lastPayoutDay is the Helsinki date they were last paid, so the
        // payout never pays anyone twice in a day. Only ever changed through
        // utils/wallet.js, which also keeps the receipts (models/walletTxModel.js).
        //
        // Steal and Defend (utils/steal/): P-PP below 0 is a debt from a fine
        // they couldn't pay, and the next P-PP or payout they get pays it off
        // first. frozenUntil: while an attack they're in is being played,
        // nothing can spend their points until then (or until it ends).
        // Missing (no default) until their first attack, which reads the
        // same as null, so wallets that never play don't change.
        wallet: {
            pp: { type: Number, default: 0, min: 0 },
            ppp: { type: Number, default: 0 },
            lastPayoutDay: { type: String, default: null },
            frozenUntil: { type: Date },
            // While P-PP (or PP) is below 0: the lowest it's been since it
            // went there (utils/wallet.js changeWallet keeps it). Lord Gang
            // Orca's debt jobs forgive a share of it (utils/orca/debt.js).
            // Missing whenever they're out of the red.
            debtLow: { type: Number },
        },

        // When they last logged in. Steal and Defend takes an Infinity Stone
        // back from a holder who hasn't for 3 months. Missing: not since
        // this was added.
        lastLoginAt: { type: Date },

        // The Black Market cosmetics they're wearing (utils/blackMarket.js):
        // a name style and a profile-picture border, each an item id from
        // shared/cosmetics/catalogue.js, or null for none. What they own is
        // in models/cosmeticOwnedModel.js.
        cosmetics: {
            name: { type: String, default: null },
            border: { type: String, default: null },
        },

        // What they have on in Infinite Gomoku (utils/gomokuShop.js): a
        // piece, a shockwave, a board and a grid, each an item id from
        // shared/gomoku/catalogue.js, or null for the default. What they
        // own is in models/gomokuOwnedModel.js.
        gomoku: {
            piece: { type: String, default: null },
            shockwave: { type: String, default: null },
            board: { type: String, default: null },
            grid: { type: String, default: null },
        },

        // What they use at 8 Ball Pool (utils/poolShop.js): a cue (an id in
        // shared/pool/cues.js, or null for Classic) and an Ignition (an id
        // in shared/pool/ignitions.js, or null for Classic Sparks). What
        // they own is in models/poolOwnedModel.js.
        pool: {
            cue: { type: String, default: null },
            ignition: { type: String, default: null },
        },

        // Their First Place name effect's settings, for when they're #1 on
        // a ranking: the PP Leaderboard, the Critics Leaderboard (Top or
        // Controversial) or by level (utils/firstPlace.js). None until they first save some; then
        // they're kept for good, so losing every title and winning one back
        // brings them back.
        firstPlaceFx: { type: firstPlaceFxSchema, default: undefined },

        // The name effect they picked on their profile, for when they have
        // more than one to show (an Infinity Stone's, or First Place's): an
        // id from shared/stoneNames/config.js NAME_EFFECTS, or null for
        // the first they have. Kept when they lose it, for when it's back.
        nameEffect: { type: String, default: null },
    },
    { timestamps: { createdAt: "joinedAt", updatedAt: "updatedAt" } }
);

// Who can use Macro Log Kaverit, for its admins' list.
userSchema.index({ "macro.status": 1 }, { sparse: true });

module.exports = mongoose.model("User", userSchema);