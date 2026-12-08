// Plays a million Box Office Scratch cards of each ticket type with the real
// game logic (games/scratch/engine.js and the numbers in
// shared/scratch/config.js), scratching tiles in a random order, and prints
// how often each tier came up, how often the Golden Ticket was found, and
// the return to player, next to the exact odds (shared/scratch/odds.js).
// Each star ticket has its own jackpot pool, as in the game. A Gamma
// ticket costs 33% of the biggest pool and its Golden Ticket wins that pool:
// measured here with the pools at their seeds, as odds.js works it out.
// Nothing touches the database.
//
// From backend/:  npm run simulate:scratch                     (every type)
//            or:  node scripts/simulate-scratch.js vip          (one type)
//            or:  node scripts/simulate-scratch.js gamma
//            or:  node scripts/simulate-scratch.js premium 200000
//            or:  node scripts/simulate-scratch.js 200000       (every type, fewer cards)
const crypto = require("crypto");
const { SCRATCH } = require("../../shared/scratch/config.js");
const { scratchOdds } = require("../../shared/scratch/odds.js");
const { POOL_TYPES, TICKET_TYPES, biggestPool, cardRules, hasPool, isTicketType, poolFeedOf, priceShareText, ticketType } = require("../../shared/scratch/tickets.js");
const { GOLDEN, TILE_COUNT, newLayout, scratchTile, tierByKey } = require("../games/scratch/engine");

const args = process.argv.slice(2);
const typeArg = args.find((arg) => !/^\d+$/.test(arg));
const CARDS = Number(args.find((arg) => /^\d+$/.test(arg))) || 1_000_000;

if (typeArg && typeArg !== "all" && !isTicketType(typeArg)) {
    console.error(`No ticket type "${typeArg}". Pick one of: ${TICKET_TYPES.join(", ")}, or "all".`);
    process.exit(1);
}
const TYPES = !typeArg || typeArg === "all" ? TICKET_TYPES : [typeArg];

// One `type` card, all its scratches used (or until it ends sooner: a Gamma
// card's special tiles), tiles picked in a random order.
function playCard(randomInt, type) {
    const card = { ticketType: type, layout: newLayout(randomInt, { type }), scratched: [], starsFound: 0, tier: null };
    const order = [...Array(TILE_COUNT).keys()];
    let golden = false;
    let radioactive = false;

    for (let i = 0; i < SCRATCH.scratches; i++) {
        const j = i + randomInt(TILE_COUNT - i);
        [order[i], order[j]] = [order[j], order[i]];

        const result = scratchTile(card, order[i]);
        card.scratched.push(order[i]);
        card.starsFound = result.starsFound;
        if (result.tier) card.tier = result.tier;
        if (result.golden) golden = true;
        if (result.radioactive) radioactive = true;
        if (result.last) break;
    }

    return { tier: card.tier, golden, radioactive, hadGolden: card.layout.includes(GOLDEN) };
}

// What a Gamma Golden Ticket wins with every pool at its seed: the biggest.
const SEED_BIGGEST = biggestPool(Object.fromEntries(POOL_TYPES.map((pool) => [pool, ticketType(pool).jackpotSeed]))).amount;

const percent = (n) => `${(n * 100).toFixed(2)}%`;

// Plays CARDS cards of `key`, prints how it went, and returns the measured
// and expected return to player, with the margin the measurement could be
// off by from chance alone (two standard errors, about 95% sure).
function simulate(key) {
    const type = ticketType(key);
    const expected = scratchOdds(key);
    // Gamma's price, with the pools at their seeds.
    const price = expected.price;
    const started = Date.now();
    const counts = Object.fromEntries(SCRATCH.tiers.map((tier) => [tier.key, 0]));
    let losses = 0;
    let radioactiveHits = 0;
    let goldenCards = 0;
    let goldenHits = 0;
    let paidOut = 0;
    let jackpotPaid = 0;
    let pool = type.jackpotSeed;
    // Each card's return, as a share of its price, for the margin.
    let sumSquares = 0;

    for (let i = 0; i < CARDS; i++) {
        // Buying the ticket adds to its type's pool before it's scratched.
        pool += type.jackpotContribution;

        const { tier, golden, radioactive, hadGolden } = playCard(crypto.randomInt, key);
        if (hadGolden) goldenCards += 1;
        if (radioactive) radioactiveHits += 1;

        let back = 0;
        if (tier) {
            counts[tier] += 1;
            const won = tierByKey(tier, key);
            back += won.refund ? price : won.ppp;
        } else if (!golden) {
            losses += 1;
        }
        paidOut += back;

        if (golden) {
            const won = hasPool(key) ? pool : SEED_BIGGEST;
            goldenHits += 1;
            jackpotPaid += won;
            back += won;
            pool = type.jackpotSeed;
        }
        sumSquares += (back / price) ** 2;
    }

    const spent = CARDS * price;
    const rtp = (paidOut + jackpotPaid) / spent;
    const margin = 2 * Math.sqrt((sumSquares / CARDS - rtp ** 2) / CARDS);

    console.log(`\n=== ${type.name}: ${price} points a ticket${hasPool(key) ? "" : `, ${priceShareText(key)} of the biggest pool at its seed`} ===`);
    console.log(`${CARDS.toLocaleString("en-US")} cards in ${((Date.now() - started) / 1000).toFixed(1)} s\n`);
    console.log("Tier                 Cards       Actual   Expected   Pays");
    for (const tier of expected.tiers) {
        console.log(
            `${tier.name.padEnd(20)} ${String(counts[tier.key]).padStart(8)}   ${percent(counts[tier.key] / CARDS).padStart(7)}   ${percent(tier.chance).padStart(7)}    ${
                tier.refund ? "price back" : `${tier.ppp} P-PP`
            }`
        );
    }
    console.log(`${SCRATCH.loss.name.padEnd(20)} ${String(losses).padStart(8)}   ${percent(losses / CARDS).padStart(7)}   ${percent(expected.loss).padStart(7)}`);

    console.log(`\nCards with a Golden Ticket   1 in ${(CARDS / goldenCards).toFixed(1)}  (expected 1 in ${cardRules(key).goldenOneIn})`);
    console.log(`Golden Ticket found          1 in ${(CARDS / goldenHits).toFixed(1)}  (expected 1 in ${expected.goldenOneIn.toFixed(1)}), ${goldenHits} jackpots`);
    if (cardRules(key).radioactive) {
        console.log(`Radioactive tile hit         ${percent(radioactiveHits / CARDS)}  (expected ${percent(expected.radioactive)})`);
    }
    console.log(
        hasPool(key)
            ? `Average jackpot              ${(jackpotPaid / goldenHits).toFixed(1)} P-PP  (seed ${type.jackpotSeed}, +${type.jackpotContribution} a ticket)`
            : `Jackpot won                  ${SEED_BIGGEST} P-PP each, the biggest pool at its seed (+${poolFeedOf(key, price)} back into the pools a ticket)`
    );

    console.log(`\nSpent on tickets             ${spent.toLocaleString("en-US")}`);
    console.log(`Paid back, tiers             ${paidOut.toLocaleString("en-US")}  (${percent(paidOut / spent)})`);
    console.log(`Paid back, jackpots          ${jackpotPaid.toLocaleString("en-US")}  (${percent(jackpotPaid / spent)})`);
    console.log(`Return to player             ${percent(rtp)} ± ${percent(margin)}  (expected ${percent(expected.rtp)})`);

    return { name: type.name, rtp, margin, expected: expected.rtp };
}

console.log(`Box Office Scratch: ${CARDS.toLocaleString("en-US")} cards of each type`);
const results = TYPES.map(simulate);

if (results.length > 1) {
    console.log("\n=== Return to player ===");
    console.log("Type        Measured             Expected   Within the margin");
    for (const { name, rtp, margin, expected } of results) {
        const within = Math.abs(rtp - expected) <= margin;
        console.log(`${name.padEnd(10)}  ${`${percent(rtp)} ± ${percent(margin)}`.padEnd(19)}  ${percent(expected).padStart(7)}    ${within ? "yes" : "NO"}`);
    }
}
