const crypto = require("crypto");
const { SCRATCH } = require("../../../shared/scratch/config.js");
const { DEFAULT_TICKET_TYPE, cardRules, hasStars, ticketTiers, ticketTypeOf } = require("../../../shared/scratch/tickets.js");

// Box Office Scratch as plain functions, with no database: dealing a card,
// sealing it, and what one scratch reveals. The server (utils/scratch.js)
// and the simulation (scripts/simulate-scratch.js) both play the game with
// these, so the odds the simulation measures are the real game's.

const TILE_COUNT = SCRATCH.rows * SCRATCH.cols;
const STAR = "star";
const BLANK = "blank";
const GOLDEN = "golden";
const RADIOACTIVE = "radioactive";

// A scratch that isn't allowed. The routes send `message` back with `status`.
class ScratchError extends Error {
    constructor(message, status = 400) {
        super(message);
        this.status = status;
    }
}

// A new `type` card's tiles (shared/scratch/tickets.js cardRules): a star
// ticket's are exactly SCRATCH.stars stars, the rest blank, and on one card
// in `goldenOneIn` (goldenTicketOneIn unless the server says otherwise), a
// Golden Ticket on one of the blanks. A Gamma card has no stars, one
// radioactive tile, and always a Golden Ticket. `randomInt(max)` gives a
// whole number from 0 to max - 1: crypto.randomInt, which can't be
// predicted, unless a test passes its own.
function newLayout(randomInt = crypto.randomInt, { type = DEFAULT_TICKET_TYPE, goldenOneIn } = {}) {
    const rules = cardRules(type);
    const layout = Array(TILE_COUNT).fill(BLANK);

    // Shuffle just far enough to pick the star and radioactive positions
    // (the first few of a Fisher-Yates shuffle), so every set of positions
    // is equally likely.
    const placed = rules.stars + rules.radioactive;
    const positions = [...Array(TILE_COUNT).keys()];
    for (let i = 0; i < placed; i++) {
        const j = i + randomInt(TILE_COUNT - i);
        [positions[i], positions[j]] = [positions[j], positions[i]];
    }
    for (const position of positions.slice(0, rules.stars)) layout[position] = STAR;
    for (const position of positions.slice(rules.stars, placed)) layout[position] = RADIOACTIVE;

    if (randomInt(goldenOneIn ?? rules.goldenOneIn) === 0) {
        const blanks = positions.slice(placed);
        layout[blanks[randomInt(blanks.length)]] = GOLDEN;
    }

    return layout;
}

// The seal shown on a card from the moment it's bought: sha256 of the layout
// and a secret salt. Once the card is done, the layout and salt are revealed,
// and anyone can check they give the same seal, so the layout can't have
// been changed while the card was being scratched.
function hashLayout(layout, salt) {
    return crypto.createHash("sha256").update(JSON.stringify(layout) + salt).digest("hex");
}

function sealLayout(layout) {
    const salt = crypto.randomBytes(16).toString("hex");
    return { salt, hash: hashLayout(layout, salt) };
}

// The tier a win on scratch `scratchNumber` locks in ({ scratch, key, name },
// the same on every ticket), or null.
function tierForScratch(scratchNumber) {
    return SCRATCH.tiers.find((tier) => tier.scratch === scratchNumber) ?? null;
}

// The tier `key` as a `type` ticket pays it: { scratch, key, name, ppp,
// refund } (shared/scratch/tickets.js), or null.
function tierByKey(key, type = DEFAULT_TICKET_TYPE) {
    return ticketTiers(type).find((tier) => tier.key === key) ?? null;
}

// One scratch of tile `tile` on `card` ({ layout, scratched, starsFound,
// tier, ticketType }), checked. Returns what it reveals and what changes:
//   content        "star", "blank", "golden" or "radioactive"
//   scratchNumber  1 for the first scratch, and so on
//   starsFound     stars found after it
//   tier           the key of the tier this scratch locks in, or null. Only
//                  the scratch that finds the last needed star locks one; a
//                  card that already has a tier only hunts for the Golden
//                  Ticket after that, and further stars pay nothing extra.
//   golden         it found the Golden Ticket
//   radioactive    it hit a radioactive tile (Gamma)
//   last           the card ends with it: its last scratch, or on a card
//                  without stars (Gamma), either special tile. The
//                  Golden Ticket leaves nothing more to find there, and the
//                  radioactive tile loses the scratches left.
function scratchTile(card, tile) {
    if (!Number.isInteger(tile) || tile < 0 || tile >= TILE_COUNT) {
        throw new ScratchError("Pick a tile on the card.");
    }
    if (card.scratched.includes(tile)) {
        throw new ScratchError("That tile is already scratched.", 409);
    }
    if (card.scratched.length >= SCRATCH.scratches) {
        throw new ScratchError("No scratches left on this card.", 409);
    }

    const content = card.layout[tile];
    const scratchNumber = card.scratched.length + 1;
    const starsFound = card.starsFound + (content === STAR ? 1 : 0);
    const locksTier = !card.tier && content === STAR && starsFound === SCRATCH.starsToWin;
    const golden = content === GOLDEN;
    const radioactive = content === RADIOACTIVE;
    const endsCard = radioactive || (golden && !hasStars(ticketTypeOf(card)));

    return {
        content,
        scratchNumber,
        starsFound,
        tier: locksTier ? tierForScratch(scratchNumber)?.key ?? null : null,
        golden,
        radioactive,
        last: scratchNumber === SCRATCH.scratches || endsCard,
    };
}

module.exports = {
    TILE_COUNT,
    STAR,
    BLANK,
    GOLDEN,
    RADIOACTIVE,
    ScratchError,
    newLayout,
    hashLayout,
    sealLayout,
    tierForScratch,
    tierByKey,
    scratchTile,
};
