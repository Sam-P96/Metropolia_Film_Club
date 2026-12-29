const mongoose = require("mongoose");

const Schema = mongoose.Schema;

// What a member has in Catflix No Chill besides their pet
// (utils/catflix/shop.js): pet food, unopened booster packs, their Spell
// Deck's cards (how many of each registered form), and the aura crystals
// and room styles they've bought. Everything bought with PP is cosmetic,
// but for Kitty Race's cheat items (`cheats`).
const catflixPlayerSchema = new Schema(
    {
        user: { type: Schema.Types.ObjectId, ref: "User", required: true, unique: true },
        food: { type: Number, default: 0 },
        packs: {
            single: { type: Number, default: 0 },
            triple: { type: Number, default: 0 },
            blackGold: { type: Number, default: 0 },
            rainbow: { type: Number, default: 0 },
            whiteGold: { type: Number, default: 0 },
            glitch: { type: Number, default: 0 },
        },
        // Registered form id -> how many cards of it.
        cards: { type: Map, of: Number, default: () => new Map() },
        // The spell cards (registered form ids) they've favourited on the
        // All Spell Cards page (utils/catflix/collection.js).
        favourites: { type: [String], default: [] },
        // Three Legendaries forged: the Legendaries offered, waiting for them
        // to choose one (utils/catflix/shop.js forgeCards, takeLegendary).
        pending: {
            type: new Schema({ options: [String], at: Date }, { _id: false }),
            default: null,
        },
        // Toys (utils/catflix/toys.js): the knocks each ball they have has
        // left, by kind (shared/catflix/rules.js toys); null or missing when
        // they have none of that kind. `knockedAt`: the last knock counted.
        balls: {
            beach: { type: Number, default: null },
            soccer: { type: Number, default: null },
            basketball: { type: Number, default: null },
            yarn: { type: Number, default: null },
        },
        knockedAt: { type: Date, default: null },
        // Kitty Race's cheat items they have, to throw in a race
        // (utils/catflix/kittyRace.js throwItem; shared/catflix/rules.js
        // kittyRace.cheats).
        cheats: {
            tnt: { type: Number, default: 0 },
            banana: { type: Number, default: 0 },
        },
        // The last pack an admin awarded them from an event page: no more
        // than one every 30 seconds (utils/catflix/awards.js).
        awardedAt: { type: Date, default: null },
        auras: { type: [String], default: [] },
        styles: { type: [String], default: [] },
        // Football Mode's Soccer Spells they've bought (shared/catflix/rules.js
        // soccerSpells), kept for good: their pet wears one at a time.
        soccerSpells: { type: [String], default: [] },
        // Football Mode's watch streak (utils/catflix/football.js watchLook):
        // `at` their last look written down, and how long they've watched on
        // `day` (`ms`); `last` the last day that counted (watched long
        // enough), `from` the first day of the streak they're on (or, after
        // one paid, the day after: days are never used twice), `paid` the
        // day the last pack came, and `weeks` the weeks (by their Monday) a
        // streak has paid a pack for.
        footballWatch: {
            at: { type: Date, default: null },
            day: { type: String, default: null },
            ms: { type: Number, default: 0 },
            last: { type: String, default: null },
            from: { type: String, default: null },
            paid: { type: String, default: null },
            weeks: { type: [String], default: [] },
        },
        // The free egg, cracked open (its 100 taps done) but not named yet:
        // the registered form it hatches into (utils/catflix/pets.js crackEgg).
        egg: { skinId: { type: String, default: null } },
        // Show auras on pets (theirs and others') in the game.
        aurasOn: { type: Boolean, default: true },
        // Explore's coins they've picked up (utils/catflix/coins.js): the
        // play day, and the maps whose coin they took that day.
        coins: {
            day: { type: String, default: null },
            taken: { type: [String], default: [] },
        },
        // The happiness their plain praise has given pets (theirs or
        // anyone's) on `day`, the Helsinki date: at most
        // shared/catflix/rules.js care.praisePerDay (utils/catflix/pets.js).
        praised: {
            day: { type: String, default: null },
            count: { type: Number, default: 0 },
        },
        // Their best Ruin Run, in metres (utils/catflix/ruinRun.js).
        runBest: { type: Number, default: 0 },
    },
    { timestamps: true }
);

module.exports = mongoose.model("CatflixPlayer", catflixPlayerSchema);
