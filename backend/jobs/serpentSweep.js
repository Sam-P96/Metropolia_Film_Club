const cron = require("node-cron");
const { sweepSerpentRuns } = require("../utils/serpent");

// Every 10 minutes: Wormhole Serpent runs nobody came back to finish (a
// page closed mid-run) are let go, and their bets go to the Box Office
// Scratch jackpots (utils/serpent.js sweepSerpentRuns). A member's next run
// lets theirs go too, so this is only for runs nobody comes back for.
let task = null;

async function runSweep() {
    try {
        const count = await sweepSerpentRuns();
        if (count) console.log(`Serpent sweep: ${count} unfinished run${count === 1 ? "" : "s"} let go.`);
    } catch (error) {
        console.error("Serpent sweep failed:", error.message);
    }
}

// Call once, after the database is connected. Sweeps straight away too.
function startSerpentSweep() {
    if (task) return;

    task = cron.schedule("*/10 * * * *", runSweep, { name: "serpent-sweep", noOverlap: true });
    runSweep();
}

module.exports = { startSerpentSweep, runSweep };
