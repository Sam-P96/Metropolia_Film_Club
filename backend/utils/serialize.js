// Shapes database documents into what the frontend reads. Every function here
// takes a plain object (a .lean() result), never a Mongoose document.

const { cosmeticById } = require("../../shared/cosmetics/catalogue.js");
const { pushSettings } = require("../../shared/push/kinds.js");

// The fields a review card needs from its author.
const AUTHOR_FIELDS = "username role memberTitle avatarUrl reviewCardBanner levelStyle pvp allowComments showRank value privacy cosmetics";

// Enough to draw a member's name, title and avatar in a list, and whether
// their PVP is on: userSummary always says, so without it every cut's
// author read as PVP off and their cuts couldn't be disliked.
const MEMBER_FIELDS = "username role memberTitle avatarUrl reviewCardBanner value privacy pvp cosmetics";

const DEFAULT_BANNER = { type: "color", color: "#2D1B47", imageUrl: null, style: "opaque", position: { x: 50, y: 50 } };
const DEFAULT_LEVEL_STYLE = {
    textColor: "#FFFFFF",
    effect: "shadow",
    effectColor: "#000000",
    backing: "none",
    shape: "round",
    font: "default",
};

// Accounts created before the banner became an object stored it flattened:
// reviewCardBanner: "color", value: "#2D1B47". Read both shapes.
function bannerOf(user) {
    const banner = user.reviewCardBanner;

    if (banner && typeof banner === "object") {
        return { ...DEFAULT_BANNER, ...banner, position: { ...DEFAULT_BANNER.position, ...banner.position } };
    }

    return { ...DEFAULT_BANNER, color: user.value || DEFAULT_BANNER.color };
}

// Saves from before backings had shapes say `glass: true` instead.
function levelStyleOf(user) {
    const { glass, ...style } = user.levelStyle ?? {};
    return { ...DEFAULT_LEVEL_STYLE, ...(glass ? { backing: "glass" } : {}), ...style };
}

// Older accounts have no joinedAt either, but every ObjectId carries the
// moment it was created.
function joinedAtOf(user) {
    return user.joinedAt ?? user._id.getTimestamp();
}

// The Black Market cosmetics a member is wearing: { name, border }, each an
// item id, or null for none (or for an id that's no longer in the shop).
function cosmeticsOf(user) {
    const worn = (id, type) => {
        const item = cosmeticById(id);
        return item && item.type === type && item.look ? id : null;
    };
    return { name: worn(user.cosmetics?.name, "name"), border: worn(user.cosmetics?.border, "border") };
}

// Enough to draw a name, avatar and review card. Safe to show anyone.
function userSummary(user) {
    if (!user) return null;

    return {
        _id: user._id,
        username: user.username,
        role: user.role ?? "user",
        memberTitle: user.memberTitle ?? "Member",
        avatarUrl: user.avatarUrl ?? null,
        reviewCardBanner: bannerOf(user),
        levelStyle: levelStyleOf(user),
        pvp: user.pvp ?? false,
        allowComments: user.allowComments ?? true,
        showRank: user.showRank ?? true,
        cosmetics: cosmeticsOf(user),
    };
}

// The full profile page. Never includes the email or password.
function userProfile(user) {
    return {
        ...userSummary(user),
        bio: user.bio ?? "",
        privacy: user.privacy ?? "public",
        followPrivacy: user.followPrivacy ?? "public",
        resonance: user.resonance ?? true,
        resonanceIcon: user.resonanceIcon ?? true,
        feedBackground: user.feedBackground ?? "default",
        favouriteFilms: user.favouriteFilms ?? [],
        joinedAt: joinedAtOf(user),
    };
}

// Settings only the member themselves sees, on their own profile: Kino
// Kaverit Extra, push notifications ({ enabled, kinds }), and whether they
// can use Macro Log Kaverit (utils/macro.js macroSettingOf).
function ownSettings(user) {
    return {
        extra: user.extra ?? false,
        push: pushSettings(user.push),
        // Macro Log Kaverit: admin, member, invited or null (utils/macro.js).
        macro: require("./macro").macroSettingOf(user),
    };
}

// What a private profile shows to everyone but its owner.
function restrictedProfile(user) {
    return {
        ...userSummary(user),
        privacy: user.privacy,
        restricted: true,
    };
}

// A review with its author attached, the shape ReviewCard expects.
// `review.user` must already be populated.
function reviewWithUser(review) {
    const { user, ...rest } = review;

    return {
        ...rest,
        allowComments: rest.allowComments ?? true,
        userId: user?._id ?? null,
        user: userSummary(user),
    };
}

module.exports = {
    AUTHOR_FIELDS,
    MEMBER_FIELDS,
    cosmeticsOf,
    userSummary,
    userProfile,
    ownSettings,
    restrictedProfile,
    reviewWithUser,
};
