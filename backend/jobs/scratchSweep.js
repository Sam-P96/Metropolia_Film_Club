const cron = require("node-cron");
const { growJackpots, jackpotView, sweepScratchCards } = require("../utils/scratch");

// Every 10 minutes: pays Box Office Scratch wins and jackpots that a failure
// left unpaid, and refunds tickets stuck half-bought (utils/scratch.js
// sweepScratchCards). Opening the game pays what's owed on the spot too, so
// this is only for cards nobody comes back to. The first sweep of each
// Helsinki day also grows the jackpots by 1% (utils/scratch.js
// growJackpots), so they grow within 10 minutes of midnight, and on
// starting, for any days the server was off.
let task = null;

async function runSweep() {
    try {
        const grew = await growJackpots();
        if (Object.keys(grew).length) console.log(`Scratch jackpots grew: ${JSON.stringify(grew)}.`);
    } catch (error) {
        console.error("Growing the scratch jackpots failed:", error.message);
    }
    try {
        const { paid, refunded } = await sweepScratchCards();
        if (paid || refunded) console.log(`Scratch sweep: ${paid} paid out, ${refunded} refunded.`);
    } catch (error) {
        console.error("Scratch sweep failed:", error.message);
    }
}

// Call once, after the database is connected. Makes sure every ticket
// type's jackpot pool exists (new ones at their seed), and sweeps straight
// away.
function startScratchSweep() {
    if (task) return;

    task = cron.schedule("*/10 * * * *", runSweep, { name: "scratch-sweep", noOverlap: true });
    jackpotView().catch((error) => console.error("Couldn't set up the jackpots:", error.message));
    runSweep();
}

module.exports = { startScratchSweep, runSweep };
