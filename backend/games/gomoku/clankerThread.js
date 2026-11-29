const { parentPort } = require("worker_threads");
const { clankerMove } = require("../../../shared/gomoku/clanker.js");

// Clanker thinking (shared/gomoku/clanker.js, the same as Play For Fun's),
// off the server's main thread: a move takes up to about a second.
// { id, board, size, seat } in, { id, move: [x, y] } (or { id, error }) out.
parentPort.on("message", ({ id, board, size, seat }) => {
    try {
        parentPort.postMessage({ id, move: clankerMove(board, size, seat) });
    } catch (error) {
        parentPort.postMessage({ id, error: error.message });
    }
});
