const path = require("path");
const { Worker } = require("worker_threads");

// Clanker's moves for games played for PP (utils/gomokuClanker.js), worked
// out in a worker thread (games/gomoku/clankerThread.js) so the server
// keeps answering everyone else while it thinks. One worker, started the
// first time it's needed, and started again if it ever stops.
let worker = null;
let asked = 0;
const waiting = new Map();

function failAll(error) {
    for (const { reject } of waiting.values()) reject(error);
    waiting.clear();
    worker = null;
}

function start() {
    worker = new Worker(path.join(__dirname, "clankerThread.js"));
    worker.on("message", ({ id, move, error }) => {
        const job = waiting.get(id);
        waiting.delete(id);
        // Idle, it doesn't keep the server (or a test run) going by itself.
        if (waiting.size === 0) worker?.unref();
        if (!job) return;
        if (error) job.reject(new Error(error));
        else job.resolve(move);
    });
    worker.on("error", failAll);
    worker.on("exit", () => failAll(new Error("Clanker stopped thinking.")));
}

// Clanker's move on `board` (shared/gomoku/rules.js), as `seat`: resolves to [x, y].
function think(board, size, seat) {
    if (!worker) start();
    asked += 1;
    const id = asked;
    return new Promise((resolve, reject) => {
        waiting.set(id, { resolve, reject });
        worker.ref();
        worker.postMessage({ id, board, size, seat });
    });
}

module.exports = { think };
