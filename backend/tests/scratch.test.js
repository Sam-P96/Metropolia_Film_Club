// Box Office Scratch tests: the game logic, and the routes against a real
// MongoDB, including double taps and requests racing each other.
//
// From backend/, with a MongoDB running:
//   PowerShell:  $env:MONGO_TEST_URI="mongodb://127.0.0.1:27017/kino_test"; npm test
//   bash:        MONGO_TEST_URI=mongodb://127.0.0.1:27017/kino_test npm test
// The database is wiped first, so its name has to end in "_test". Without
// MONGO_TEST_URI only the game logic tests run.
const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("crypto");

process.env.SECRET ??= "scratch-test-secret";
const mongoose = require("mongoose");
const express = require("express");
const jwt = require("jsonwebtoken");

const { SCRATCH } = require("../../shared/scratch/config.js");
const { scratchOdds } = require("../../shared/scratch/odds.js");
const {
    TICKET_TYPES,
    biggestPool,
    buyLimits,
    describeHours,
    describeLimits,
    poolFeedOf,
    priceOf,
    priceShareText,
    ticketHours,
    ticketTiers,
    ticketType,
    ticketTypeOf,
} = require("../../shared/scratch/tickets.js");
const engine = require("../games/scratch/engine");

const [STANDARD, PREMIUM, VIP, GAMMA] = TICKET_TYPES.map((key) => ticketType(key));

const STAR = "star";
const BLANK = "blank";
const GOLDEN = "golden";
const RADIOACTIVE = "radioactive";

// A layout with stars (and a Golden Ticket, and a radioactive tile) where we want them.
function layoutWith({ stars = [], golden = null, radioactive = null }) {
    const layout = Array(engine.TILE_COUNT).fill(BLANK);
    for (const tile of stars) layout[tile] = STAR;
    if (golden !== null) layout[golden] = GOLDEN;
    if (radioactive !== null) layout[radioactive] = RADIOACTIVE;
    return layout;
}

describe("the game logic", () => {
    test("a new card has 16 tiles, exactly 5 stars, and at most one Golden Ticket, never on a star", () => {
        for (let i = 0; i < 5000; i++) {
            const layout = engine.newLayout();
            assert.equal(layout.length, SCRATCH.rows * SCRATCH.cols);
            assert.equal(layout.filter((tile) => tile === STAR).length, SCRATCH.stars);
            assert.ok(layout.filter((tile) => tile === GOLDEN).length <= 1);
        }
    });

    test("the Golden Ticket goes on a blank when the 1 in 200 comes up", () => {
        // A "random" source that always says 0: the stars land first, and the golden check passes.
        const layout = engine.newLayout(() => 0);
        assert.equal(layout.filter((tile) => tile === STAR).length, SCRATCH.stars);
        assert.equal(layout.filter((tile) => tile === GOLDEN).length, 1);
    });

    test("the seal is sha256 of the layout and the salt, and changes with either", () => {
        const layout = engine.newLayout();
        const { salt, hash } = engine.sealLayout(layout);
        const expected = crypto.createHash("sha256").update(JSON.stringify(layout) + salt).digest("hex");
        assert.equal(hash, expected);
        assert.notEqual(engine.hashLayout(layout, `${salt}x`), hash);
    });

    for (const tier of SCRATCH.tiers) {
        test(`the 3rd star on scratch ${tier.scratch} locks in ${tier.name}`, () => {
            // Blanks first, then the three stars, the last on scratch `tier.scratch`.
            const order = [5, 6, 7, 8, 9, 10, 11];
            const stars = [0, 1, 2];
            const scratches = [...order.slice(0, tier.scratch - 3), ...stars];
            const card = { layout: layoutWith({ stars: [0, 1, 2, 3, 4] }), scratched: [], starsFound: 0, tier: null };
            let locked = null;
            for (const tile of scratches) {
                const result = engine.scratchTile(card, tile);
                card.scratched.push(tile);
                card.starsFound = result.starsFound;
                if (result.tier) locked = result.tier;
            }
            assert.equal(locked, tier.key);
        });
    }

    test("after the tier is locked, more stars pay nothing extra", () => {
        const card = { layout: layoutWith({ stars: [0, 1, 2, 3, 4] }), scratched: [0, 1, 2], starsFound: 3, tier: "smash" };
        const result = engine.scratchTile(card, 3);
        assert.equal(result.starsFound, 4);
        assert.equal(result.tier, null);
    });

    test("only two stars in seven scratches is a loss", () => {
        const card = { layout: layoutWith({ stars: [0, 1, 2, 3, 4] }), scratched: [], starsFound: 0, tier: null };
        for (const tile of [0, 1, 5, 6, 7, 8, 9]) {
            const result = engine.scratchTile(card, tile);
            card.scratched.push(tile);
            card.starsFound = result.starsFound;
            assert.equal(result.tier, null);
        }
    });

    for (const [label, tile] of [["-1", -1], ["16", 16], ["1.5", 1.5], ['"3"', "3"], ["nothing", undefined]]) {
        test(`tile ${label} is refused`, () => {
            const card = { layout: layoutWith({}), scratched: [], starsFound: 0, tier: null };
            assert.throws(() => engine.scratchTile(card, tile), engine.ScratchError);
        });
    }
});

describe("the Gamma ticket", () => {
    const gammaCard = (layout) => ({ ticketType: "gamma", layout, scratched: [], starsFound: 0, tier: null });

    test("costs 33% of the biggest jackpot, rounded up: a 180,000 pool makes it 59,400", () => {
        assert.equal(GAMMA.price, null, "no fixed price");
        assert.equal(priceShareText("gamma"), "33%");
        assert.equal(priceOf("gamma", { standard: 1000, premium: 5000, vip: 180000 }), 59400);
        assert.equal(priceOf("gamma", { standard: 200001, premium: 5000, vip: 180000 }), 66001);
        assert.equal(priceOf("gamma", { standard: 100, premium: 100, vip: 100 }), 33);
        assert.equal(priceOf("gamma", null), null, "unknown until the pools are");
        assert.equal(priceOf("vip", null), 30);
    });

    test("its jackpot is the biggest pool, the pricier ticket's on a tie", () => {
        assert.deepEqual(biggestPool({ standard: 900, premium: 300, vip: 600 }), { type: "standard", amount: 900 });
        assert.deepEqual(biggestPool({ standard: 900, premium: 900, vip: 600 }), { type: "premium", amount: 900 });
    });

    test("has no stars and no prize tiers", () => {
        assert.deepEqual(ticketTiers("gamma"), []);
    });

    test("every card has no stars, exactly one Golden Ticket and one radioactive tile", () => {
        for (let i = 0; i < 5000; i++) {
            const layout = engine.newLayout(undefined, { type: "gamma" });
            assert.equal(layout.length, engine.TILE_COUNT);
            assert.equal(layout.filter((tile) => tile === STAR).length, 0);
            assert.equal(layout.filter((tile) => tile === GOLDEN).length, 1);
            assert.equal(layout.filter((tile) => tile === RADIOACTIVE).length, 1);
        }
    });

    test("star tickets never get a radioactive tile", () => {
        for (const type of ["standard", "premium", "vip"]) {
            for (let i = 0; i < 1000; i++) assert.ok(!engine.newLayout(undefined, { type }).includes(RADIOACTIVE));
        }
    });

    test("the radioactive tile ends the card on the spot, nothing won", () => {
        const card = gammaCard(layoutWith({ golden: 9, radioactive: 4 }));
        card.scratched.push(0);
        const result = engine.scratchTile(card, 4);
        assert.deepEqual([result.content, result.radioactive, result.golden, result.last, result.tier], [RADIOACTIVE, true, false, true, null]);
    });

    test("the Golden Ticket ends a Gamma card: there's nothing left to find", () => {
        const result = engine.scratchTile(gammaCard(layoutWith({ golden: 9, radioactive: 4 })), 9);
        assert.deepEqual([result.golden, result.radioactive, result.last], [true, false, true]);
    });

    test("a blank goes on as usual, to the 7th scratch", () => {
        const card = gammaCard(layoutWith({ golden: 15, radioactive: 14 }));
        for (let tile = 0; tile < SCRATCH.scratches; tile++) {
            const result = engine.scratchTile(card, tile);
            card.scratched.push(tile);
            assert.equal(result.last, tile === SCRATCH.scratches - 1);
        }
    });

    test("a Golden Ticket on a star card still doesn't end it", () => {
        const card = { layout: layoutWith({ stars: [0, 1, 2, 3, 4], golden: 9 }), scratched: [], starsFound: 0, tier: null };
        assert.equal(engine.scratchTile(card, 9).last, false);
    });

    test("odds: 35% find the Golden Ticket, 35% hit the radioactive tile, 30% neither", () => {
        const odds = scratchOdds("gamma");
        assert.equal(odds.golden.toFixed(4), "0.3500");
        assert.equal(odds.radioactive.toFixed(4), "0.3500");
        assert.equal(odds.loss.toFixed(4), "0.6500");
        assert.equal(scratchOdds("vip").radioactive, 0);
    });

    test("half of what it cost, rounded up, goes back into the pools; the rest is gone", () => {
        assert.equal(GAMMA.jackpotContribution, 0);
        assert.equal(poolFeedOf("gamma", 59400), 29700);
        assert.equal(poolFeedOf("gamma", 1501), 751);
        assert.equal(poolFeedOf("vip", 30), 0);
    });

    test("return to player: about 106% (35% of the time, about three times the price back)", () => {
        assert.equal(scratchOdds("gamma", undefined, { standard: 1, premium: 1, vip: 180000 }).rtp.toFixed(3), "1.061");
        assert.equal(scratchOdds("gamma").price, 161, "with the pools at their seeds");
    });

    test("one member can buy 1 a day and 3 a week", () => {
        assert.deepEqual(buyLimits("gamma"), { perDay: 1, perWeek: 3 });
        assert.equal(describeLimits("gamma"), "1 a day and 3 a week");
        assert.equal(buyLimits("vip"), null, "the star tickets have none");
        assert.equal(describeLimits("standard"), null);
    });

    test("its week runs Monday to Sunday", () => {
        const { weekOf } = require("../utils/scratch");
        const week = ["2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11", "2026-12-12", "2026-12-13"];
        assert.deepEqual(weekOf("2026-12-07"), week, "a Monday");
        assert.deepEqual(weekOf("2026-12-08"), week, "a Tuesday");
        assert.deepEqual(weekOf("2026-12-13"), week, "a Sunday");
        assert.equal(weekOf("2026-12-14")[0], "2026-12-14", "the next Monday starts a new one");
        assert.deepEqual(weekOf("2027-01-01").slice(0, 5), ["2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31", "2027-01-01"], "across a new year");
    });
});

describe("the ticket types", () => {
    test("Standard, Premium and VIP, cheapest first, then Gamma", () => {
        assert.deepEqual(TICKET_TYPES, ["standard", "premium", "vip", "gamma"]);
        assert.deepEqual(TICKET_TYPES.map((key) => SCRATCH.ticketTypes[key].price), [10, 20, 30, null]);
    });

    test("every type pays every tier, and Straight to DVD is a refund on all of them", () => {
        const pays = Object.fromEntries(TICKET_TYPES.map((key) => [key, ticketTiers(key).map((tier) => (tier.refund ? "refund" : tier.ppp))]));
        assert.deepEqual(pays, {
            standard: [80, 40, 20, 15, "refund"],
            premium: [165, 85, 40, 35, "refund"],
            vip: [265, 130, 65, 50, "refund"],
            gamma: [],
        });
    });

    test("each tier is paid by the type: Box Office Smash is 80, 165 or 265", () => {
        assert.equal(engine.tierByKey("smash").ppp, 80);
        assert.equal(engine.tierByKey("smash", "premium").ppp, 165);
        assert.equal(engine.tierByKey("smash", "vip").ppp, 265);
        assert.equal(engine.tierByKey("dvd", "vip").refund, true);
    });

    test("90% of every ticket goes into its jackpot: 9, 18 and 27", () => {
        assert.equal(SCRATCH.jackpotShare, 0.9);
        assert.deepEqual([STANDARD, PREMIUM, VIP].map((type) => type.jackpotContribution), [9, 18, 27]);
    });

    test("return to player, the jackpots counted in: 168.6% Standard, 172.9% Premium, 174.9% VIP; Gamma 105.4% with the pools at their seeds", () => {
        assert.equal(scratchOdds("standard").rtp.toFixed(3), "1.686");
        assert.equal(scratchOdds("premium").rtp.toFixed(3), "1.729");
        assert.equal(scratchOdds("vip").rtp.toFixed(3), "1.749");
        assert.equal(scratchOdds("gamma").rtp.toFixed(3), "1.054");
    });

    test("anything without a ticket type is Standard", () => {
        assert.equal(ticketTypeOf({}), "standard");
        assert.equal(ticketTypeOf({ ticketType: null }), "standard");
        assert.equal(ticketTypeOf({ ticketType: "gold" }), "standard");
        assert.equal(ticketTypeOf({ ticketType: "vip" }), "vip");
    });

    test("a missing prize in the config is caught", () => {
        const broken = { ...SCRATCH, ticketTypes: { standard: { ...STANDARD, prizes: { ...STANDARD.prizes, 5: undefined } } } };
        assert.throws(() => ticketTiers("standard", broken), /no prize for scratch 5/);
    });
});

describe("VIP hours, by the clocks in Helsinki", () => {
    // [moment, open?, the next change]
    const cases = [
        // Summer, UTC+3: 16:00 is 13:00 UTC, midnight is 21:00 UTC.
        ["2026-07-01T12:59:59.999Z", false, "2026-07-01T13:00:00.000Z"],
        ["2026-07-01T13:00:00.000Z", true, "2026-07-01T21:00:00.000Z"],
        ["2026-07-01T20:59:59.999Z", true, "2026-07-01T21:00:00.000Z"],
        ["2026-07-01T21:00:00.000Z", false, "2026-07-02T13:00:00.000Z"],
        // Winter, UTC+2: an hour later in UTC.
        ["2026-01-15T13:59:59.000Z", false, "2026-01-15T14:00:00.000Z"],
        ["2026-01-15T14:00:00.000Z", true, "2026-01-15T22:00:00.000Z"],
        ["2026-01-15T21:59:59.000Z", true, "2026-01-15T22:00:00.000Z"],
        ["2026-01-15T22:00:00.000Z", false, "2026-01-16T14:00:00.000Z"],
        // The clocks go forward at 03:00 on 29 March 2026: shut at 02:30
        // winter time, it opens at 16:00 summer time.
        ["2026-03-29T00:30:00.000Z", false, "2026-03-29T13:00:00.000Z"],
        // ...and back at 04:00 on 25 October.
        ["2026-10-25T00:30:00.000Z", false, "2026-10-25T14:00:00.000Z"],
        ["2026-10-25T21:59:59.000Z", true, "2026-10-25T22:00:00.000Z"],
        // Into the next month and year.
        ["2026-12-31T22:30:00.000Z", false, "2027-01-01T14:00:00.000Z"],
    ];
    for (const [at, open, next] of cases) {
        test(`${at}: ${open ? "on sale until" : "shut until"} ${next}`, () => {
            const hours = ticketHours("vip", new Date(at));
            assert.equal(hours.open, open);
            assert.equal((open ? hours.closesAt : hours.opensAt).toISOString(), next);
        });
    }

    test("Standard, Premium and Gamma are always on sale", () => {
        for (const key of ["standard", "premium", "gamma"]) {
            assert.deepEqual(ticketHours(key, new Date("2026-07-01T03:00:00Z")), { open: true, opensAt: null, closesAt: null });
        }
    });

    test("said the way the page and the refusal say it", () => {
        assert.equal(describeHours(VIP.hours), "from 16:00 to midnight, Helsinki time");
    });
});

const uri = process.env.MONGO_TEST_URI;
const dbName = uri ? new URL(uri).pathname.slice(1) : "";

describe("the scratch routes", { skip: !uri ? "set MONGO_TEST_URI to run these" : !dbName.endsWith("_test") ? "MONGO_TEST_URI's database must end in _test" : false }, () => {
    let base;
    let server;
    let User;
    let ScratchCard;
    let Jackpot;
    let WalletTx;
    let Notification;
    let Follow;
    let ScratchFreePlay;
    const tokens = new Map();

    before(async () => {
        await mongoose.connect(uri);
        await mongoose.connection.dropDatabase();
        User = require("../models/userModel");
        ScratchCard = require("../models/scratchCardModel");
        Jackpot = require("../models/jackpotModel");
        WalletTx = require("../models/walletTxModel");
        Notification = require("../models/notificationModel");
        Follow = require("../models/followModel");
        ScratchFreePlay = require("../models/scratchFreePlayModel");
        await Promise.all([User, ScratchCard, Jackpot, WalletTx, Notification, ScratchFreePlay].map((model) => model.syncIndexes()));

        const app = express();
        app.use(express.json());
        app.use("/api/scratch", require("../routes/scratchRouter"));
        app.use((error, req, res, next) => {
            console.error(error);
            res.status(500).json({ error: "Something went wrong" });
        });
        server = app.listen(0);
        base = `http://127.0.0.1:${server.address().port}/api/scratch`;
    });

    after(async () => {
        server?.close();
        await mongoose.disconnect();
    });

    let count = 0;
    async function member(pp, ppp = 0) {
        count += 1;
        const user = await User.create({ username: `scratcher${count}`, email: `s${count}@test.invalid`, password: "x", wallet: { pp, ppp } });
        tokens.set(String(user._id), jwt.sign({ _id: user._id }, process.env.SECRET));
        return user;
    }
    async function call(user, method, path, body) {
        const response = await fetch(base + path, {
            method,
            headers: { Authorization: `Bearer ${tokens.get(String(user._id))}`, "Content-Type": "application/json" },
            body: body === undefined ? undefined : JSON.stringify(body),
        });
        return { status: response.status, body: await response.json().catch(() => null) };
    }
    const buy = (user, type) => call(user, "POST", "/cards", type === undefined ? undefined : { type });
    const scratch = (user, card, tile) => call(user, "POST", `/cards/${card._id}/scratch`, { tile });
    const walletOf = async (user) => (await User.findById(user._id).select("wallet").lean()).wallet;
    const POOL_IDS = { standard: "main", premium: "premium", vip: "vip" };
    const pool = async (type = "standard") => (await Jackpot.findById(POOL_IDS[type]).lean())?.amount;
    // Lays out `card`'s tiles, and pays it as on a weekday whatever today is
    // (a Double Prize Weekend would double its prize).
    const rig = (card, layout) => ScratchCard.updateOne({ _id: card._id }, { $set: { layout, doublePrizes: false } });
    // A VIP ticket bought at 18:00 Helsinki time, whatever the time now.
    const IN_VIP_HOURS = new Date("2026-07-01T15:00:00Z");
    const buyVip = async (user) => {
        const { buyCard } = require("../utils/scratch");
        return JSON.parse(JSON.stringify(await buyCard(user._id, "vip", IN_VIP_HOURS)));
    };

    test("buying takes PP first, then P-PP, records it, seals the card and adds to the jackpot", async () => {
        const user = await member(4, 50);
        const before = (await call(user, "GET", "/jackpot")).body.amounts.standard;
        const { status, body } = await buy(user);
        assert.equal(status, 201);
        assert.equal(body.ticketType, "standard", "no type is a Standard ticket");
        assert.equal(body.price, STANDARD.price);
        assert.deepEqual(body.spent, { pp: 4, ppp: 6 });
        assert.deepEqual(await walletOf(user), { pp: 0, ppp: 44, lastPayoutDay: null });
        assert.match(body.hash, /^[0-9a-f]{64}$/);
        assert.equal(await pool(), before + STANDARD.jackpotContribution);
        const receipt = await WalletTx.findOne({ user: user._id, reason: "scratchTicket" }).lean();
        assert.deepEqual([receipt.pp, receipt.ppp, String(receipt.card)], [-4, -6, String(body._id)]);
    });

    test("the card never carries what's under unscratched tiles", async () => {
        const user = await member(100);
        const { body } = await buy(user);
        const text = JSON.stringify(body);
        assert.ok(!("layout" in body) && !("salt" in body));
        assert.ok(body.tiles.every((tile) => tile === null));
        // No tile value anywhere ("starsFound" is a field name, so look for the quoted values).
        assert.doesNotMatch(text, /"(star|golden)"/);
        const current = (await call(user, "GET", "/card")).body.card;
        assert.ok(!("layout" in current) && current.tiles.every((tile) => tile === null));
    });

    test("not enough points: 400, nothing taken, no card left behind", async () => {
        const user = await member(3, 6);
        const { status, body } = await buy(user);
        assert.equal(status, 400);
        assert.match(body.error, /you have 9/);
        assert.equal(await ScratchCard.countDocuments({ user: user._id }), 0);
        assert.deepEqual(await walletOf(user), { pp: 3, ppp: 6, lastPayoutDay: null });
    });

    test("double-clicking Buy buys one card and charges once", async () => {
        const user = await member(100);
        const results = await Promise.all([buy(user), buy(user), buy(user)]);
        assert.deepEqual(results.map((r) => r.status).sort(), [201, 409, 409]);
        assert.equal(await ScratchCard.countDocuments({ user: user._id }), 1);
        assert.equal((await walletOf(user)).pp, 100 - STANDARD.price);
        assert.equal(await WalletTx.countDocuments({ user: user._id, reason: "scratchTicket" }), 1);
    });

    test("one card at a time, and coming back resumes it", async () => {
        const user = await member(100);
        const card = (await buy(user)).body;
        await scratch(user, card, 5);
        assert.equal((await buy(user)).status, 409);
        const current = (await call(user, "GET", "/card")).body.card;
        assert.equal(current._id, card._id);
        assert.deepEqual(current.scratched, [5]);
    });

    test("a scratch reveals that tile only", async () => {
        const user = await member(100);
        const card = (await buy(user)).body;
        await rig(card, layoutWith({ stars: [0, 1, 2, 3, 4] }));
        const { status, body } = await scratch(user, card, 2);
        assert.equal(status, 200);
        assert.deepEqual(body.tile, { index: 2, content: STAR });
        assert.deepEqual(body.card.tiles.map((tile, i) => (tile === null ? null : i)).filter((i) => i !== null), [2]);
        assert.equal(body.card.starsFound, 1);
        assert.equal(body.card.scratchesLeft, SCRATCH.scratches - 1);
    });

    for (const [label, tile] of [["-1", -1], ["16", 16], ["1.5", 1.5], ['"3"', "3"], ["missing", undefined]]) {
        test(`scratching tile ${label} -> 400`, async () => {
            const user = await member(100);
            const card = (await buy(user)).body;
            assert.equal((await scratch(user, card, tile)).status, 400);
        });
    }

    test("someone else's card, or a nonsense id -> 404", async () => {
        const owner = await member(100);
        const other = await member(100);
        const card = (await buy(owner)).body;
        assert.equal((await scratch(other, card, 0)).status, 404);
        assert.equal((await scratch(owner, { _id: "nope" }, 0)).status, 404);
        assert.equal((await call(other, "GET", `/cards/${card._id}/reveal`)).status, 404);
    });

    test("a tile already scratched -> 409", async () => {
        const user = await member(100);
        const card = (await buy(user)).body;
        await scratch(user, card, 4);
        assert.equal((await scratch(user, card, 4)).status, 409);
    });

    test("double-tapping a tile reveals it once", async () => {
        const user = await member(100);
        const card = (await buy(user)).body;
        const results = await Promise.all([scratch(user, card, 7), scratch(user, card, 7), scratch(user, card, 7)]);
        assert.deepEqual(results.map((r) => r.status).sort(), [200, 409, 409]);
        assert.deepEqual((await ScratchCard.findById(card._id).lean()).scratched, [7]);
    });

    test("scratching several tiles at once only lets one through", async () => {
        const user = await member(100);
        const card = (await buy(user)).body;
        const results = await Promise.all([0, 1, 2, 3, 4, 5].map((tile) => scratch(user, card, tile)));
        const ok = results.filter((r) => r.status === 200).length;
        assert.equal(ok, 1);
        assert.equal((await ScratchCard.findById(card._id).lean()).scratched.length, 1);
    });

    test("no scratches after the 7th: the card is complete", async () => {
        const user = await member(100);
        const card = (await buy(user)).body;
        let last;
        for (let tile = 0; tile < SCRATCH.scratches; tile++) last = await scratch(user, card, tile);
        assert.equal(last.body.card.status, "complete");
        assert.equal(last.body.card.scratchesLeft, 0);
        assert.equal((await scratch(user, card, 10)).status, 409);
        assert.equal((await buy(user)).status, 201, "a new card can be bought once it's done");
    });

    test("Box Office Smash: 80 P-PP the moment the 3rd star turns up on scratch 3; followers hear", async () => {
        const user = await member(100);
        const fan = await member(0);
        await Follow.create({ follower: fan._id, following: user._id });
        const card = (await buy(user)).body;
        await rig(card, layoutWith({ stars: [0, 1, 2, 3, 4] }));
        await scratch(user, card, 0);
        await scratch(user, card, 1);
        const { body } = await scratch(user, card, 2);
        assert.equal(body.card.tier.key, "smash");
        assert.equal(body.card.status, "active", "the card goes on: the Golden Ticket hunt");
        assert.deepEqual(await walletOf(user), { pp: 90, ppp: 80, lastPayoutDay: null });
        const notice = await Notification.findOne({ recipient: fan._id, type: "scratchWin" }).lean();
        assert.deepEqual([notice.tier, notice.amount, String(notice.actors[0])], ["smash", 80, String(user._id)]);
        // More stars pay nothing extra.
        await scratch(user, card, 3);
        assert.equal((await walletOf(user)).ppp, 80);
        assert.equal(await WalletTx.countDocuments({ user: user._id, reason: "scratchWin" }), 1);
    });

    test("Straight to DVD hands back exactly what the ticket took, PP as PP and P-PP as P-PP", async () => {
        const user = await member(3, 50);
        const card = (await buy(user)).body; // 3 PP + 7 P-PP
        await rig(card, layoutWith({ stars: [10, 11, 12, 13, 14] }));
        for (const tile of [0, 1, 2, 3, 10, 11]) await scratch(user, card, tile);
        const { body } = await scratch(user, card, 12);
        assert.equal(body.card.tier.key, "dvd");
        assert.deepEqual(await walletOf(user), { pp: 3, ppp: 50, lastPayoutDay: null });
        const refund = await WalletTx.findOne({ user: user._id, reason: "scratchRefund" }).lean();
        assert.deepEqual([refund.pp, refund.ppp], [3, 7]);
    });

    test("fewer than 3 stars after 7 scratches: Box Office Bomb, nothing paid", async () => {
        const user = await member(10);
        const card = (await buy(user)).body;
        await rig(card, layoutWith({ stars: [10, 11, 12, 13, 14] }));
        let last;
        for (const tile of [0, 1, 2, 3, 4, 10, 11]) last = await scratch(user, card, tile);
        assert.equal(last.body.card.tier, null);
        assert.equal(last.body.card.status, "complete");
        assert.deepEqual(await walletOf(user), { pp: 0, ppp: 0, lastPayoutDay: null });
    });

    test("the Golden Ticket wins the whole pool, which goes back to the seed; everyone hears", async () => {
        const user = await member(100);
        const bystander = await member(0);
        const card = (await buy(user)).body;
        const won = await pool();
        await rig(card, layoutWith({ stars: [0, 1, 2, 3, 4], golden: 9 }));
        const { body } = await scratch(user, card, 9);
        assert.equal(body.tile.content, GOLDEN);
        assert.equal(body.card.jackpotAmount, won);
        assert.equal((await walletOf(user)).ppp, won);
        assert.equal(await pool(), STANDARD.jackpotSeed);
        const recent = (await call(user, "GET", "/jackpot")).body.recent[0];
        assert.deepEqual([recent.username, recent.amount, recent.ticketType], [user.username, won, "standard"]);
        const notice = await Notification.findOne({ recipient: bystander._id, type: "scratchJackpot", amount: won }).lean();
        assert.equal(notice.ticketType, "standard");
    });

    test("two Golden Tickets found at the same moment can't both take the same pool", async () => {
        const a = await member(100);
        const b = await member(100);
        const cardA = (await buy(a)).body;
        const cardB = (await buy(b)).body;
        await rig(cardA, layoutWith({ stars: [0, 1, 2, 3, 4], golden: 9 }));
        await rig(cardB, layoutWith({ stars: [0, 1, 2, 3, 4], golden: 9 }));
        const inPool = await pool();
        await Promise.all([scratch(a, cardA, 9), scratch(b, cardB, 9)]);
        const paid = [(await walletOf(a)).ppp, (await walletOf(b)).ppp].sort((x, y) => x - y);
        assert.deepEqual(paid, [STANDARD.jackpotSeed, inPool], "one gets the pool, the other the fresh seed");
        assert.equal(await pool(), STANDARD.jackpotSeed);
    });

    test("Collect ends the card early; the scratches left can't be used", async () => {
        const user = await member(100);
        const card = (await buy(user)).body;
        await scratch(user, card, 0);
        const { status, body } = await call(user, "POST", `/cards/${card._id}/collect`);
        assert.equal(status, 200);
        assert.equal(body.status, "complete");
        assert.equal((await scratch(user, card, 1)).status, 409);
        assert.equal((await call(user, "POST", `/cards/${card._id}/collect`)).status, 409);
    });

    test("Reveal: only once the card is done, and the layout and salt match the seal", async () => {
        const user = await member(100);
        const card = (await buy(user)).body;
        assert.equal((await call(user, "GET", `/cards/${card._id}/reveal`)).status, 409);
        await call(user, "POST", `/cards/${card._id}/collect`);
        const { status, body } = await call(user, "GET", `/cards/${card._id}/reveal`);
        assert.equal(status, 200);
        assert.equal(body.layout.length, engine.TILE_COUNT);
        const check = crypto.createHash("sha256").update(JSON.stringify(body.layout) + body.salt).digest("hex");
        assert.equal(check, card.hash);
    });

    test("the sweep pays a win a failure left unpaid, once", async () => {
        const { sweepScratchCards } = require("../utils/scratch");
        const user = await member(100);
        const card = (await buy(user)).body;
        // As if the server stopped right after locking the tier in (on a
        // weekday, whatever today is).
        await ScratchCard.updateOne({ _id: card._id }, { $set: { tier: "darling", prizePaid: false, doublePrizes: false } });
        await Promise.all([sweepScratchCards(), sweepScratchCards()]);
        assert.equal((await walletOf(user)).ppp, 40);
        assert.equal(await WalletTx.countDocuments({ user: user._id, reason: "scratchWin" }), 1);
    });

    // ---- Ticket types ----

    test("the jackpot route has every star ticket's pool, each from its own seed (Gamma has none)", async () => {
        const user = await member(0);
        const { body } = await call(user, "GET", "/jackpot");
        assert.deepEqual(Object.keys(body.amounts), ["standard", "premium", "vip"]);
        assert.ok(body.amounts.premium >= PREMIUM.jackpotSeed);
        assert.ok(body.amounts.vip >= VIP.jackpotSeed);
    });

    test("a Premium ticket costs 20, PP first, and adds 18 to the Premium pool only", async () => {
        const user = await member(15, 50);
        const before = { standard: await pool("standard"), premium: await pool("premium"), vip: await pool("vip") };
        const { status, body } = await buy(user, "premium");
        assert.equal(status, 201);
        assert.equal(body.ticketType, "premium");
        assert.equal(body.price, 20);
        assert.deepEqual(body.spent, { pp: 15, ppp: 5 });
        assert.deepEqual(await walletOf(user), { pp: 0, ppp: 45, lastPayoutDay: null });
        assert.equal(await pool("premium"), before.premium + PREMIUM.jackpotContribution);
        assert.equal(await pool("standard"), before.standard);
        assert.equal(await pool("vip"), before.vip);
        assert.equal((await ScratchCard.findById(body._id).lean()).ticketType, "premium");
    });

    // ---- The cap, and the daily growth ----

    // Runs `work` with the pools as they are now put back afterwards.
    const keepingPools = async (work) => {
        const saved = await Jackpot.find().lean();
        try {
            await work();
        } finally {
            await Promise.all(saved.map((doc) => Jackpot.collection.replaceOne({ _id: doc._id }, doc)));
        }
    };

    test("no pool goes past 3,000,000 P-PP: a ticket only tops it up to the cap, and one over it already is never cut down", () =>
        keepingPools(async () => {
            assert.equal(SCRATCH.jackpotMax, 3000000);
            const user = await member(100);
            await Jackpot.updateOne({ _id: "main" }, { $set: { amount: SCRATCH.jackpotMax - 4 } });
            assert.equal((await buy(user, "standard")).status, 201);
            assert.equal(await pool("standard"), SCRATCH.jackpotMax, "+9 would be past it: just to the cap");
            await ScratchCard.updateMany({ user: user._id }, { $set: { status: "complete" }, $unset: { activeFor: 1 } });
            assert.equal((await buy(user, "standard")).status, 201);
            assert.equal(await pool("standard"), SCRATCH.jackpotMax, "at the cap, it stays there");
            await setPools({ standard: SCRATCH.jackpotMax + 50, premium: SCRATCH.jackpotMax, vip: SCRATCH.jackpotMax - 10 });
            await require("../utils/scratch").feedJackpots(100);
            assert.deepEqual([await pool("standard"), await pool("premium"), await pool("vip")], [SCRATCH.jackpotMax + 50, SCRATCH.jackpotMax, SCRATCH.jackpotMax], "all three at the cap at once");
        }));

    test("every pool grows 1% a day (rounded down) from 00:00 Helsinki: once a day, catching up on days missed, never past the cap", () =>
        keepingPools(async () => {
            const { growJackpots } = require("../utils/scratch");
            assert.equal(SCRATCH.jackpotGrowth, 0.01);
            await Jackpot.updateMany({}, { $set: { grewOn: null } });
            await setPools({ standard: 1000, premium: 2999999, vip: 250 });
            assert.deepEqual(await growJackpots(new Date("2026-03-10T10:00:00Z")), {}, "the first time, it starts counting");
            assert.equal((await Jackpot.findById("main").lean()).grewOn, "2026-03-10");
            assert.deepEqual(await growJackpots(new Date("2026-03-10T21:59:00Z")), {}, "23:59 in Helsinki: still the same day");
            assert.deepEqual(await growJackpots(new Date("2026-03-10T22:00:00Z")), { standard: 1010, premium: SCRATCH.jackpotMax, vip: 252 }, "00:00: 1% each, rounded down, up to the cap");
            assert.deepEqual(await growJackpots(new Date("2026-03-11T08:00:00Z")), {}, "once a day");
            assert.deepEqual(await growJackpots(new Date("2026-03-13T22:30:00Z")), { standard: 1040, vip: 258 }, "three days missed: three days of growth; the cap stays the cap");
            assert.deepEqual([await pool("standard"), await pool("premium"), await pool("vip")], [1040, SCRATCH.jackpotMax, 258]);
        }));

    test("a ticket type of null is the same as leaving it out: Standard", async () => {
        const user = await member(100);
        const { status, body } = await buy(user, null);
        assert.equal(status, 201);
        assert.equal(body.ticketType, "standard");
    });

    for (const [label, type] of [['"gold"', "gold"], ["42", 42], ['"VIP"', "VIP"], ['"__proto__"', "__proto__"]]) {
        test(`ticket type ${label} -> 400, nothing taken`, async () => {
            const user = await member(100);
            const { status, body } = await buy(user, type);
            assert.equal(status, 400);
            assert.match(body.error, /standard, premium, vip/);
            assert.equal((await walletOf(user)).pp, 100);
            assert.equal(await ScratchCard.countDocuments({ user: user._id }), 0);
        });
    }

    test("not enough for a VIP ticket: 400 with what they have, nothing taken", async () => {
        const { buyCard } = require("../utils/scratch");
        const user = await member(20, 5);
        await assert.rejects(buyCard(user._id, "vip", IN_VIP_HOURS), /you have 25/);
        assert.equal(await ScratchCard.countDocuments({ user: user._id }), 0);
        assert.deepEqual(await walletOf(user), { pp: 20, ppp: 5, lastPayoutDay: null });
    });

    test("VIP out of hours: 403, nothing taken, no card, the pool untouched", async () => {
        const { buyCard } = require("../utils/scratch");
        const user = await member(100);
        const before = await pool("vip");
        for (const at of ["2026-07-01T12:59:59Z", "2026-07-01T21:00:00Z", "2026-01-15T13:30:00Z"]) {
            await assert.rejects(buyCard(user._id, "vip", new Date(at)), (error) => {
                assert.equal(error.status, 403);
                assert.equal(error.message, "VIP tickets are on sale from 16:00 to midnight, Helsinki time.");
                return true;
            });
        }
        assert.equal((await walletOf(user)).pp, 100);
        assert.equal(await ScratchCard.countDocuments({ user: user._id }), 0);
        assert.equal(await pool("vip"), before);
    });

    test("the buy route checks VIP hours by the server's clock right now", async () => {
        const user = await member(100);
        const { status, body } = await buy(user, "vip");
        if (ticketHours("vip").open) {
            assert.equal(status, 201);
            assert.equal(body.ticketType, "vip");
        } else {
            assert.equal(status, 403);
            assert.match(body.error, /16:00 to midnight/);
        }
    });

    test("a VIP card bought before midnight is finished after it, and pays VIP prizes", async () => {
        const user = await member(30);
        const card = await buyVip(user); // 18:00 on 1 July; the scratches below happen now
        assert.equal(card.ticketType, "vip");
        assert.equal(card.price, 30);
        await rig(card, layoutWith({ stars: [0, 1, 2, 3, 4] }));
        await scratch(user, card, 0);
        await scratch(user, card, 1);
        const { status, body } = await scratch(user, card, 2);
        assert.equal(status, 200);
        assert.deepEqual([body.card.tier.key, body.card.tier.ppp], ["smash", 265]);
        assert.deepEqual(await walletOf(user), { pp: 0, ppp: 265, lastPayoutDay: null });
        assert.equal((await call(user, "POST", `/cards/${card._id}/collect`)).status, 200);
    });

    test("VIP wins and jackpots send notifications like Standard's, marked VIP", async () => {
        const user = await member(30);
        const fan = await member(0);
        const bystander = await member(0);
        await Follow.create({ follower: fan._id, following: user._id });
        const card = await buyVip(user);
        const won = await pool("vip");
        await rig(card, layoutWith({ stars: [0, 1, 2, 3, 4], golden: 9 }));
        for (const tile of [9, 0, 1]) await scratch(user, card, tile);
        await scratch(user, card, 2); // the 3rd star on scratch 4: Critical Darling

        const win = await Notification.findOne({ recipient: fan._id, type: "scratchWin", actors: user._id }).lean();
        assert.deepEqual([win.tier, win.amount, win.ticketType], ["darling", 130, "vip"]);
        const jackpot = await Notification.findOne({ recipient: bystander._id, type: "scratchJackpot", actors: user._id }).lean();
        assert.deepEqual([jackpot.amount, jackpot.ticketType], [won, "vip"]);
        assert.equal(await pool("vip"), VIP.jackpotSeed);
    });

    test("a VIP Straight to DVD hands back the 30 it took", async () => {
        const user = await member(12, 40);
        const card = await buyVip(user); // 12 PP + 18 P-PP
        await rig(card, layoutWith({ stars: [10, 11, 12, 13, 14] }));
        for (const tile of [0, 1, 2, 3, 10, 11]) await scratch(user, card, tile);
        const { body } = await scratch(user, card, 12);
        assert.equal(body.card.tier.key, "dvd");
        assert.deepEqual(await walletOf(user), { pp: 12, ppp: 40, lastPayoutDay: null });
    });

    test("a Premium Golden Ticket wins the Premium pool, which goes back to 315; the others are untouched", async () => {
        const user = await member(100);
        const fan = await member(0);
        await Follow.create({ follower: fan._id, following: user._id });
        const card = (await buy(user, "premium")).body;
        const won = await pool("premium");
        const others = [await pool("standard"), await pool("vip")];
        await rig(card, layoutWith({ stars: [0, 1, 2, 3, 4], golden: 9 }));
        const { body } = await scratch(user, card, 9);
        assert.equal(body.card.jackpotAmount, won);
        assert.equal((await walletOf(user)).ppp, won);
        assert.equal(await pool("premium"), PREMIUM.jackpotSeed);
        assert.deepEqual([await pool("standard"), await pool("vip")], others);

        const recent = (await call(user, "GET", "/jackpot")).body.recent[0];
        assert.deepEqual([recent.username, recent.amount, recent.ticketType], [user.username, won, "premium"]);
        const notice = await Notification.findOne({ recipient: fan._id, type: "scratchJackpot", amount: won }).lean();
        assert.equal(notice.ticketType, "premium");

        // And a Premium win tells followers it was on a Premium ticket.
        await scratch(user, card, 0);
        await scratch(user, card, 1);
        await scratch(user, card, 2);
        const win = await Notification.findOne({ recipient: fan._id, type: "scratchWin" }).sort({ at: -1 }).lean();
        assert.deepEqual([win.tier, win.amount, win.ticketType], ["darling", 85, "premium"]);
    });

    test("a card from before ticket types is Standard: shown, paid and its jackpot won as one", async () => {
        const user = await member(0);
        const layout = layoutWith({ stars: [0, 1, 2, 3, 4], golden: 9 });
        const { salt, hash } = engine.sealLayout(layout);
        // Straight into the collection, as old cards are: no ticketType at all.
        const { insertedId } = await ScratchCard.collection.insertOne({
            user: user._id,
            status: "active",
            layout,
            salt,
            hash,
            price: 10,
            spent: { pp: 10, ppp: 0 },
            scratched: [],
            starsFound: 0,
            tier: null,
            prizePaid: false,
            goldenFound: false,
            jackpotAmount: null,
            jackpotPaid: false,
            activeFor: user._id,
            completedAt: null,
            revealedAt: null,
            createdAt: new Date(),
            updatedAt: new Date(),
        });
        const current = (await call(user, "GET", "/card")).body.card;
        assert.equal(current.ticketType, "standard");

        const won = await pool("standard");
        // The Golden Ticket, a blank, then the 3rd star on scratch 5.
        for (const tile of [9, 5, 0, 1]) await scratch(user, { _id: insertedId }, tile);
        const { body } = await scratch(user, { _id: insertedId }, 2);
        assert.deepEqual([body.card.tier.key, body.card.tier.ppp], ["cult", 20]);
        assert.equal((await walletOf(user)).ppp, won + 20);
        assert.equal(await pool("standard"), STANDARD.jackpotSeed);
    });

    test("an old jackpot win with no type shows as Standard in Recent jackpots", async () => {
        const user = await member(0);
        const at = new Date(Date.now() + 60_000); // the newest
        await Jackpot.updateOne({ _id: "main" }, { $push: { recent: { $each: [{ username: "old-timer", amount: 321, at }], $position: 0 } } });
        const recent = (await call(user, "GET", "/jackpot")).body.recent[0];
        assert.deepEqual([recent.username, recent.amount, recent.ticketType], ["old-timer", 321, "standard"]);
        await Jackpot.updateOne({ _id: "main" }, { $pull: { recent: { username: "old-timer" } } });
    });

    test("the hours route: VIP's on-sale state and how long until it changes", async () => {
        const user = await member(0);
        const { status, body } = await call(user, "GET", "/hours");
        assert.equal(status, 200);
        assert.deepEqual(body.standard, { open: true, opensAt: null, closesAt: null, changesIn: null });
        assert.deepEqual(body.premium, { open: true, opensAt: null, closesAt: null, changesIn: null });
        const expected = ticketHours("vip");
        assert.equal(body.vip.open, expected.open);
        const next = new Date(body.vip.open ? body.vip.closesAt : body.vip.opensAt);
        assert.equal(next.toISOString(), (expected.closesAt ?? expected.opensAt).toISOString());
        assert.ok(body.vip.changesIn > 0 && body.vip.changesIn <= 24 * 60 * 60 * 1000);
        assert.ok(Math.abs(Date.now() + body.vip.changesIn - next.getTime()) < 5000);
    });

    // ---- The Golden Rush (games/happyHours.js): 15 January, Helsinki winter time (UTC+2) ----
    const { windowsFor, helsinkiTime } = require("../games/happyHours");
    const RUSH_DAY = "2026-01-15";
    const [EARLY, LATE] = windowsFor("goldenRush", RUSH_DAY);
    const rushAt = (window, plus = 0, day = RUSH_DAY) => helsinkiTime(day, window.from + plus);
    const OUTSIDE = helsinkiTime(RUSH_DAY, 9 * 60 + 30); // 09:30, before any window
    const setPools = (amounts) =>
        Promise.all(Object.entries(amounts).map(([type, amount]) => Jackpot.updateOne({ _id: POOL_IDS[type] }, { $set: { amount }, $setOnInsert: { recent: [] } }, { upsert: true })));
    const flat = async (promise) => JSON.parse(JSON.stringify(await promise));
    // A card done with, so the member can buy the next.
    const putAway = (card) => ScratchCard.updateOne({ _id: card._id }, { $set: { status: "complete" }, $unset: { activeFor: 1 } });

    test("the Golden Rush: 1 in 50 in either of the day's windows, whatever the ticket; 1 in 200 outside them", () => {
        const { goldenOdds } = require("../utils/scratch");
        assert.ok(EARLY.from >= 10 * 60 && EARLY.to <= 16 * 60, "the first between 10:00 and 16:00");
        assert.ok(LATE.from >= 16 * 60 && LATE.to <= 23 * 60, "the second between 16:00 and 23:00");
        for (const window of [EARLY, LATE]) {
            assert.deepEqual(goldenOdds(rushAt(window)), { oneIn: 50, rush: true });
            assert.deepEqual(goldenOdds(rushAt(window, 59)), { oneIn: 50, rush: true });
            assert.deepEqual(goldenOdds(rushAt(window, 60)).oneIn, LATE.from === window.to ? 50 : 200);
        }
        assert.deepEqual(goldenOdds(OUTSIDE), { oneIn: 200, rush: false });
    });

    test("a card bought in the rush is dealt 1 in 50 and marked so, on any ticket; the page is never told", async () => {
        const nodeCrypto = require("crypto");
        const { buyCard } = require("../utils/scratch");
        const lucky = await member(100);
        const plain = await member(100);

        // Each card's deal, by what it asked the random numbers for.
        const real = nodeCrypto.randomInt;
        const asked = [];
        nodeCrypto.randomInt = (...args) => {
            asked.push(args[0]);
            return real(...args);
        };
        let rushCard;
        let plainCard;
        let rushAsked;
        try {
            rushCard = await buyCard(lucky._id, "standard", rushAt(EARLY, 5));
            rushAsked = asked.splice(0);
            plainCard = await buyCard(plain._id, "premium", OUTSIDE);
        } finally {
            nodeCrypto.randomInt = real;
        }
        assert.ok(rushAsked.includes(50) && !rushAsked.includes(200), "in the rush: 1 in 50");
        assert.ok(asked.includes(200) && !asked.includes(50), "outside it: 1 in 200");

        const saved = await ScratchCard.find({ _id: { $in: [rushCard._id, plainCard._id] } }).sort({ price: 1 }).lean();
        assert.deepEqual(saved.map((card) => [card.ticketType, card.goldenRush]), [["standard", true], ["premium", false]]);
        assert.equal("goldenRush" in rushCard, false);
        const shown = await call(lucky, "GET", "/card");
        assert.equal(shown.status, 200);
        assert.equal(JSON.stringify(shown.body).includes("goldenRush"), false);
    });

    test("a jackpot won in the rush changes nothing: the next card in it is dealt 1 in 50 too", async () => {
        const nodeCrypto = require("crypto");
        const { buyCard } = require("../utils/scratch");
        await setPools({ standard: 500 });
        const winner = await member(100);
        const card = await flat(buyCard(winner._id, "standard", rushAt(EARLY, 1)));
        await rig(card, layoutWith({ stars: [0, 1, 2, 3, 4], golden: 9 }));
        assert.equal((await scratch(winner, card, 9)).body.card.jackpotAmount, 509);

        const next = await member(100);
        const real = nodeCrypto.randomInt;
        const asked = [];
        nodeCrypto.randomInt = (...args) => {
            asked.push(args[0]);
            return real(...args);
        };
        try {
            await buyCard(next._id, "standard", rushAt(EARLY, 2));
        } finally {
            nodeCrypto.randomInt = real;
        }
        assert.ok(asked.includes(50));
    });

    // ---- Telling one member (utils/scratch.js goldenRushNotice) ----

    const GoldenRush = () => require("../models/goldenRushModel");
    const notices = () => Notification.find({ type: "goldenRush" }).lean();
    const fresh = async () => {
        await GoldenRush().deleteMany({});
        await Notification.deleteMany({ type: "goldenRush" });
    };
    const richestOf = async () => {
        const { leaderboardStages } = require("../utils/wallet");
        const [top] = await User.aggregate([...leaderboardStages({ username: 1 }), { $limit: 1 }]);
        return String(top._id);
    };

    test("every jackpot under its line: nobody's told, and the window's decided once, even if one passes the line later", async () => {
        const { goldenRushNotice } = require("../utils/scratch");
        await fresh();
        await member(0);
        await setPools({ standard: 9999, premium: 29999, vip: 49999 });
        assert.equal(await goldenRushNotice(rushAt(LATE, 0)), null);
        assert.equal((await notices()).length, 0);
        const seen = await GoldenRush().findById(rushAt(LATE).toISOString()).lean();
        assert.deepEqual([seen.notified, seen.pools], [null, { standard: 9999, premium: 29999, vip: 49999 }]);

        await setPools({ standard: 20000 });
        assert.equal(await goldenRushNotice(rushAt(LATE, 10)), null, "already decided");
        assert.equal((await notices()).length, 0);
        assert.equal(await goldenRushNotice(OUTSIDE), null, "no window");
    });

    test("a jackpot past its line: one member hears, pinned to the top until it's over, with when it runs; once per window", async () => {
        const { goldenRushNotice } = require("../utils/scratch");
        await fresh();
        await member(0);
        await setPools({ standard: 10000, premium: 400, vip: 500 });

        const told = await goldenRushNotice(rushAt(EARLY, 0));
        assert.ok(told, "someone's told");
        const [notice, ...others] = await notices();
        assert.deepEqual(others, [], "only one member");
        assert.equal(String(notice.recipient), String(told));
        assert.deepEqual([notice.rush.from.getTime(), notice.rush.to.getTime(), notice.pinned], [rushAt(EARLY).getTime(), rushAt(EARLY, 60).getTime(), true]);
        assert.equal(String((await GoldenRush().findById(rushAt(EARLY).toISOString()).lean()).notified), String(told));

        // A minute later, or after a restart: nobody else.
        assert.equal(await goldenRushNotice(rushAt(EARLY, 1)), null);
        assert.equal((await notices()).length, 1);

        // Over: it comes off the top, and stays in their Notifications.
        await goldenRushNotice(rushAt(EARLY, 60));
        const after = await Notification.findById(notice._id).lean();
        assert.equal(after.pinned, undefined);
    });

    test("never the richest member, whoever's picked", async () => {
        const { goldenRushNotice } = require("../utils/scratch");
        await member(0);
        await member(0, 10_000_000);
        const richest = await richestOf();
        await setPools({ standard: 50000 });
        const picked = new Set();
        for (let day = 1; day <= 25; day++) {
            const date = `2026-02-${String(day).padStart(2, "0")}`;
            const [window] = windowsFor("goldenRush", date);
            await fresh();
            const told = await goldenRushNotice(helsinkiTime(date, window.from));
            assert.ok(told);
            assert.notEqual(String(told), richest);
            picked.add(String(told));
        }
        assert.ok(picked.size > 1, "picked at random");
    });

    test("only a jackpot on sale counts: a big VIP pool tells someone in the second window (16:00 on), not the first", async () => {
        const { goldenRushNotice } = require("../utils/scratch");
        await fresh();
        await setPools({ standard: 500, premium: 500, vip: 60000 });
        assert.equal(await goldenRushNotice(rushAt(EARLY, 0)), null, "VIP's not on sale before 16:00");
        assert.ok(await goldenRushNotice(rushAt(LATE, 0)));
        await setPools({ standard: 500, premium: 30000, vip: 500 });
        await fresh();
        assert.ok(await goldenRushNotice(rushAt(EARLY, 0)), "Premium's always on sale");
    });

    test("the notice shows in Notifications under All and Games, at the top while it's pinned", async () => {
        const Feed = express();
        Feed.use(express.json());
        Feed.use("/api/feed", require("../routes/feedRouter"));
        const feedServer = Feed.listen(0);
        try {
            const reader = await member(0);
            const { noteGoldenRush } = require("../utils/notify");
            await Notification.create({ recipient: reader._id, type: "payout", amount: 3 });
            await noteGoldenRush(reader._id, rushAt(LATE), rushAt(LATE, 60));
            await Notification.create({ recipient: reader._id, type: "payout", amount: 4, at: new Date(Date.now() + 1000) });
            const page = async (filter) => {
                const response = await fetch(`http://127.0.0.1:${feedServer.address().port}/api/feed?filter=${filter}`, { headers: { Authorization: `Bearer ${tokens.get(String(reader._id))}` } });
                return (await response.json()).items;
            };
            for (const filter of ["all", "games"]) {
                const [first] = await page(filter);
                assert.equal(first.type, "goldenRush", filter);
                assert.deepEqual([first.rush.from, first.rush.to], [rushAt(LATE).toISOString(), rushAt(LATE, 60).toISOString()]);
            }
            for (const filter of ["events", "reviews", "cuts"]) assert.equal((await page(filter)).some((item) => item.type === "goldenRush"), false, filter);
        } finally {
            feedServer.close();
        }
    });

    // ---- Double Prize Weekend: 15 of each ticket a day (shared/events.js) ----

    // Saturday 17 January 2026 at 12:00 Helsinki time, and around it.
    const SATURDAY = new Date("2026-01-17T10:00:00Z");
    const SUNDAY = new Date("2026-01-18T10:00:00Z");
    const FRIDAY_EARLY = new Date("2026-01-16T13:59:00Z"); // 15:59
    const FRIDAY_EVENING = new Date("2026-01-16T14:00:00Z"); // 16:00

    test("from Friday 16:00: cards pay double; 15:59 is still a weekday", async () => {
        const { buyCard } = require("../utils/scratch");
        const user = await member(100);
        const before = await flat(buyCard(user._id, "standard", FRIDAY_EARLY));
        assert.equal(before.doublePrizes, false);
        await putAway(before);
        const after = await flat(buyCard(user._id, "standard", FRIDAY_EVENING));
        assert.equal(after.doublePrizes, true);
    });

    // What a card bought got, from the database (the page never sees `goldenRush`).
    const boostsOf = async (card) => {
        const saved = await ScratchCard.findById(card._id).lean();
        return { doublePrizes: saved.doublePrizes, rush: saved.goldenRush };
    };

    test("in the weekend, the first 15 cards of each ticket a day are doubled (with the Golden Rush's odds in one); more are ordinary cards, never refused", async () => {
        const { buyCard, weekendLimits } = require("../utils/scratch");
        const user = await member(1000);
        const [window] = windowsFor("goldenRush", "2026-01-17");
        const inRush = helsinkiTime("2026-01-17", window.from + 5);
        const { capped, freePlays, ...weekend } = await weekendLimits(user._id, SATURDAY);
        assert.deepEqual(weekend, { on: true, perDay: 15, left: { standard: 15, premium: 15, vip: 15 } });
        assert.deepEqual(freePlays, {}, "no FREE PLAY tickets held");
        assert.ok(capped.gamma, "Gamma's limits come along");
        for (let i = 0; i < 14; i++) await putAway(await flat(buyCard(user._id, "standard", SATURDAY)));
        const fifteenth = await flat(buyCard(user._id, "standard", inRush));
        assert.deepEqual(await boostsOf(fifteenth), { doublePrizes: true, rush: true }, "doubled, and the rush's odds");
        await putAway(fifteenth);
        assert.deepEqual((await weekendLimits(user._id, SATURDAY)).left, { standard: 0, premium: 15, vip: 15 });

        // The 16th: bought as usual, but an ordinary card, even in the rush.
        const sixteenth = await flat(buyCard(user._id, "standard", inRush));
        assert.equal(sixteenth.doublePrizes, false);
        assert.deepEqual(await boostsOf(sixteenth), { doublePrizes: false, rush: false });
        await ScratchCard.updateOne({ _id: sixteenth._id }, { $set: { layout: layoutWith({ stars: [0, 1, 2, 3, 4] }) } });
        for (const tile of [0, 1]) await scratch(user, sixteenth, tile);
        assert.equal((await scratch(user, sixteenth, 2)).body.card.tier.ppp, 80, "normal prizes");
        await putAway(sixteenth);
        assert.equal(await ScratchCard.countDocuments({ user: user._id }), 16);

        await putAway(await flat(buyCard(user._id, "premium", SATURDAY)));
        assert.deepEqual((await weekendLimits(user._id, SATURDAY)).left, { standard: 0, premium: 14, vip: 15 });
        assert.deepEqual((await weekendLimits(user._id, SUNDAY)).left, { standard: 15, premium: 15, vip: 15 }, "Sunday's a new day");
        const { goldenOdds } = require("../utils/scratch");
        assert.deepEqual(await boostsOf(await flat(buyCard(user._id, "standard", SUNDAY))), { doublePrizes: true, rush: goldenOdds(SUNDAY).rush });
    });

    test("on a weekday, the Golden Rush's odds for the first 15 cards of each ticket bought in its windows; more are ordinary; cards outside them don't count", async () => {
        const { buyCard, weekendLimits } = require("../utils/scratch");
        const user = await member(1000);
        const day = "2026-01-14"; // a Wednesday
        const [early, late] = windowsFor("goldenRush", day);
        const at = (window, plus) => helsinkiTime(day, window.from + plus);

        // Before the rush: an ordinary card, not counted.
        assert.deepEqual(await boostsOf(await flat(buyCard(user._id, "standard", helsinkiTime(day, 9 * 60)))), { doublePrizes: false, rush: false });
        await ScratchCard.updateMany({ user: user._id }, { $set: { status: "complete" }, $unset: { activeFor: 1 } });

        for (let i = 0; i < 10; i++) {
            const card = await flat(buyCard(user._id, "standard", at(early, i)));
            assert.equal((await boostsOf(card)).rush, true, `card ${i + 1}`);
            await putAway(card);
        }
        for (let i = 0; i < 5; i++) await putAway(await flat(buyCard(user._id, "standard", at(late, i))));
        const sixteenth = await flat(buyCard(user._id, "standard", at(late, 30)));
        assert.deepEqual(await boostsOf(sixteenth), { doublePrizes: false, rush: false }, "the 16th in a window: ordinary");
        await putAway(sixteenth);

        // Premium has its own 15; the next day starts again.
        const premium = await flat(buyCard(user._id, "premium", at(late, 31)));
        assert.equal((await boostsOf(premium)).rush, true);
        await putAway(premium);
        const [tomorrow] = windowsFor("goldenRush", "2026-01-15");
        assert.equal((await boostsOf(await flat(buyCard(user._id, "standard", helsinkiTime("2026-01-15", tomorrow.from))))).rush, true);

        // Never shown: on a weekday the page hears nothing about it.
        assert.equal((await weekendLimits(user._id, at(late, 30))).on, false);
    });

    test("Friday's morning rush and Friday evening's doubled cards are counted apart", async () => {
        const { buyCard, weekendLimits } = require("../utils/scratch");
        const user = await member(1000);
        const [early] = windowsFor("goldenRush", "2026-01-16");
        for (let i = 0; i < 3; i++) await putAway(await flat(buyCard(user._id, "standard", helsinkiTime("2026-01-16", early.from + i))));
        assert.deepEqual((await weekendLimits(user._id, FRIDAY_EVENING)).left, { standard: 15, premium: 15, vip: 15 });
        const { goldenOdds } = require("../utils/scratch");
        assert.deepEqual(await boostsOf(await flat(buyCard(user._id, "standard", FRIDAY_EVENING))), { doublePrizes: true, rush: goldenOdds(FRIDAY_EVENING).rush });
    });

    test("outside a weekend there's no limit, and the route says so", async () => {
        const { weekendLimits } = require("../utils/scratch");
        const user = await member(0);
        const { on } = await weekendLimits(user._id, new Date("2026-01-14T10:00:00Z"));
        assert.equal(on, false);
        const { status, body } = await call(user, "GET", "/limits");
        assert.equal(status, 200);
        assert.equal(typeof body.on, "boolean");
    });

    // ---- Gamma ----

    const pools = async () => ({ standard: await pool("standard"), premium: await pool("premium"), vip: await pool("vip") });

    test("a Gamma ticket costs 33% of the biggest pool, rounded up, PP first, and spreads half of that back between the pools", async () => {
        const { splitFeed } = require("../utils/scratch");
        const user = await member(500, 1000);
        await setPools({ standard: 1000, premium: 2000, vip: 3001 });
        const { status, body } = await buy(user, "gamma");
        assert.equal(status, 201);
        assert.equal(body.ticketType, "gamma");
        assert.equal(body.price, 991);
        assert.deepEqual(body.spent, { pp: 500, ppp: 491 });
        const fed = splitFeed(496);
        assert.deepEqual(await pools(), { standard: 1000 + fed.standard, premium: 2000 + fed.premium, vip: 3001 + fed.vip });
        assert.equal(await Jackpot.countDocuments({ _id: "gamma" }), 0, "no pool of its own");
        const layout = (await ScratchCard.findById(body._id).lean()).layout;
        assert.deepEqual([layout.filter((t) => t === GOLDEN).length, layout.filter((t) => t === RADIOACTIVE).length, layout.includes(STAR)], [1, 1, false]);
        // Where the special tiles are never leaves the server.
        assert.ok(body.tiles.every((tile) => tile === null));
        assert.ok(!("layout" in body) && !("salt" in body));
    });

    test("a Gamma price higher than the page showed is refused, nothing taken", async () => {
        const user = await member(5000);
        await setPools({ standard: 1000, premium: 2000, vip: 3001 });
        const higher = await call(user, "POST", "/cards", { type: "gamma", maxPrice: 990 });
        assert.equal(higher.status, 409);
        assert.match(higher.body.error, /now 991 points/);
        assert.equal((await walletOf(user)).pp, 5000);
        assert.equal(await ScratchCard.countDocuments({ user: user._id }), 0);
        const same = await call(user, "POST", "/cards", { type: "gamma", maxPrice: 991 });
        assert.equal(same.status, 201);
        assert.equal(same.body.price, 991);
    });

    test("not enough for a Gamma ticket: 400 with what they have", async () => {
        const user = await member(100, 50);
        await setPools({ standard: 100, premium: 1000, vip: 200 });
        const { status, body } = await buy(user, "gamma");
        assert.equal(status, 400);
        assert.match(body.error, /you have 150/);
        assert.equal(await ScratchCard.countDocuments({ user: user._id }), 0);
    });

    test("the radioactive tile ends a Gamma card: no scratches left, nothing won, and the next ticket can be bought", async () => {
        const user = await member(200);
        await setPools({ standard: 100, premium: 100, vip: 100 });
        const card = (await buy(user, "gamma")).body;
        assert.equal(card.price, 33);
        await rig(card, layoutWith({ golden: 9, radioactive: 4 }));
        assert.equal((await scratch(user, card, 0)).body.card.scratchesLeft, SCRATCH.scratches - 1);
        const { status, body } = await scratch(user, card, 4);
        assert.equal(status, 200);
        assert.equal(body.tile.content, RADIOACTIVE);
        assert.deepEqual([body.card.status, body.card.radioactive, body.card.scratchesLeft, body.card.goldenFound], ["complete", true, 0, false]);
        assert.deepEqual(await walletOf(user), { pp: 167, ppp: 0, lastPayoutDay: null });
        assert.equal((await scratch(user, card, 9)).status, 409, "no more scratches");
        assert.equal((await buy(user, "standard")).status, 201);
    });

    test("a Gamma Golden Ticket wins the whole biggest pool, once, which goes back to its seed", async () => {
        const { payJackpot } = require("../utils/scratch");
        const user = await member(1650);
        const fan = await member(0);
        await setPools({ standard: 1000, premium: 5000, vip: 3000 });
        const card = (await buy(user, "gamma")).body;
        assert.equal(card.price, 1650);
        await rig(card, layoutWith({ golden: 9, radioactive: 4 }));
        const before = await pools();

        const { body } = await scratch(user, card, 9);
        assert.deepEqual([body.card.status, body.card.goldenFound, body.card.radioactive], ["complete", true, false]);
        assert.equal(body.card.jackpotAmount, before.premium, "Premium's was the biggest");
        assert.deepEqual(await walletOf(user), { pp: 0, ppp: before.premium, lastPayoutDay: null });
        assert.deepEqual(await pools(), { standard: before.standard, premium: PREMIUM.jackpotSeed, vip: before.vip });

        // Paying again (after a failure, say) never takes a second pool, even now VIP's is the biggest.
        await ScratchCard.updateOne({ _id: card._id }, { $set: { jackpotPaid: false } });
        await payJackpot(card._id);
        assert.deepEqual(await pools(), { standard: before.standard, premium: PREMIUM.jackpotSeed, vip: before.vip });
        assert.equal((await ScratchCard.findById(card._id).lean()).jackpotAmount, before.premium);

        const recent = (await call(user, "GET", "/jackpot")).body.recent.filter((win) => win.username === user.username);
        assert.deepEqual(recent.map((win) => [win.amount, win.ticketType]), [[before.premium, "gamma"]]);
        const notice = await Notification.findOne({ recipient: fan._id, type: "scratchJackpot", actors: user._id }).lean();
        assert.deepEqual([notice.amount, notice.ticketType], [before.premium, "gamma"]);
    });

    test("two Gamma Golden Tickets at once never share the biggest pool: the first takes it, the next takes the biggest left", async () => {
        const { claimJackpot, payJackpot } = require("../utils/scratch");
        await setPools({ standard: 5000, premium: 60000, vip: 180000 });
        const gammaWinner = async () => {
            const user = await member(0);
            const layout = layoutWith({ golden: 9, radioactive: 4 });
            return ScratchCard.create({ user: user._id, ticketType: "gamma", layout, salt: "s", hash: "h", price: 0, status: "complete", scratched: [9], goldenFound: true });
        };
        const cards = [await gammaWinner(), await gammaWinner(), await gammaWinner()];

        // All three claim at the same moment: every pool is won once, the biggest first.
        const won = await Promise.all(cards.map((card) => claimJackpot(card)));
        assert.deepEqual([...won].sort((a, b) => b - a), [180000, 60000, 5000], "never 180,000 twice");
        assert.deepEqual(await pools(), { standard: STANDARD.jackpotSeed, premium: PREMIUM.jackpotSeed, vip: VIP.jackpotSeed });

        // Paying them all out gives each card what it claimed, nothing more.
        for (const card of cards) await payJackpot(card._id);
        const paid = await Promise.all(cards.map(async (card) => (await ScratchCard.findById(card._id).lean()).jackpotAmount));
        assert.deepEqual(paid, won);
        assert.deepEqual(await pools(), { standard: STANDARD.jackpotSeed, premium: PREMIUM.jackpotSeed, vip: VIP.jackpotSeed });
    });

    test("a Gamma win a moment after another: the biggest pool as it is then, the next biggest if the first just emptied it", async () => {
        const { claimJackpot } = require("../utils/scratch");
        await setPools({ standard: 5000, premium: 60000, vip: 180000 });
        const winner = async () => ScratchCard.create({ user: (await member(0))._id, ticketType: "gamma", layout: layoutWith({ golden: 9, radioactive: 4 }), salt: "s", hash: "h", price: 0, status: "complete", scratched: [9], goldenFound: true });
        assert.equal(await claimJackpot(await winner()), 180000);
        assert.equal(await claimJackpot(await winner()), 60000, "VIP's is back at its seed, so Premium's is the biggest");
        assert.equal(await claimJackpot(await winner()), 5000);
        assert.equal(await claimJackpot(await winner()), VIP.jackpotSeed, "all at their seeds: VIP's seed is the biggest");
    });

    // ---- FREE PLAY tickets ----

    test("a FREE PLAY Gamma ticket plays for nothing: no points taken, nothing into the pools, and it's used up", async () => {
        const { giveFreePlay, weekendLimits } = require("../utils/scratch");
        const user = await member(100, 50);
        await setPools({ standard: 1000, premium: 2000, vip: 3001 });
        assert.equal(await giveFreePlay(user._id, "gamma", { event: { _id: new mongoose.Types.ObjectId(), title: "Heat at Kino Helios" } }), true);
        assert.deepEqual(Object.keys((await weekendLimits(user._id)).freePlays), ["gamma"]);
        assert.equal((await weekendLimits(user._id)).freePlays.gamma.eventTitle, "Heat at Kino Helios");

        const { status, body } = await call(user, "POST", "/cards", { type: "gamma", freePlay: true });
        assert.equal(status, 201);
        assert.deepEqual([body.ticketType, body.price, body.spent, body.freePlay], ["gamma", 0, { pp: 0, ppp: 0 }, true]);
        assert.deepEqual(await walletOf(user), { pp: 100, ppp: 50, lastPayoutDay: null });
        assert.deepEqual(await pools(), { standard: 1000, premium: 2000, vip: 3001 }, "it cost nothing, so nothing goes in");
        assert.equal(await WalletTx.countDocuments({ user: user._id }), 0, "no receipt: nothing was paid");
        assert.deepEqual((await weekendLimits(user._id)).freePlays, {}, "used up");

        // Its Golden Ticket wins the biggest pool like any Gamma card's.
        await rig(body, layoutWith({ golden: 9, radioactive: 4 }));
        assert.equal((await scratch(user, body, 9)).body.card.jackpotAmount, 3001);
        assert.equal((await walletOf(user)).ppp, 50 + 3001);

        const again = await call(user, "POST", "/cards", { type: "gamma", freePlay: true });
        assert.equal(again.status, 409);
        assert.match(again.body.error, /don't have a FREE PLAY Gamma ticket/);
        assert.equal(await ScratchCard.countDocuments({ user: user._id }), 1, "nothing made");
    });

    test("FREE PLAY tickets don't stack, don't count towards Gamma's 1 a day, and aren't held back by it", async () => {
        const { buyCard, giveFreePlay, weekendLimits } = require("../utils/scratch");
        const user = await member(1000);
        await setPools({ standard: 100, premium: 100, vip: 100 });
        assert.equal(await giveFreePlay(user._id, "gamma"), true);
        assert.equal(await giveFreePlay(user._id, "gamma"), false, "holding one already: no second");
        assert.equal(await ScratchFreePlay.countDocuments({ user: user._id }), 1);

        // Today's paid Gamma ticket first: the limit's reached...
        await putAway(await flat(buyCard(user._id, "gamma", GAMMA_MONDAY)));
        await assert.rejects(buyCard(user._id, "gamma", GAMMA_MONDAY), (error) => error.status === 403);
        // ...but the FREE PLAY ticket still plays, and doesn't count.
        const free = await flat(buyCard(user._id, "gamma", GAMMA_MONDAY, { freePlay: true }));
        assert.deepEqual([free.price, free.freePlay], [0, true]);
        await putAway(free);
        assert.deepEqual((await weekendLimits(user._id, GAMMA_MONDAY)).capped.gamma, { perDay: 1, perWeek: 3, today: 1, thisWeek: 1, left: 0 });
        assert.equal((await walletOf(user)).pp, 1000 - 33, "only the paid one cost anything");

        // Played, another can be given.
        assert.equal(await giveFreePlay(user._id, "gamma"), true);
    });

    test("a FREE PLAY card stuck pending gets its ticket back; account deletion takes them away", async () => {
        const { forgetScratchPlayer, sweepScratchCards, STUCK_PENDING_MS } = require("../utils/scratch");
        const user = await member(0);
        const stuck = await ScratchCard.create({
            user: user._id, ticketType: "gamma", layout: layoutWith({ golden: 9, radioactive: 4 }), salt: "s", hash: "h", price: 0,
            freePlay: true, activeFor: user._id, createdAt: new Date(Date.now() - STUCK_PENDING_MS - 1000),
        });
        await ScratchCard.collection.updateOne({ _id: stuck._id }, { $set: { createdAt: new Date(Date.now() - STUCK_PENDING_MS - 1000) } });
        await sweepScratchCards();
        assert.equal(await ScratchCard.countDocuments({ _id: stuck._id }), 0);
        assert.equal(await ScratchFreePlay.countDocuments({ user: user._id, ticketType: "gamma" }), 1, "the ticket back");
        await forgetScratchPlayer(user._id);
        assert.equal(await ScratchFreePlay.countDocuments({ user: user._id }), 0);
    });

    test("Gamma cards are never doubled or rushed, and the weekend's count leaves them out", async () => {
        const { buyCard, weekendLimits } = require("../utils/scratch");
        const user = await member(100);
        await setPools({ standard: 100, premium: 100, vip: 100 });
        const card = await flat(buyCard(user._id, "gamma", SATURDAY));
        assert.deepEqual(await boostsOf(card), { doublePrizes: false, rush: false });
        assert.deepEqual(await weekendLimits(user._id, SATURDAY), {
            on: true,
            perDay: 15,
            left: { standard: 15, premium: 15, vip: 15 },
            capped: { gamma: { perDay: 1, perWeek: 3, today: 1, thisWeek: 1, left: 0 } },
            freePlays: {},
        });
    });

    // Monday 7 December 2026 at 12:00 Helsinki time, and `days` after it.
    const GAMMA_MONDAY = new Date("2026-12-07T10:00:00Z");
    const daysAfter = (days, from = GAMMA_MONDAY) => new Date(from.getTime() + days * 24 * 60 * 60 * 1000);

    test("one Gamma ticket a day: a second the same Helsinki day is refused, nothing taken; the next day it's fine", async () => {
        const { buyCard, weekendLimits } = require("../utils/scratch");
        const user = await member(1000);
        await setPools({ standard: 100, premium: 100, vip: 100 });
        await putAway(await flat(buyCard(user._id, "gamma", GAMMA_MONDAY)));
        // 23:59 the same day in Helsinki.
        const late = new Date("2026-12-07T21:59:00Z");
        await assert.rejects(buyCard(user._id, "gamma", late), (error) => {
            assert.equal(error.status, 403);
            assert.match(error.message, /today's 1 Gamma ticket\. Come back tomorrow \(2 left this week\)/);
            return true;
        });
        assert.equal((await walletOf(user)).pp, 1000 - 33);
        assert.equal(await ScratchCard.countDocuments({ user: user._id }), 1);
        assert.deepEqual((await weekendLimits(user._id, late)).capped.gamma, { perDay: 1, perWeek: 3, today: 1, thisWeek: 1, left: 0 });
        // A star ticket isn't held back.
        await putAway(await flat(buyCard(user._id, "standard", late)));
        // 00:00 the next day in Helsinki.
        const tuesday = new Date("2026-12-07T22:00:00Z");
        assert.deepEqual((await weekendLimits(user._id, tuesday)).capped.gamma, { perDay: 1, perWeek: 3, today: 0, thisWeek: 1, left: 1 });
        assert.equal((await flat(buyCard(user._id, "gamma", tuesday))).ticketType, "gamma");
    });

    test("three Gamma tickets a week, Monday to Sunday: a fourth is refused until the next Monday", async () => {
        const { buyCard, weekendLimits } = require("../utils/scratch");
        const user = await member(1000);
        await setPools({ standard: 100, premium: 100, vip: 100 });
        for (const day of [0, 2, 4]) await putAway(await flat(buyCard(user._id, "gamma", daysAfter(day))));
        // Sunday 23:59 in Helsinki.
        const sunday = new Date("2026-12-13T21:59:00Z");
        assert.deepEqual((await weekendLimits(user._id, sunday)).capped.gamma, { perDay: 1, perWeek: 3, today: 0, thisWeek: 3, left: 0 });
        await assert.rejects(buyCard(user._id, "gamma", sunday), (error) => {
            assert.equal(error.status, 403);
            assert.match(error.message, /this week's 3 Gamma tickets\. The week starts again on Monday/);
            return true;
        });
        // Monday 00:00 in Helsinki: a new week.
        const monday = new Date("2026-12-13T22:00:00Z");
        assert.deepEqual((await weekendLimits(user._id, monday)).capped.gamma, { perDay: 1, perWeek: 3, today: 0, thisWeek: 0, left: 1 });
        assert.equal((await flat(buyCard(user._id, "gamma", monday))).ticketType, "gamma");
    });

    test("deleting an account takes their name off every pool's Recent jackpots", async () => {
        const { forgetScratchPlayer } = require("../utils/scratch");
        const user = await member(100);
        const card = (await buy(user, "premium")).body;
        await rig(card, layoutWith({ stars: [0, 1, 2, 3, 4], golden: 9 }));
        await scratch(user, card, 9);
        await forgetScratchPlayer(user._id);
        const pools = await Jackpot.find().lean();
        assert.ok(pools.every((p) => p.recent.every((win) => String(win.user) !== String(user._id))));
    });

    test("past 50 cards a day (all tickets together), the Golden Ticket's chance halves for every 50 more; never in a Golden Rush", async () => {
        const { ordinaryGoldenOneIn, goldenOdds } = require("../utils/scratch");
        const { helsinkiDay } = require("../games/happyHours");
        const user = await member(0);
        // 08:00 in Helsinki: before any Golden Rush window (10:00 at the earliest).
        const morning = new Date("2026-07-01T05:00:00Z");
        assert.equal(goldenOdds(morning).rush, false);
        const bought = (n, ticketType = "standard") =>
            ScratchCard.insertMany(
                Array.from({ length: n }, () => ({ user: user._id, ticketType, layout: layoutWith({}), salt: "s", hash: crypto.randomUUID(), price: 10, status: "complete", boughtDay: helsinkiDay(morning) }))
            );

        assert.equal(await ordinaryGoldenOneIn(user._id, morning), 200);
        await bought(30);
        await bought(19, "premium");
        assert.equal(await ordinaryGoldenOneIn(user._id, morning), 200, "49 bought: the 50th is as good as the first");
        await bought(1, "vip");
        assert.equal(await ordinaryGoldenOneIn(user._id, morning), 400, "the 51st: half the chance");
        await bought(50);
        assert.equal(await ordinaryGoldenOneIn(user._id, morning), 800, "the 101st: half again");

        // The same day, in a Golden Rush window: nobody's made worse.
        let rush = null;
        for (let minute = 0; minute < 24 * 60 && !rush; minute++) {
            const at = new Date(morning.getTime() + minute * 60000);
            if (helsinkiDay(at) === helsinkiDay(morning) && goldenOdds(at).rush) rush = at;
        }
        assert.ok(rush, "a Golden Rush window that day");
        assert.equal(await ordinaryGoldenOneIn(user._id, rush), 200);
    });
});
