const crypto = require("crypto");
const CatflixFootball = require("../../models/catflixFootballModel");
const CatflixPet = require("../../models/catflixPetModel");
const PetForm = require("../../models/petFormModel");
const Review = require("../../models/reviewModel");
const User = require("../../models/userModel");
const { WalletError, changeWallet, dailyPp } = require("../wallet");
const { noteFootballGoal } = require("../notify");
const { CatflixError, caughtUp } = require("./pets");
const { houseSkins } = require("./kittyRace");
const engine = require("../../public/pet-forge/football-engine.js");
const { CATFLIX } = require("../../../shared/catflix/rules.js");

// Football Mode (shared/catflix/rules.js football): one match at a time,
// five cats a side, members' own cats (and house cats, while there aren't
// ten). The match is played here, by football-engine.js, and only while
// someone's watching: each page with the tab open asks for it every
// second or two (GET /api/catflix/football), and every look plays it on
// to the present. When nobody's looked for `pauseMs`, it stands still.
// Every page carries on from the state it's sent, with the same engine,
// so everyone watching sees the same match.
//
// Each goal pays every member on the team that scored 1% of their daily
// PP, in P-PP, whether they're watching or not, and adds to their one
// Football Mode notification (utils/notify.js noteFootballGoal). And
// playing does their cats good: happier every second they play, more
// confident every minute.
//
// Two servers could look at once: every save says which `rev` it played
// on, and only one save can win it, so no tick is played (or goal paid)
// twice. The loser looks again.

const RULES = CATFLIX.football;
const LIVE = "live";
// The most one look plays (a server that was busy, say): 20 s.
const MOST_TICKS = engine.sec(20);
// Looks closer together than this only say someone's still watching.
const LEAST_TICKS = engine.sec(0.4);
const STYLES = Object.keys(CATFLIX.roomStyles);
const SOCCER = Object.keys(CATFLIX.soccerSpells);
const same = (a, b) => String(a) === String(b);
const randomInt = (n) => crypto.randomInt(n);

function shuffled(list, random) {
    const out = [...list];
    for (let i = out.length - 1; i > 0; i--) {
        const j = random(i + 1);
        [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
}

// A member's cat's spell: the Soccer Spell it wears, or its room's.
const spellOf = (pet) => (SOCCER.includes(pet.soccerSpell) ? pet.soccerSpell : STYLES.includes(pet.roomStyle) ? pet.roomStyle : "cozy");

// The ten cats for a new match: members' cats with some happiness left (as
// Explore has them), picked at random, each with the Soccer Spell it wears
// or else its room's spell; then house cats to make ten, each with a Soccer
// Spell picked at random (never a room's).
async function pickCats(now, random) {
    const sample = await CatflixPet.aggregate([{ $match: { "meters.happiness": { $gt: 0 } } }, { $sample: { size: 20 } }]);
    const pets = sample
        .map((pet) => ({ ...pet, ...(caughtUp(pet, now) ?? {}) }))
        .filter((pet) => pet.meters.happiness > 0)
        .slice(0, 10);
    const owners = await User.find({ _id: { $in: pets.map((pet) => pet.owner) } }).select("username").lean();
    const nameOf = new Map(owners.map((owner) => [String(owner._id), owner.username]));
    const cats = pets
        .filter((pet) => nameOf.has(String(pet.owner)))
        .map((pet) => ({ pet: pet._id, owner: pet.owner, username: nameOf.get(String(pet.owner)), name: pet.name, skinId: pet.skinId, style: spellOf(pet) }));
    const missing = 10 - cats.length;
    if (missing > 0) {
        const forms = await PetForm.find().select("_id baseFormId").lean();
        const names = shuffled(CATFLIX.kittyRace.houseCats.filter((name) => !cats.some((cat) => cat.name === name)), random);
        const skins = houseSkins(forms, cats.map((cat) => cat.skinId), missing, random);
        for (let i = 0; i < missing; i++) cats.push({ pet: null, owner: null, username: null, name: names[i % names.length] ?? "House cat", skinId: skins[i], style: SOCCER[random(SOCCER.length)] });
    }
    return shuffled(cats, random);
}

// A new match, the live one. Resolves to it, or null if another server
// started one first.
async function startMatch(now, random) {
    const cats = await pickCats(now, random);
    const seed = random(2 ** 31);
    const maps = Object.keys(engine.MAPS);
    const map = maps[random(maps.length)];
    const state = engine.newMatch({ seed, map, styles: cats.map((cat) => cat.style) });
    try {
        const doc = await CatflixFootball.create({ slot: LIVE, seed, map, cats, state, clockAt: now, viewedAt: now });
        // The matches before it aren't needed any more.
        await CatflixFootball.deleteMany({ slot: { $exists: false }, updatedAt: { $lt: new Date(+now - 24 * 60 * 60 * 1000) } });
        return doc.toObject();
    } catch (error) {
        if (error.code === 11000) return null;
        throw error;
    }
}

// What one goal pays a member: 1% of their daily PP, rounded up, in P-PP.
async function goalWorth(userId) {
    const { ppBoostOf } = require("../picker");
    const reviews = await Review.countDocuments({ user: userId });
    return Math.ceil(dailyPp(reviews) * (await ppBoostOf(userId)) * RULES.goalShare);
}

// Pays every member on the team that scored `goal` (an engine event), and
// tells them. Never throws: one member's trouble doesn't stop the rest.
async function payGoal(match, goal, now) {
    const scorer = goal.a >= 0 ? match.cats[goal.a] : null;
    const team = match.cats.slice(goal.team * 5, goal.team * 5 + 5);
    for (const cat of team) {
        if (!cat.owner) continue;
        try {
            const amount = await goalWorth(cat.owner);
            if (amount > 0) {
                await changeWallet(cat.owner, () => ({ ppp: amount }), { reason: "catflixGoal", catflix: match._id });
                await CatflixFootball.updateOne({ _id: match._id }, { $inc: { [`paid.${cat.owner}`]: amount } });
            }
            await noteFootballGoal(cat.owner, {
                pet: { _id: cat.pet, name: cat.name, skinId: cat.skinId },
                amount,
                match: match._id,
                map: engine.MAPS[match.map]?.name ?? "Stadium",
                score: goal.score,
                team: goal.team,
                scorer: scorer ? scorer.name : null,
                own: Boolean(goal.own),
                now,
            });
        } catch (error) {
            if (!(error instanceof WalletError)) console.error("Football Mode couldn't pay for a goal:", error.message);
        }
    }
}

// Playing does a cat good: every member's cat in `match` gets
// `happinessPerSecond` for each second of the match from tick `from` to
// tick `to`, and `confidencePerMinute` for each minute (whole seconds and
// minutes of the match clock, so none is counted twice), up to the most a
// meter holds. House cats have no pet to be happier. Never throws.
async function cheerCats(match, from, to) {
    const per = (s) => Math.floor(to / (s * engine.TICK_HZ)) - Math.floor(from / (s * engine.TICK_HZ));
    const happiness = per(1) * RULES.happinessPerSecond;
    const confidence = per(60) * RULES.confidencePerMinute;
    const pets = match.cats.filter((cat) => cat.pet).map((cat) => cat.pet);
    if ((happiness <= 0 && confidence <= 0) || pets.length === 0) return;
    const up = (meter, by) => ({ $min: [CATFLIX.meterMax, { $add: [{ $ifNull: [`$meters.${meter}`, 0] }, by] }] });
    try {
        await CatflixPet.updateMany({ _id: { $in: pets } }, [{ $set: { "meters.happiness": up("happiness", happiness), "meters.confidence": up("confidence", confidence) } }], { updatePipeline: true });
    } catch (error) {
        console.error("Football Mode couldn't cheer its cats up:", error.message);
    }
}

// Plays `match` on to `now`, if someone was watching up to now, and saves
// it. Resolves to the match as it is now, or null if another server saved
// it first.
async function advance(match, now) {
    const t = now.getTime();
    const watched = t - match.viewedAt.getTime() <= RULES.pauseMs;
    // Nobody watching for a while: the match stood still all that time.
    const clockAt = watched ? match.clockAt.getTime() : t;
    const ticks = match.status === "playing" ? Math.min(MOST_TICKS, Math.floor((t - clockAt) / engine.TICK_MS)) : 0;
    if (ticks < LEAST_TICKS) {
        if (watched && t - match.viewedAt.getTime() < 1000) return match;
        const saved = await CatflixFootball.updateOne({ _id: match._id, rev: match.rev }, { $set: { viewedAt: now, clockAt: new Date(clockAt), rev: match.rev + 1 } });
        if (saved.modifiedCount === 0) return null;
        return { ...match, viewedAt: now, clockAt: new Date(clockAt), rev: match.rev + 1 };
    }
    const state = match.state;
    const from = state.tick;
    const events = engine.play(state, ticks);
    const played = ticks >= MOST_TICKS ? t : clockAt + ticks * engine.TICK_MS;
    const goals = events.filter((e) => e.k === "goal");
    const over = state.phase === "over";
    const set = { state, clockAt: new Date(played), viewedAt: now, rev: match.rev + 1, score: state.score, ...(over ? { status: "over", endedAt: now } : {}) };
    const update = { $set: set };
    if (goals.length) update.$push = { goals: { $each: goals.map((g) => ({ t: g.t, team: g.team, a: g.a, own: g.own })) } };
    const saved = await CatflixFootball.updateOne({ _id: match._id, rev: match.rev }, update);
    if (saved.modifiedCount === 0) return null;
    const next = { ...match, ...set, goals: [...(match.goals ?? []), ...(update.$push?.goals.$each ?? [])] };
    await cheerCats(next, from, state.tick);
    for (const goal of goals) await payGoal(next, goal, now);
    if (goals.length) next.paid = (await CatflixFootball.findById(match._id).select("paid").lean())?.paid ?? next.paid;
    return next;
}

// Over and its score shown long enough, or left unwatched too long: time
// for a new one.
function done(match, now) {
    if (match.status === "over") return now - match.endedAt >= RULES.resultMs;
    return now - match.viewedAt >= RULES.staleMs;
}

// The match for a page: its cats (whose they are, and which is yours), the
// engine's state, and when that state is from.
function matchView(match, viewerId, now) {
    const paid = match.paid instanceof Map ? Object.fromEntries(match.paid) : (match.paid ?? {});
    return {
        id: String(match._id),
        map: match.map,
        status: match.status,
        cats: match.cats.map((cat, i) => ({
            i,
            name: cat.name,
            skinId: cat.skinId,
            style: cat.style,
            owner: cat.owner ? { _id: String(cat.owner), username: cat.username } : null,
            mine: Boolean(viewerId && cat.owner && same(cat.owner, viewerId)),
        })),
        state: match.state,
        goals: match.goals ?? [],
        clockAt: match.clockAt.getTime(),
        now: now.getTime(),
        // The next match starts in this many ms (once this one's over).
        nextIn: match.status === "over" ? Math.max(0, match.endedAt.getTime() + RULES.resultMs - now.getTime()) : null,
        // What this match has paid the one looking.
        earned: viewerId ? (paid[String(viewerId)] ?? 0) : 0,
        goalShare: RULES.goalShare,
    };
}

// A look at the match from a page with Football Mode open: it plays on to
// now, and resolves to { match } (matchView).
async function watch(userId, { now = new Date(), random = randomInt } = {}) {
    for (let attempt = 0; attempt < 6; attempt++) {
        let match = await CatflixFootball.findOne({ slot: LIVE }).lean();
        if (match && done(match, now)) {
            await CatflixFootball.updateOne({ _id: match._id, slot: LIVE }, { $unset: { slot: 1 } });
            match = null;
        }
        if (!match) {
            match = await startMatch(now, random);
            if (!match) continue;
        }
        const played = await advance(match, now);
        if (played) return { match: matchView(played, userId, now) };
    }
    throw new CatflixError("Football Mode is busy. Try again in a moment.", 409);
}

module.exports = { watch, goalWorth, payGoal, cheerCats, matchView, LIVE };
