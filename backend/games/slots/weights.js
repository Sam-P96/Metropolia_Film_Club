const { SLOTS } = require("../../../shared/slots/config.js");

// How often each of the Slot Machine's 6 symbols lands at the base table,
// as shares of 1: about 90.7% RTP (lines paying both ways). Server only,
// like everything about the odds (luck.js). The tuning script
// (scripts/tune-slots.js) makes every table from these by shifting weight
// between the four higher symbols and the two lower ones, keeping their
// order: the logo is the rarest. (The Clapperboard was taken out; its
// share went to the Ticket and the Popcorn, in proportion.) This table
// sits just past the bottom of the RTP's dip, 90.2%, where it's 90.7%, so
// every table above it is a step up.
const BASE_WEIGHTS = {
    ticket: 0.3398,
    popcorn: 0.2852,
    map: 0.1299,
    ring: 0.1009,
    gauntlet: 0.0866,
    logo: 0.0576,
};

// The saved tables are whole numbers out of this, for drawing with
// crypto.randomInt.
const WEIGHT_TOTAL = 1_000_000;

// The symbols from most to least likely: the order no table may change.
function rarityOrder(weights) {
    return SLOTS.symbols.map((symbol) => symbol.key).sort((a, b) => weights[b] - weights[a]);
}

// Whether `weights` keeps the base table's order, every step strictly.
function keepsRarityOrder(weights) {
    const order = rarityOrder(BASE_WEIGHTS);
    return order.every((key, i) => i === 0 || weights[order[i - 1]] > weights[key]);
}

module.exports = { BASE_WEIGHTS, WEIGHT_TOTAL, rarityOrder, keepsRarityOrder };
