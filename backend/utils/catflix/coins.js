const CatflixPlayer = require("../../models/catflixPlayerModel");
const Review = require("../../models/reviewModel");
const { changeWallet, dailyPp, playDay } = require("../wallet");
const { CatflixError } = require("./pets");
const { CATFLIX, coinMapsFor } = require("../../../shared/catflix/rules.js");

// Explore's coins (shared/catflix/rules.js coins): every play day, from
// 12:00 Helsinki, a coin on 3 maps picked at random (never Christmas), the
// same for everyone. A member who taps one gets half their daily PP (one a
// review they've written), rounded up, in PP: each coin once a play day.
// Which they've picked up is kept on their player (`coins`), for the day.

// What one coin gives them: { pp }.
async function coinWorth(userId) {
    const reviews = await Review.countDocuments({ user: userId });
    return Math.ceil(dailyPp(reviews) * CATFLIX.coins.share);
}

// Picks up the coin on `map`, `now`. Resolves to { pp } (what it gave).
async function takeCoin(userId, map, { now = new Date() } = {}) {
    const day = playDay(now);
    if (typeof map !== "string" || !coinMapsFor(day).includes(map)) throw new CatflixError("There's no coin there today.", 404);
    await CatflixPlayer.updateOne({ user: userId }, { $setOnInsert: { user: userId } }, { upsert: true });
    // A new day: the last one's coins forgotten.
    await CatflixPlayer.updateOne({ user: userId, "coins.day": { $ne: day } }, { $set: { coins: { day, taken: [] } } });
    const claimed = await CatflixPlayer.updateOne({ user: userId, "coins.day": day, "coins.taken": { $ne: map } }, { $push: { "coins.taken": map } });
    if (claimed.modifiedCount === 0) throw new CatflixError("You've picked up this coin today: more at 12:00.", 409);
    const pp = await coinWorth(userId);
    if (pp > 0) {
        try {
            await changeWallet(userId, () => ({ pp }), { reason: "catflixCoin" });
        } catch (error) {
            await CatflixPlayer.updateOne({ user: userId, "coins.day": day }, { $pull: { "coins.taken": map } });
            throw error;
        }
    }
    return { pp };
}

module.exports = { takeCoin, coinWorth };
