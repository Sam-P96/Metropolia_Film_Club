const mongoose = require("mongoose");
const ScratchCard = require("../models/scratchCardModel");
const ScratchFreePlay = require("../models/scratchFreePlayModel");
const Jackpot = require("../models/jackpotModel");
const GoldenRush = require("../models/goldenRushModel");
const Notification = require("../models/notificationModel");
const User = require("../models/userModel");
const WalletTx = require("../models/walletTxModel");
const { WalletError, changeWallet, credit, leaderboardStages, spend } = require("./wallet");
const { noteAdminRush, noteGoldenRush, noteScratchJackpot, noteScratchWin } = require("./notify");
const { AdminEventsError, loadAdminEvents, rushAudience, setRush, setRushTold, vipAllDay } = require("./adminEvents");
const { announceJackpot } = require("../games/farkle/live");
const { RADIOACTIVE, ScratchError, TILE_COUNT, newLayout, scratchTile, sealLayout, tierByKey } = require("../games/scratch/engine");
const { SCRATCH } = require("../../shared/scratch/config.js");
const { HAPPY_HOURS, goldenTicketOneIn, helsinkiDay, windowAt } = require("../games/happyHours");
const { JACKPOT_FEED } = require("../config/jackpotFeed");
const { DOUBLE_PRIZES, doublePrizeWeekend } = require("../../shared/events.js");
const {
    DEFAULT_TICKET_TYPE,
    POOL_TYPES,
    STAR_TICKET_TYPES,
    TICKET_TYPES,
    biggestPool,
    buyLimits,
    describeHours,
    hasPool,
    hasStars,
    poolFeedOf,
    priceOf,
    pricedByJackpot,
    isTicketType,
    ticketHours,
    ticketType,
    ticketTypeOf,
} = require("../../shared/scratch/tickets.js");

// Box Office Scratch in the database: buying a card, scratching it, paying
// out, and the jackpots. The game itself is in games/scratch/engine.js and
// its numbers in shared/scratch/config.js.

// Each star ticket type's jackpot pool is a document of its own, with the
// type's key as its id, except Standard's: it keeps "main", the one pool
// there was before there were ticket types, so its amount and winners carry
// on. Gamma has no pool: its tickets feed the others, and its Golden Ticket
// wins the biggest of them.
const jackpotId = (type) => (type === DEFAULT_TICKET_TYPE ? "main" : type);
const JACKPOT_IDS = POOL_TYPES.map(jackpotId);

// How many wins "Recent jackpots" keeps, per pool and in all.
const RECENT_JACKPOTS = 10;

// A card is bought within a second. One still "pending" after this never
// got going (the server stopped between making it and taking the price), so
// the sweep hands back whatever was taken and deletes it.
const STUCK_PENDING_MS = 10 * 60 * 1000;

// How long a finished card that hasn't been revealed is still offered when
// they come back, with its "Reveal card" button.
const UNREVEALED_KEPT_MS = 24 * 60 * 60 * 1000;

// ---- The jackpots ----

// Makes any ticket type's pool that doesn't exist yet, at its seed. Pools
// already there are left alone.
async function seedJackpots() {
    await Promise.all(
        POOL_TYPES.map((type) =>
            Jackpot.collection.updateOne(
                { _id: jackpotId(type) },
                { $setOnInsert: { amount: ticketType(type).jackpotSeed, recent: [] } },
                { upsert: true }
            )
        )
    );
}

// The pools as the page shows them: { amounts: { standard, premium, vip },
// recent: [{ username, amount, at, ticketType }] }, the recent wins of every
// type together, newest first (a Gamma win is in the list of the pool it
// won). Makes any pool that isn't there yet.
async function jackpotView() {
    let pools = await Jackpot.find({ _id: { $in: JACKPOT_IDS } }).lean();
    if (pools.length < JACKPOT_IDS.length) {
        await seedJackpots();
        pools = await Jackpot.find({ _id: { $in: JACKPOT_IDS } }).lean();
    }

    const byId = new Map(pools.map((pool) => [pool._id, pool]));
    const amounts = {};
    const recent = [];
    for (const type of POOL_TYPES) {
        const pool = byId.get(jackpotId(type));
        amounts[type] = pool.amount;
        for (const win of pool.recent) {
            recent.push({ username: win.username, amount: win.amount, at: win.at, ticketType: win.ticketType ?? type });
        }
    }
    recent.sort((a, b) => new Date(b.at) - new Date(a.at));

    return { amounts, recent: recent.slice(0, RECENT_JACKPOTS) };
}

// A pool after `amount` more P-PP, as an update pipeline's expression: no
// further than SCRATCH.jackpotMax. One somehow over the cap already is left
// as it is, never cut down.
const cappedAdd = (current, amount) => ({ $max: [current, { $min: [SCRATCH.jackpotMax, { $add: [current, amount] }] }] });

// `amount` P-PP into `type`'s pool, in one atomic step (starting from the
// seed if there's no pool yet), up to SCRATCH.jackpotMax, and every page
// showing the game hears the new amount.
async function addToPool(type, amount) {
    const { jackpotSeed } = ticketType(type);
    const pool = await Jackpot.collection.findOneAndUpdate(
        { _id: jackpotId(type) },
        [{
            $set: {
                amount: cappedAdd({ $ifNull: ["$amount", jackpotSeed] }, amount),
                recent: { $ifNull: ["$recent", []] },
            },
        }],
        { upsert: true, returnDocument: "after" }
    );
    announceJackpot(type, pool.amount);
}

// "2026-12-28" (a helsinkiDay) as a count of days, to count the days
// between two.
const dayNumber = (day) => Math.round(Date.parse(`${day}T00:00:00Z`) / (24 * 60 * 60 * 1000));

// The most days of growth one call catches up on.
const MAX_GROWTH_DAYS = 366;

// The jackpots' daily growth (SCRATCH.jackpotGrowth): once a Helsinki day,
// from 00:00, each pool grows by 1% of itself, rounded down, a day at a
// time for any days missed (the server was off), never past
// SCRATCH.jackpotMax. A pool keeps the day it last grew (`grewOn`); one
// without it starts counting that day. Run often (jobs/scratchSweep.js):
// any run after the first on a day changes nothing. Resolves to the pools
// that grew, { type: amount }.
async function growJackpots(now = new Date()) {
    await seedJackpots();
    const today = helsinkiDay(now);
    const per10000 = Math.round(SCRATCH.jackpotGrowth * 10000);
    const grew = {};
    for (const type of POOL_TYPES) {
        const pool = await Jackpot.findOne({ _id: jackpotId(type), grewOn: { $ne: today } }).lean();
        if (!pool) continue;
        const days = pool.grewOn ? Math.min(MAX_GROWTH_DAYS, Math.max(0, dayNumber(today) - dayNumber(pool.grewOn))) : 0;
        let grown = pool.amount;
        for (let day = 0; day < days && grown < SCRATCH.jackpotMax; day++) grown += Math.floor((grown * per10000) / 10000);
        // Added to the pool as it is by then (tickets go on adding to it), and
        // only by this run: another that got there first leaves it be.
        const after = await Jackpot.collection.findOneAndUpdate(
            { _id: pool._id, grewOn: pool.grewOn ?? null },
            [{ $set: { amount: cappedAdd("$amount", Math.max(0, grown - pool.amount)), grewOn: today } }],
            { returnDocument: "after" }
        );
        if (after && after.amount !== pool.amount) {
            grew[type] = after.amount;
            announceJackpot(type, after.amount);
        }
    }
    return grew;
}

// A `type` ticket was sold for `price`: its share goes into that type's
// pool, or for a Gamma ticket, half of what it cost (rounded up) is spread
// between the pools (feedJackpots). The rest of a Gamma ticket's price is
// gone for good.
async function addToJackpot(type, price) {
    if (hasPool(type)) await addToPool(type, ticketType(type).jackpotContribution);
    else if (poolFeedOf(type, price) > 0) await feedJackpots(poolFeedOf(type, price));
}

// `amount` whole points shared between the pools by `split` (config/
// jackpotFeed.js), so the shares add up to exactly `amount`: each gets its
// share rounded down, and the points left over go to the biggest leftover
// fractions (the first in `split` on a tie). 100 -> 15 / 35 / 50, 8 -> 1 /
// 3 / 4, 1 -> 0 / 0 / 1.
function splitFeed(amount, split = JACKPOT_FEED.split) {
    const parts = Object.entries(split).map(([type, share]) => {
        const exact = amount * Math.round(share * 10000);
        return { type, whole: Math.floor(exact / 10000), over: exact % 10000 };
    });
    let left = amount - parts.reduce((sum, part) => sum + part.whole, 0);
    for (const part of [...parts].sort((a, b) => b.over - a.over)) {
        if (left <= 0) break;
        part.whole += 1;
        left -= 1;
    }
    return Object.fromEntries(parts.map((part) => [part.type, part.whole]));
}

// `amount` P-PP from elsewhere on the site (utils/jackpotFeed.js), shared
// between the pools. Resolves to the shares, { standard, premium, vip }.
async function feedJackpots(amount) {
    const shares = splitFeed(amount);
    for (const [type, share] of Object.entries(shares)) {
        if (share > 0) await addToPool(type, share);
    }
    return shares;
}

// How many times a Gamma card looks at the pools again when another win
// empties the one it picked first (claimJackpot), before it takes whatever
// that pool has.
const GAMMA_CLAIM_TRIES = 5;

// `card` found the Golden Ticket: it wins the whole pool of its ticket type,
// or on a Gamma card, the whole of the biggest pool at the moment it claims
// (claimPool). Returns the amount won. A card only ever claims one pool:
// paying a Gamma card again after a failure finds the pool it already won.
// Two Gamma Golden Tickets at the same time never share the biggest pool:
// the first claim takes all of it (it goes back to its seed), and the
// second takes whichever pool is the biggest after that, usually the next
// biggest. A Gamma claim only goes through if the pool it picked still has
// at least what it read; if another win emptied it in between, it looks at
// the pools again.
async function claimJackpot(card) {
    const type = ticketTypeOf(card);
    if (hasPool(type)) return claimPool(card, type);

    for (let tries = 1; ; tries++) {
        const won = await Jackpot.findOne({ _id: { $in: JACKPOT_IDS }, "recent.card": card._id }).lean();
        const claimed = won?.recent.find((win) => String(win.card) === String(card._id));
        if (claimed) return claimed.amount;

        const { amounts } = await jackpotView();
        const biggest = biggestPool(amounts);
        const amount = await claimPool(card, biggest.type, tries < GAMMA_CLAIM_TRIES ? biggest.amount : null);
        if (amount !== null) return amount;
    }
}

// `card` wins all of `poolType`'s pool. One atomic step empties it back to
// its seed and adds the win to "Recent jackpots", both from the pool as it
// was at that instant, so two winners at the same moment can't both take
// the same pool: the second gets what has built up since. A card can only
// claim once ("recent.card" can't already be it), so paying again after a
// failure gets the same amount, not a second pool. The win is marked with
// the card's own ticket type (Gamma, on a Gamma card). Returns the amount.
// `atLeast` (a Gamma card's claim): only if the pool still has at least
// that much; null if it doesn't (another win emptied it first).
async function claimPool(card, poolType, atLeast = null) {
    const { jackpotSeed } = ticketType(poolType);
    const winner = await User.findById(card.user).select("username").lean();

    const before = await Jackpot.collection.findOneAndUpdate(
        { _id: jackpotId(poolType), "recent.card": { $ne: card._id }, ...(atLeast !== null && { amount: { $gte: atLeast } }) },
        [{
            $set: {
                recent: {
                    $slice: [
                        {
                            $concatArrays: [
                                [{
                                    user: card.user,
                                    username: winner?.username ?? "A former member",
                                    amount: "$amount",
                                    card: card._id,
                                    ticketType: ticketTypeOf(card),
                                    at: "$$NOW",
                                }],
                                "$recent",
                            ],
                        },
                        RECENT_JACKPOTS,
                    ],
                },
                amount: jackpotSeed,
            },
        }],
        { returnDocument: "before" }
    );

    if (before) {
        announceJackpot(poolType, jackpotSeed, { won: true });
        return before.amount;
    }

    // Already claimed for this card (paying again after a failure), or there
    // was no pool yet.
    const pool = await Jackpot.findById(jackpotId(poolType)).lean();
    const claimed = pool?.recent.find((win) => String(win.card) === String(card._id));
    if (claimed) return claimed.amount;
    // Another win emptied it first: claimJackpot looks at the pools again.
    if (atLeast !== null) return null;

    await seedJackpots();
    return claimJackpot(card);
}

// ---- The Golden Rush ----
// Twice a day, for an hour at a time, at times that change every day
// (games/happyHours.js): one card in 50 hides the Golden Ticket instead of
// one in 200, whatever the ticket. Nobody's told, except for the one member
// goldenRushNotice picks when a jackpot has grown big.

// One card in how many hides the Golden Ticket, for a card bought at `now`:
// { oneIn, rush }, `rush` saying it's the Golden Rush's odds.
function goldenOdds(now = new Date()) {
    const oneIn = goldenTicketOneIn(SCRATCH.goldenTicketOneIn, now);
    return { oneIn, rush: oneIn < SCRATCH.goldenTicketOneIn };
}

// The ordinary odds (not the rush's) for `userId`'s next card at `now`:
// goldenTicketOneIn, made worse by SCRATCH.bulkGolden for every `every`
// cards of any ticket they've already bought today. In a Golden Rush window
// nobody's made worse. Capped where crypto.randomInt still takes it.
async function ordinaryGoldenOneIn(userId, now = new Date()) {
    if (goldenOdds(now).rush) return SCRATCH.goldenTicketOneIn;
    const { every, factor } = SCRATCH.bulkGolden;
    const bought = await ScratchCard.countDocuments({ user: userId, boughtDay: helsinkiDay(now) });
    const steps = Math.floor(bought / every);
    return Math.min(SCRATCH.goldenTicketOneIn * factor ** steps, 2 ** 47);
}

// A random member to tell, never the richest one (the top of the PP
// Leaderboard) nor anyone in `besides`, or null if there's nobody else.
async function memberToTell(besides = []) {
    const [richest] = await User.aggregate([...leaderboardStages({ username: 1 }), { $limit: 1 }]);
    const left = [...(richest ? [richest._id] : []), ...besides];
    const [picked] = await User.aggregate([{ $match: left.length ? { _id: { $nin: left } } : {} }, { $sample: { size: 1 } }, { $project: { _id: 1 } }]);
    return picked?._id ?? null;
}

// Every minute (jobs/goldenRush.js). When a Golden Rush window has just
// started: if the jackpot of any ticket on sale then has reached its line
// (HAPPY_HOURS.goldenRush.notifyAt), one member picked at random, never the
// richest, gets a notification saying so, pinned to the top of their
// Notifications until the window's over. Each window is claimed by its
// start time first, so this happens once whatever the server does: a window
// found under the line stays quiet, even if a jackpot passes it later on.
// Notices whose window is over come unpinned. Resolves to the member told,
// or null.
async function goldenRushNotice(now = new Date()) {
    await Notification.updateMany({ type: "goldenRush", pinned: true, "rush.to": { $lte: now } }, { $unset: { pinned: 1 } });

    const window = windowAt("goldenRush", now);
    if (!window) return null;

    const { amounts } = await jackpotView();
    const onSale = POOL_TYPES.filter((type) => saleHours(type, now).open);
    const pools = Object.fromEntries(onSale.map((type) => [type, amounts[type]]));
    const big = onSale.some((type) => amounts[type] >= HAPPY_HOURS.goldenRush.notifyAt[type]);

    try {
        await GoldenRush.create({ _id: window.from.toISOString(), from: window.from, to: window.to, pools, at: now });
    } catch (error) {
        if (error.code === 11000) return null; // seen already
        throw error;
    }
    if (!big) return null;

    const member = await memberToTell();
    if (!member) return null;
    await GoldenRush.updateOne({ _id: window.from.toISOString() }, { $set: { notified: member } });
    await noteGoldenRush(member, window.from, window.to);
    return member;
}

// A Golden Rush an admin starts on the Admin Event Page: the rush's odds on
// every card (the first HAPPY_HOURS.goldenRush.cardsPerDay of each ticket a
// day, like any rush) from now until an admin ends it (endAdminRush), on
// top of the two a day. `notify` says who hears about it, pinned to the top
// of their Notifications while it's on: ["nobody"], ["everyone"], or
// "random" (one member, never the richest) and/or "someone" (the member
// `someone`). Throws an AdminEventsError (409) if one is on already.
// Resolves to how many members were told.
async function startAdminRush(adminId, { notify, someone } = {}, now = new Date()) {
    const audience = await rushAudience(notify, someone);
    const started = await setRush({ on: true, since: now, by: adminId, notify: audience.notify, someone: audience.someone, told: 0 }, adminId);
    if (!started) throw new AdminEventsError("A Golden Rush is on already: end it first.", 409);

    let recipients = [];
    if (audience.notify.includes("everyone")) {
        recipients = await User.find().distinct("_id");
    } else {
        if (audience.notify.includes("someone")) recipients.push(audience.someone);
        if (audience.notify.includes("random")) {
            const picked = await memberToTell(recipients);
            if (picked) recipients.push(picked);
        }
    }
    const shared = audience.notify.includes("everyone") ? "everyone" : recipients.length > 1 ? "some" : "one";
    if (recipients.length > 0) await noteAdminRush(recipients, now, shared);
    await setRushTold(now, recipients.length);
    return recipients.length;
}

// Ends the Golden Rush an admin started: ordinary odds again (unless one of
// the two a day is on), and its notices say it's over and come unpinned.
// Throws an AdminEventsError (409) if there isn't one on.
async function endAdminRush(adminId, now = new Date()) {
    const { since } = (await loadAdminEvents()).goldenRush;
    const ended = await setRush({ on: false, since: null, by: null, notify: [], someone: null, told: 0 }, adminId);
    if (!ended) throw new AdminEventsError("There's no Golden Rush on to end.", 409);
    if (since) await Notification.updateMany({ type: "goldenRush", "rush.from": since, "rush.to": null }, { $set: { "rush.to": now }, $unset: { pinned: 1 } });
}

// ---- The boosted cards a day ----
// A member's first few cards of each ticket a day get the boosts going, and
// any more are ordinary cards (normal prizes, 1 in 200), never refused:
//   in a Double Prize Weekend  the first DOUBLE_PRIZES.cardsPerDay of each
//                              ticket a day are doubled, and dealt the Golden
//                              Rush's odds if one's on (shared/events.js).
//                              The page shows how many are left.
//   otherwise                  in a Golden Rush window, the first
//                              HAPPY_HOURS.goldenRush.cardsPerDay of each
//                              ticket a day bought in one get its odds. Never
//                              shown anywhere, like the rush itself.
// The two are counted apart, so a weekday rush never shows on the weekend's
// count (Friday's morning rush and Friday evening's doubled cards).

// How many `type` cards `userId` has bought today (the Helsinki date `now`
// falls on) that match `boost` (doublePrizes: true, or goldenRush: true).
function boostedToday(userId, type, now, boost) {
    return ScratchCard.countDocuments({ user: userId, ticketType: type, boughtDay: helsinkiDay(now), ...boost });
}

// What a `type` card `userId` buys at `now` gets: { doublePrizes, rush }.
// Nothing on a Gamma card: it has no prizes to double, and its Golden
// Ticket is always there.
async function boostsFor(userId, type, now) {
    if (!hasStars(type)) return { doublePrizes: false, rush: false };
    const { rush } = goldenOdds(now);
    if (doublePrizeWeekend(now).on) {
        const doubled = await boostedToday(userId, type, now, { doublePrizes: true });
        return doubled < DOUBLE_PRIZES.cardsPerDay ? { doublePrizes: true, rush } : { doublePrizes: false, rush: false };
    }
    if (!rush) return { doublePrizes: false, rush: false };
    const rushed = await boostedToday(userId, type, now, { goldenRush: true });
    return { doublePrizes: false, rush: rushed < HAPPY_HOURS.goldenRush.cardsPerDay };
}

// In a Double Prize Weekend, how many doubled cards of each star ticket
// they have left today, for the page: { on, perDay, left: { standard,
// premium, vip } }, or { on: false } outside one (the Golden Rush's count is
// never told). Gamma is never doubled. Either way, `capped` has how many of
// each ticket with a buying limit they can still buy (buyLimitOf): {
// gamma: { perDay, perWeek, today, thisWeek, left } }, and `freePlays` the
// FREE PLAY tickets they're holding (freePlaysOf: { gamma: { eventTitle, at
// } }, or {}).
async function weekendLimits(userId, now = new Date()) {
    const [capped, freePlays] = await Promise.all([cappedView(userId, now), freePlaysOf(userId)]);
    if (!doublePrizeWeekend(now).on) return { on: false, capped, freePlays };
    const perDay = DOUBLE_PRIZES.cardsPerDay;
    const doubled = await Promise.all(STAR_TICKET_TYPES.map((type) => boostedToday(userId, type, now, { doublePrizes: true })));
    return { on: true, perDay, left: Object.fromEntries(STAR_TICKET_TYPES.map((type, i) => [type, Math.max(0, perDay - doubled[i])])), capped, freePlays };
}

// ---- Buying limits ----

const DAY_MS = 24 * 60 * 60 * 1000;

// The Helsinki dates of the week, Monday to Sunday, that `day`
// ("2026-12-08", a helsinkiDay) falls in: 7 of them.
function weekOf(day) {
    const date = new Date(`${day}T00:00:00Z`);
    const monday = date.getTime() - ((date.getUTCDay() + 6) % 7) * DAY_MS;
    return Array.from({ length: 7 }, (_, i) => new Date(monday + i * DAY_MS).toISOString().slice(0, 10));
}

// How many more `type` tickets `userId` can buy at `now`, by the type's
// limits (shared/scratch/config.js, Gamma's: 1 a day, 3 a week): { perDay,
// perWeek, today, thisWeek, left }, counting the cards bought on today's
// Helsinki date and in its week (Monday to Sunday). null for a type without
// limits. A card refunded because it got stuck never counts: it's deleted,
// and nor does a FREE PLAY card.
async function buyLimitOf(userId, type, now) {
    const limits = buyLimits(type);
    if (!limits) return null;
    const day = helsinkiDay(now);
    const bought = await ScratchCard.find({ user: userId, ticketType: type, boughtDay: { $in: weekOf(day) }, freePlay: { $ne: true } }).select("boughtDay").lean();
    const today = bought.filter((card) => card.boughtDay === day).length;
    const thisWeek = bought.length;
    const left = Math.max(0, Math.min(limits.perDay - today, limits.perWeek - thisWeek));
    return { perDay: limits.perDay, perWeek: limits.perWeek, today, thisWeek, left };
}

// buyLimitOf for every ticket type that has limits, by type.
async function cappedView(userId, now) {
    const capped = TICKET_TYPES.filter((type) => buyLimits(type));
    const counts = await Promise.all(capped.map((type) => buyLimitOf(userId, type, now)));
    return Object.fromEntries(capped.map((type, i) => [type, counts[i]]));
}

// Why a `kind` ticket can't be bought, its limit (`limit`, buyLimitOf's)
// reached: the week's, or else the day's.
function limitMessage(kind, limit) {
    const tickets = (n) => `${n} ${kind.name} ticket${n === 1 ? "" : "s"}`;
    if (limit.thisWeek >= limit.perWeek) {
        return `You've had this week's ${tickets(limit.perWeek)}. The week starts again on Monday.`;
    }
    const weekLeft = limit.perWeek - limit.thisWeek;
    return `You've had today's ${tickets(limit.perDay)}. Come back tomorrow (${weekLeft} left this week).`;
}

// ---- FREE PLAY tickets ----
// A ticket that costs nothing (models/scratchFreePlayModel.js), given for
// attending an event (utils/catflix/awards.js: a Gamma one) and played from
// the page like any other (buyCard with `freePlay`). One of each ticket at
// a time: they don't stack. A free card doesn't count towards its ticket's
// buying limits (Gamma's 1 a day and 3 a week), isn't held back by them,
// and puts nothing into the pools (it cost nothing). Its Golden Ticket wins
// like any other.

// Gives `userId` a FREE PLAY `type` ticket, unless they're holding one
// already: they don't stack. `by`: the admin who gave it; `event`: the
// event it's for. Resolves to whether they got one.
async function giveFreePlay(userId, type, { by = null, event = null, now = new Date() } = {}) {
    if (!isTicketType(type)) throw new ScratchError(`Pick a ticket: ${TICKET_TYPES.join(", ")}.`);
    try {
        const result = await ScratchFreePlay.updateOne(
            { user: userId, ticketType: type },
            { $setOnInsert: { by, event: event?._id ?? null, eventTitle: event?.title ?? null, at: now } },
            { upsert: true }
        );
        return result.upsertedCount === 1;
    } catch (error) {
        if (error.code === 11000) return false; // two at once: the other one gave it
        throw error;
    }
}

// The FREE PLAY tickets `userId` is holding, for the page: { gamma: {
// eventTitle, at } }, with only the types they hold one of.
async function freePlaysOf(userId) {
    const held = await ScratchFreePlay.find({ user: userId }).select("ticketType eventTitle at").lean();
    return Object.fromEntries(held.map((play) => [play.ticketType, { eventTitle: play.eventTitle, at: play.at }]));
}

// ---- Opening hours ----

const ALL_DAY = Object.freeze({ open: true, opensAt: null, closesAt: null });

// Whether `type`'s tickets are on sale at `now`, and when that next changes
// (shared/scratch/tickets.js ticketHours): VIP tickets all day while an
// admin has them on sale all day (the Admin Event Page).
const saleHours = (type, now = new Date()) => (type === "vip" && vipAllDay() ? ALL_DAY : ticketHours(type, now));

// Whether each ticket type is on sale right now, for the page: { standard:
// { open, opensAt, closesAt, changesIn }, ... }. `changesIn` is how many ms
// until it opens or closes (null if it never does), so the page can switch
// the button over on time by its own timer, without trusting its own clock.
function hoursView(now = new Date()) {
    return Object.fromEntries(
        TICKET_TYPES.map((type) => {
            const { open, opensAt, closesAt } = saleHours(type, now);
            const next = opensAt ?? closesAt;
            return [type, { open, opensAt, closesAt, changesIn: next ? next.getTime() - now.getTime() : null }];
        })
    );
}

// ---- Cards ----

// A card as the page gets it. Only the tiles already scratched are in
// `tiles` (the rest are null): what's under the others never leaves the
// server until the card is done and they ask to reveal it. `radioactive`:
// it hit a radioactive tile (Gamma), and its scratches left are lost.
function cardView(card) {
    const tiles = Array(TILE_COUNT).fill(null);
    for (const tile of card.scratched) tiles[tile] = card.layout[tile];
    const radioactive = card.scratched.some((tile) => card.layout[tile] === RADIOACTIVE);

    const type = ticketTypeOf(card);
    const tier = card.tier ? tierByKey(card.tier, type) : null;
    const pays = tier && prizeOf(card, tier);
    return {
        _id: card._id,
        ticketType: type,
        status: card.status,
        hash: card.hash,
        price: card.price,
        spent: card.spent,
        tiles,
        scratched: card.scratched,
        scratchesLeft: radioactive ? 0 : SCRATCH.scratches - card.scratched.length,
        starsFound: card.starsFound,
        tier: tier && { key: tier.key, name: tier.name, scratch: tier.scratch, ppp: pays.ppp, refund: Boolean(tier.refund), bonus: pays.bonus },
        doublePrizes: Boolean(card.doublePrizes),
        freePlay: Boolean(card.freePlay),
        goldenFound: card.goldenFound,
        jackpotAmount: card.jackpotAmount,
        radioactive,
        createdAt: card.createdAt,
        completedAt: card.completedAt,
        revealedAt: card.revealedAt,
    };
}

// The card in the URL, if it's theirs. Throws a 404 otherwise.
async function findMyCard(userId, cardId) {
    const card = mongoose.isValidObjectId(cardId) ? await ScratchCard.findOne({ _id: cardId, user: userId }).lean() : null;
    if (!card) throw new ScratchError("Card not found.", 404);
    return card;
}

// Their card to show when they open the game: the one they're scratching,
// or else the last one they finished but haven't revealed yet (for its
// "Reveal card" button). null if neither. Pays anything a failure left
// unpaid on it.
async function currentCard(userId) {
    let card = await ScratchCard.findOne({ user: userId, status: "active" }).lean();
    if (!card) {
        card = await ScratchCard.findOne({
            user: userId,
            status: "complete",
            revealedAt: null,
            completedAt: { $gt: new Date(Date.now() - UNREVEALED_KEPT_MS) },
        })
            .sort({ completedAt: -1 })
            .lean();
    }
    if (!card) return null;

    await payWhatsOwed(card);
    return cardView(await ScratchCard.findById(card._id).lean());
}

// A new ticket of type `type` (a key in config.js ticketTypes), if it's on
// sale at `now`: a VIP ticket only in its hours, by the clocks in Helsinki
// (or all day, if an admin has put them on sale all day: saleHours).
// Its tiles are dealt by its type's rules (a Gamma card: no stars, a Golden
// Ticket and a radioactive tile). A Gamma ticket's price is 33% of the
// biggest pool right then (shared/scratch/tickets.js priceOf); `maxPrice`,
// what the page showed them, if given, refuses it with a 409 if that has
// gone up since, so nobody pays more than they saw. A type with buying
// limits (Gamma: 1 a day, 3 a week) is refused with a 403 past them
// (buyLimitOf).
// Whether it's doubled, and dealt the Golden Rush's odds, goes by the boosts
// of that moment and how many boosted cards of its type they've had today
// (boostsFor); past those it's an ordinary card. The card is made first, as
// "pending", holding their activeFor: it's unique, so a second Buy tap (or
// a card already going) fails here, before anything is taken. Then the
// price is taken, PP first and then P-PP, and the card goes live. If taking
// the price fails (not enough points), the card is deleted again. Each
// ticket sold adds its share of the price to its type's jackpot. Returns
// the card, with its seal (`hash`).
// `freePlay`: played with their FREE PLAY ticket of that type instead: it
// costs nothing, the buying limits don't apply, and the FREE PLAY ticket is
// used up where the price would be taken (a 409 if they don't hold one).
async function buyCard(userId, type = DEFAULT_TICKET_TYPE, now = new Date(), { maxPrice = null, freePlay = false } = {}) {
    if (!isTicketType(type)) {
        throw new ScratchError(`Pick a ticket: ${TICKET_TYPES.join(", ")}.`);
    }
    const kind = ticketType(type);
    if (!saleHours(type, now).open) {
        throw new ScratchError(`${kind.name} tickets are on sale ${describeHours(kind.hours)}.`, 403);
    }
    const noFreePlay = () => new ScratchError(`You don't have a FREE PLAY ${kind.name} ticket.`, 409);
    if (freePlay) {
        if (!(await ScratchFreePlay.exists({ user: userId, ticketType: type }))) throw noFreePlay();
    } else {
        // Only one card can be going at once (activeFor), so counting first
        // can't let a second one through past the limit.
        const limit = await buyLimitOf(userId, type, now);
        if (limit && limit.left === 0) throw new ScratchError(limitMessage(kind, limit), 403);
    }
    const price = freePlay ? 0 : pricedByJackpot(type) ? priceOf(type, (await jackpotView()).amounts) : kind.price;
    if (!freePlay && Number.isFinite(maxPrice) && price > maxPrice) {
        throw new ScratchError(`The jackpot grew: a ${kind.name} ticket is now ${price.toLocaleString("en-US")} points.`, 409);
    }
    // Only one card can be going at once (activeFor), so counting first
    // can't let two boosted cards through past the count.
    const { doublePrizes, rush } = await boostsFor(userId, type, now);
    // A rush deals its own odds. Otherwise a star card gets the ordinary
    // odds (worse after many cards in a day), and a Gamma card its type's
    // own: always a Golden Ticket (engine.js).
    const goldenOneIn = rush ? goldenOdds(now).oneIn : hasStars(type) ? await ordinaryGoldenOneIn(userId, now) : undefined;
    const layout = newLayout(undefined, { type, goldenOneIn });
    const { salt, hash } = sealLayout(layout);

    let card;
    try {
        card = await ScratchCard.create({
            user: userId,
            ticketType: type,
            layout,
            salt,
            hash,
            price,
            activeFor: userId,
            doublePrizes,
            boughtDay: helsinkiDay(now),
            goldenRush: rush,
            freePlay,
        });
    } catch (error) {
        if (error.code === 11000) {
            throw new ScratchError("You already have a card going. Finish it first.", 409);
        }
        throw error;
    }

    let paid = { pp: 0, ppp: 0 };
    if (freePlay) {
        // The FREE PLAY ticket pays for it: used up here, once.
        if (!(await ScratchFreePlay.findOneAndDelete({ user: userId, ticketType: type }))) {
            await ScratchCard.deleteOne({ _id: card._id });
            throw noFreePlay();
        }
    } else {
        try {
            paid = await spend(userId, price, { reason: "scratchTicket", card: card._id });
        } catch (error) {
            await ScratchCard.deleteOne({ _id: card._id });
            throw error;
        }
    }

    const active = await ScratchCard.findOneAndUpdate(
        { _id: card._id, status: "pending" },
        { $set: { status: "active", spent: { pp: 0 - paid.pp, ppp: 0 - paid.ppp } } },
        { returnDocument: "after" }
    ).lean();
    if (!active) throw new Error(`Scratch card ${card._id} changed before it went live`);

    // A FREE PLAY card cost nothing, so it puts nothing into the pools.
    if (!freePlay) {
        try {
            await addToJackpot(type, price);
        } catch (error) {
            // The ticket is theirs either way; the pool just misses one share.
            console.error("Couldn't add to the jackpot:", error.message);
        }
    }

    return cardView(active);
}

// One scratch, of tile `tile`. Checked against the card as it is (theirs,
// being played, tile not scratched yet, scratches left: engine.js
// scratchTile), then saved in one atomic step that only goes through if the
// card still has exactly as many scratches as when it was read and that
// tile isn't among them. So a double tap, or two requests at once, can only
// ever reveal one tile: the second finds the card already moved on and is
// refused. A win is paid as soon as it's locked in, and the Golden Ticket's
// jackpot the moment it's found. Returns { card, tile: { index, content } }.
async function scratchCard(userId, cardId, tile) {
    const card = await findMyCard(userId, cardId);
    if (card.status !== "active") throw new ScratchError("This card is finished.", 409);

    const result = scratchTile(card, tile);

    const set = { starsFound: result.starsFound };
    if (result.tier) set.tier = result.tier;
    if (result.golden) set.goldenFound = true;
    const update = { $push: { scratched: tile }, $set: set };
    if (result.last) {
        set.status = "complete";
        set.completedAt = new Date();
        update.$unset = { activeFor: 1 };
    }

    const saved = await ScratchCard.findOneAndUpdate(
        { _id: card._id, user: userId, status: "active", scratched: { $size: card.scratched.length, $ne: tile } },
        update,
        { returnDocument: "after" }
    ).lean();
    if (!saved) throw new ScratchError("That scratch was already made.", 409);

    await payWhatsOwed(saved);
    const paid = await ScratchCard.findById(saved._id).lean();
    return { card: cardView(paid), tile: { index: tile, content: result.content } };
}

// "Collect": the card ends now, and its scratches left go unused. Anything
// won is already paid, as soon as it was won.
async function collectCard(userId, cardId) {
    const card = await findMyCard(userId, cardId);
    if (card.status !== "active") throw new ScratchError("This card is finished.", 409);

    const saved = await ScratchCard.findOneAndUpdate(
        { _id: card._id, status: "active" },
        { $set: { status: "complete", completedAt: new Date() }, $unset: { activeFor: 1 } },
        { returnDocument: "after" }
    ).lean();
    if (!saved) throw new ScratchError("This card is finished.", 409);
    return cardView(saved);
}

// "Reveal card", once a card is done: its whole layout and the salt, so the
// page can show every tile and check them against the seal it was given
// when the card was bought.
async function revealCard(userId, cardId) {
    const card = await findMyCard(userId, cardId);
    if (card.status !== "complete") throw new ScratchError("Finish the card first.", 409);

    if (!card.revealedAt) await ScratchCard.updateOne({ _id: card._id }, { $set: { revealedAt: new Date() } });
    return { layout: card.layout, salt: card.salt, hash: card.hash };
}

// ---- Paying out ----

// Pays the tier `card` locked in, once: claimed first (prizePaid false to
// true), so two requests can never both pay it, and let go again if paying
// fails, for the sweep to try later. A win pays P-PP, as much as the card's
// ticket type pays for that tier; the refund tier hands back exactly what
// the ticket took, PP as PP and P-PP as P-PP. Their followers hear about it.
// What `card` pays for `tier`: `ppp` for a win (null for a refund), and
// for a refund, `bonus` P-PP on top of the price back (only in a Double
// Prize Weekend). `total` is all of it, for the notification.
function prizeOf(card, tier) {
    const times = card.doublePrizes ? DOUBLE_PRIZES.times : 1;
    if (tier.refund) {
        const bonus = card.price * (times - 1);
        return { ppp: null, bonus, total: card.price + bonus };
    }
    return { ppp: tier.ppp * times, bonus: 0, total: tier.ppp * times };
}

async function payPrize(cardId) {
    const card = await ScratchCard.findOneAndUpdate(
        { _id: cardId, tier: { $ne: null }, prizePaid: false },
        { $set: { prizePaid: true } },
        { returnDocument: "after" }
    ).lean();
    if (!card) return;

    const type = ticketTypeOf(card);
    const tier = tierByKey(card.tier, type);
    const pays = prizeOf(card, tier);
    const amount = pays.total;

    try {
        if (tier.refund) {
            // The price back as it was paid; a weekend's bonus in P-PP.
            await changeWallet(card.user, () => ({ pp: card.spent.pp, ppp: card.spent.ppp + pays.bonus }), { reason: "scratchRefund", card: card._id });
        } else {
            await credit(card.user, pays.ppp, { reason: "scratchWin", card: card._id });
        }
    } catch (error) {
        // An account that's been deleted can't be paid. Anything else is
        // worth trying again.
        if (error instanceof WalletError && error.status === 404) return;
        await ScratchCard.updateOne({ _id: cardId }, { $set: { prizePaid: false } });
        throw error;
    }

    await noteScratchWin(card.user, tier.key, amount, type);
}

// Pays the jackpot `card` won with the Golden Ticket, once, the same way:
// its type's pool is claimed (claimJackpot), then the card is claimed for
// paying. Every member hears about it, and which ticket it was.
async function payJackpot(cardId) {
    const found = await ScratchCard.findOne({ _id: cardId, goldenFound: true, jackpotPaid: false }).lean();
    if (!found) return;

    const amount = await claimJackpot(found);
    const card = await ScratchCard.findOneAndUpdate(
        { _id: cardId, jackpotPaid: false },
        { $set: { jackpotPaid: true, jackpotAmount: amount } },
        { returnDocument: "after" }
    ).lean();
    if (!card) return;

    try {
        await credit(card.user, amount, { reason: "jackpot", card: card._id });
    } catch (error) {
        if (error instanceof WalletError && error.status === 404) return;
        await ScratchCard.updateOne({ _id: cardId }, { $set: { jackpotPaid: false } });
        throw error;
    }

    await noteScratchJackpot(card.user, amount, ticketTypeOf(card));
}

// Whatever `card` has won and hasn't been paid yet.
async function payWhatsOwed(card) {
    if (card.tier && !card.prizePaid) await payPrize(card._id);
    if (card.goldenFound && !card.jackpotPaid) await payJackpot(card._id);
}

// A card stuck "pending": deleted (the claim, so two sweeps can't both
// refund it), then whatever was taken for it handed back, going by the
// receipts. A FREE PLAY card gets its FREE PLAY ticket back instead (if it
// was used up: otherwise they still hold it).
async function cancelStuckCard(cardId) {
    const claimed = await ScratchCard.findOneAndDelete({ _id: cardId, status: "pending" }).lean();
    if (!claimed) return;
    if (claimed.freePlay) {
        await giveFreePlay(claimed.user, ticketTypeOf(claimed));
        return;
    }

    const receipts = await WalletTx.find({ card: cardId, reason: { $in: ["scratchTicket", "scratchRefund"] } }).lean();
    const owed = receipts.reduce((sum, tx) => ({ pp: sum.pp + tx.pp, ppp: sum.ppp + tx.ppp }), { pp: 0, ppp: 0 });
    if (owed.pp < 0 || owed.ppp < 0) {
        const back = { pp: owed.pp < 0 ? 0 - owed.pp : 0, ppp: owed.ppp < 0 ? 0 - owed.ppp : 0 };
        await changeWallet(claimed.user, () => back, { reason: "refund", card: cardId });
    }
}

// Every few minutes (jobs/scratchSweep.js): pays wins and jackpots a
// failure left unpaid, and refunds cards stuck pending. One card's trouble
// doesn't stop the rest. Returns how many of each.
async function sweepScratchCards(now = Date.now()) {
    const counts = { paid: 0, refunded: 0 };

    const unpaid = await ScratchCard.find({
        status: { $ne: "pending" },
        $or: [{ tier: { $ne: null }, prizePaid: false }, { goldenFound: true, jackpotPaid: false }],
    }).lean();
    for (const card of unpaid) {
        try {
            await payWhatsOwed(card);
            counts.paid += 1;
        } catch (error) {
            console.error(`Scratch sweep couldn't pay card ${card._id}:`, error.message);
        }
    }

    const stuck = await ScratchCard.find({ status: "pending", createdAt: { $lt: new Date(now - STUCK_PENDING_MS) } }).select("_id").lean();
    for (const { _id } of stuck) {
        try {
            await cancelStuckCard(_id);
            counts.refunded += 1;
        } catch (error) {
            console.error(`Scratch sweep couldn't refund card ${_id}:`, error.message);
        }
    }

    return counts;
}

// Account deletion: their cards and FREE PLAY tickets go, and so does their
// name from every pool's "Recent jackpots".
async function forgetScratchPlayer(userId) {
    await ScratchCard.deleteMany({ user: userId });
    await ScratchFreePlay.deleteMany({ user: userId });
    await Jackpot.updateMany({ _id: { $in: JACKPOT_IDS } }, { $pull: { recent: { user: userId } } });
}

// Their cards for the data export: as the page sees them, so an active
// card's hidden tiles stay hidden.
async function scratchCardsOf(userId) {
    const cards = await ScratchCard.find({ user: userId }).sort({ createdAt: -1 }).lean();
    return cards.map((card) => (card.status === "complete" ? { ...cardView(card), layout: card.layout, salt: card.salt } : cardView(card)));
}

module.exports = {
    jackpotId,
    STUCK_PENDING_MS,
    jackpotView,
    hoursView,
    addToJackpot,
    growJackpots,
    splitFeed,
    feedJackpots,
    claimJackpot,
    goldenOdds,
    ordinaryGoldenOneIn,
    goldenRushNotice,
    startAdminRush,
    endAdminRush,
    weekendLimits,
    giveFreePlay,
    freePlaysOf,
    weekOf,
    cardView,
    currentCard,
    buyCard,
    scratchCard,
    collectCard,
    revealCard,
    payPrize,
    payJackpot,
    sweepScratchCards,
    forgetScratchPlayer,
    scratchCardsOf,
};
