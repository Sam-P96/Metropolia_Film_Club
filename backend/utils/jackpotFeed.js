const { JACKPOT_FEED } = require("../config/jackpotFeed");

// Shares of what's lost elsewhere going into the Box Office Scratch
// jackpots (config/jackpotFeed.js): from stakes lost to Clanker at Kino
// Farkle (utils/farkle.js), from what King Loan Shark takes
// (utils/loanShark/), from Box Office Crash rounds (utils/crash.js), from
// Forrest Bounce runs (utils/forrest.js), Wormhole Serpent runs
// (utils/serpent.js), and from Catflix No Chill's Ruin
// Runs and Kitty Races (utils/catflix/). The pools themselves are
// utils/scratch.js's. For Box Office Crash and Kino Farkle against Clanker,
// the rest of what was lost goes to Double or Nothing's bonus pot
// (utils/double.js feedBonusPot): half to each.

// `share` (0.75) of `amount`, rounded up to a whole point, without floating
// point surprises.
function feedShare(amount, share) {
    if (!(amount > 0)) return 0;
    const basisPoints = Math.round(share * 10000);
    return Math.floor((amount * basisPoints + 9999) / 10000);
}

// Feeds `amount` into the pools. Never throws: the game or the loan it
// came from has already happened, and the pools only miss this share.
// Resolves to the shares fed ({ standard, premium, vip }), or null.
async function feed(amount, from) {
    if (!(amount > 0)) return null;
    try {
        // Here, not at the top: utils/scratch.js reaches the wallet, which
        // reaches Loan Shark.
        const { feedJackpots } = require("./scratch");
        return await feedJackpots(amount);
    } catch (error) {
        console.error(`Couldn't feed the scratch jackpots from ${from}:`, error.message);
        return null;
    }
}

// The rest of `lost` (what didn't go to the jackpots: `toJackpots`) into
// Double or Nothing's bonus pot. Never throws, like feed.
async function feedDoubleBonus(lost, toJackpots, from) {
    const amount = lost - toJackpots;
    if (!(amount > 0)) return 0;
    try {
        // Here, not at the top, like utils/scratch.js.
        const { feedBonusPot } = require("./double");
        return await feedBonusPot(amount);
    } catch (error) {
        console.error(`Couldn't feed Double or Nothing's bonus pot from ${from}:`, error.message);
        return 0;
    }
}

// `lost` points, split: `key`'s share (config/jackpotFeed.js) to the
// jackpots, the rest to Double or Nothing's bonus pot. Resolves to the
// jackpots' shares, like feed.
async function feedSplit(lost, key, from) {
    const toJackpots = feedShare(lost, JACKPOT_FEED[key]);
    const [fed] = await Promise.all([feed(toJackpots, from), JACKPOT_FEED.doubleBonus.includes(key) ? feedDoubleBonus(lost, toJackpots, from) : null]);
    return fed;
}

// A stake of `stake` points was lost to Clanker.
const feedFromClanker = (stake) => feedSplit(stake, "farkleClanker", "Kino Farkle");

// A stake of `stake` points was lost to Clanker at Infinite Gomoku (utils/gomokuClanker.js).
const feedFromGomokuClanker = (stake) => feed(feedShare(stake, JACKPOT_FEED.gomokuClanker), "Infinite Gomoku");

// King Loan Shark took `taken` points: a repayment, or Kaveri's collecting.
const feedFromLoanShark = (taken) => feed(feedShare(taken, JACKPOT_FEED.loanShark), "Loan Shark");

// A Box Office Crash round lost `lost` points, all its players together.
const feedFromCrash = (lost) => feedSplit(lost, "crash", "Box Office Crash");

// A Forrest Bounce run lost `lost` points.
const feedFromForrest = (lost) => feed(feedShare(lost, JACKPOT_FEED.forrest), "Forrest Bounce");

// A Wormhole Serpent run lost `lost` points.
const feedFromSerpent = (lost) => feed(feedShare(lost, JACKPOT_FEED.serpent), "Wormhole Serpent");

// A Ruin Run lost `lost` points.
const feedFromRuinRun = (lost) => feed(feedShare(lost, JACKPOT_FEED.ruinRun), "Ruin Run");

// Kitty Race bets of `lost` points lost, all of a race's together.
const feedFromKittyRace = (lost) => feed(feedShare(lost, JACKPOT_FEED.kittyRace), "Kitty Race");

module.exports = { feedShare, feedFromClanker, feedFromGomokuClanker, feedFromLoanShark, feedFromCrash, feedFromForrest, feedFromSerpent, feedFromRuinRun, feedFromKittyRace };
