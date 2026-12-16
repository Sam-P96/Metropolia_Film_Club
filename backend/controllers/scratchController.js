const { WalletError } = require("../utils/wallet");
const { ScratchError } = require("../games/scratch/engine");
const { buyCard, collectCard, currentCard, hoursView, jackpotView, revealCard, scratchCard, weekendLimits } = require("../utils/scratch");
const { DEFAULT_TICKET_TYPE } = require("../../shared/scratch/tickets.js");

// Box Office Scratch. The game is in games/scratch/engine.js, saving and
// paying out in utils/scratch.js; these only read the request and answer.

// A refusal from the game or the wallet (not enough points, a tile already
// scratched): its message, with its status. Anything else is a real error.
function refusal(res, error) {
    if (error instanceof ScratchError || error instanceof WalletError) {
        return res.status(error.status).json({ error: error.message });
    }
    throw error;
}

// Every ticket type's jackpot pool, and their recent winners, for anyone.
async function getJackpot(req, res) {
    res.json(await jackpotView());
}

// Whether each ticket type is on sale right now, and when that next changes,
// by the server's clock, for anyone.
function getHours(req, res) {
    res.json(hoursView());
}

// In a Double Prize Weekend, how many doubled cards of each ticket they
// have left today (any more are ordinary cards): { on, perDay, left:
// { standard, premium, vip } }, or { on: false }. Always with `capped`:
// how many Gamma tickets they can still buy today and this week ({ gamma:
// { perDay, perWeek, today, thisWeek, left } }), and `freePlays`: the FREE
// PLAY tickets they hold ({ gamma: { eventTitle, at } }, or {}).
async function getLimits(req, res) {
    res.json(await weekendLimits(req.user._id));
}

// Their card to show: the one being scratched, or the last finished one not
// yet revealed. { card }, null if neither.
async function getCurrentCard(req, res) {
    res.json({ card: await currentCard(req.user._id) });
}

// Buy a ticket, { type, maxPrice }: type 'standard', 'premium', 'vip' or
// 'gamma' (Standard if it's left out). A Gamma ticket costs 33% of the
// biggest jackpot right now; `maxPrice` is what the page showed, and a
// price above it is refused with a 409. 201 with the new card and its seal; 409 if they already have
// one going (so a double tap only ever buys one); 400 if they don't have
// the points or the type isn't one; 403 for a VIP ticket out of its hours,
// or a Gamma ticket past its limits (1 a day, 3 a week). `freePlay: true`
// plays their FREE PLAY ticket of that type instead, for nothing (409 if
// they don't hold one).
async function postCard(req, res) {
    try {
        const maxPrice = Number.isFinite(req.body?.maxPrice) ? req.body.maxPrice : null;
        const freePlay = req.body?.freePlay === true;
        res.status(201).json(await buyCard(req.user._id, req.body?.type ?? DEFAULT_TICKET_TYPE, new Date(), { maxPrice, freePlay }));
    } catch (error) {
        refusal(res, error);
    }
}

// One scratch, { tile }: the position on the card, 0 to 15. Answers with
// what was under it and the card after, including any win.
async function postScratch(req, res) {
    try {
        res.json(await scratchCard(req.user._id, req.params.id, req.body?.tile));
    } catch (error) {
        refusal(res, error);
    }
}

// "Collect": end the card now, leaving its scratches left unused.
async function postCollect(req, res) {
    try {
        res.json(await collectCard(req.user._id, req.params.id));
    } catch (error) {
        refusal(res, error);
    }
}

// "Reveal card", once it's done: the full layout and the salt, to check
// against the seal.
async function getReveal(req, res) {
    try {
        res.json(await revealCard(req.user._id, req.params.id));
    } catch (error) {
        refusal(res, error);
    }
}

module.exports = { getJackpot, getHours, getLimits, getCurrentCard, postCard, postScratch, postCollect, getReveal };
