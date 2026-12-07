const { SCRATCH } = require("../../shared/scratch/config.js");

// What fills the Box Office Scratch jackpots besides the tickets themselves
// (shared/scratch/config.js jackpotContribution): a share of what's lost
// elsewhere on the site (utils/jackpotFeed.js). Each share is rounded up to
// a whole point.
const JACKPOT_FEED = {
    // How each amount fed in is shared between the three pools:
    // shared/scratch/config.js jackpotSplit, the same split that shares
    // out what a Gamma ticket feeds back in. Adds up to 1, so all of it
    // goes in (utils/scratch.js splitFeed).
    split: SCRATCH.jackpotSplit,

    // Of a stake (PP and P-PP) lost to Clanker at Kino Farkle, however the
    // game was lost: beaten, resigned, left or timed out. The other half
    // goes to Double or Nothing's bonus pot (doubleBonus below).
    farkleClanker: 0.5,
    // Of a stake lost to Clanker at Infinite Gomoku, however the game was
    // lost: five in a row, given up or timed out.
    gomokuClanker: 0.9,

    // Of everything King Loan Shark takes (PP and P-PP): what members pay
    // him back, and what Kaveri collects.
    loanShark: 0.5,

    // Of what a Box Office Crash round loses (PP and P-PP): each player's
    // bet, less whatever came back to them (half of it, in a protected
    // round). Lord Gang Orca's all in too. The other half goes to Double or
    // Nothing's bonus pot (doubleBonus below).
    crash: 0.5,

    // For these, what isn't fed to the jackpots above goes to Double or
    // Nothing's bonus pot instead (up to its cap: shared/double/config.js),
    // so all of what was lost goes somewhere: half and half.
    doubleBonus: ["farkleClanker", "crash"],

    // Of what a Forrest Bounce run loses (PP and P-PP): its entry, less what
    // its cash-out paid. All of it for a run thrown away, let go when a new
    // one started, not counted, or never finished.
    forrest: 1,

    // Of what a Wormhole Serpent run loses (PP and P-PP): its bet, less
    // what its cash-out paid; all of it for a run thrown away or never
    // finished, like Forrest Bounce.
    serpent: 1,

    // Catflix No Chill. Of what a Ruin Run loses (PP and P-PP): its bet,
    // less what its cash-out paid; all of it for a run thrown away or never
    // finished, like Forrest Bounce.
    ruinRun: 1,
    // Of every Kitty Race bet lost (PP and P-PP): any cat but yours won.
    kittyRace: 0.9,
};

module.exports = { JACKPOT_FEED };
