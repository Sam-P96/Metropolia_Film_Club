const { WalletError } = require("../utils/wallet");
const { MoveError } = require("../games/gomoku/engine");
const clanker = require("../utils/gomokuClanker");
const { pointsOf } = require("../utils/gomoku");

// Infinite Gomoku against Clanker for PP (utils/gomokuClanker.js). Every
// answer is { game, points }: the game (null if none is going) and their
// PP and P-PP together.
const answer = (work) => async (req, res) => {
    try {
        const game = await work(req);
        res.json({ game: game ? clanker.gameView(game) : null, points: await pointsOf(req.user._id) });
    } catch (error) {
        if (error instanceof MoveError || error instanceof WalletError) return res.status(error.status).json({ error: error.message });
        throw error;
    }
};

const getClankerGame = answer((req) => clanker.openGameOf(req.user._id));
const startClankerGame = answer((req) => clanker.startGame(req.user._id, Number(req.body?.stake)));
const moveClankerGame = answer((req) => clanker.playMove(req.user._id, { x: req.body?.x, y: req.body?.y, version: req.body?.version }));
const giveUpClankerGame = answer((req) => clanker.giveUp(req.user._id));

module.exports = { getClankerGame, startClankerGame, moveClankerGame, giveUpClankerGame };
