const crypto = require("crypto");
const CatflixFootball = require("../../models/catflixFootballModel");
const CatflixPet = require("../../models/catflixPetModel");
const CatflixPlayer = require("../../models/catflixPlayerModel");
const PetForm = require("../../models/petFormModel");
const Review = require("../../models/reviewModel");
const User = require("../../models/userModel");
const { WalletError, changeWallet, dailyPp, helsinkiDay } = require("../wallet");
const { noteFootballGoal, noteFootballWatching, noteFootballStreak } = require("../notify");
const { CatflixError, caughtUp } = require("./pets");
const { playerOf } = require("./shop");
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
// PP for every member watching the match then, in P-PP, whether they're
// watching or not, and adds to their one Football Mode notification
// (utils/notify.js noteFootballGoal). And playing does their cats good:
// happier every second they play, more confident every minute.
//
// Watching: whoever starts watching invites everyone else to come and
// watch too (noteFootballWatching), and 5 minutes of it a day, 3 days in a
// row, gets them a free booster pack, once a week (watchLook).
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

// What one goal pays a member: 1% of their daily PP for each of the
// `watching` members watching it (at least one), rounded up, in P-PP.
async function goalWorth(userId, watching = 1) {
    const { ppBoostOf } = require("../picker");
    const reviews = await Review.countDocuments({ user: userId });
    return Math.ceil(dailyPp(reviews) * (await ppBoostOf(userId)) * RULES.goalShare * Math.max(1, watching));
}

// Pays every member on the team that scored `goal` (an engine event), with
// `watching` members watching, and tells them. Never throws: one member's
// trouble doesn't stop the rest.
async function payGoal(match, goal, now, watching = 1) {
    const scorer = goal.a >= 0 ? match.cats[goal.a] : null;
    const team = match.cats.slice(goal.team * 5, goal.team * 5 + 5);
    for (const cat of team) {
        if (!cat.owner) continue;
        try {
            const amount = await goalWorth(cat.owner, watching);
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
// it; its goals pay for `watching` members watching. Resolves to the match
// as it is now, or null if another server saved it first.
async function advance(match, now, watching = 1) {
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
    if (goals.length) update.$push = { goals: { $each: goals.map((g) => ({ t: g.t, team: g.team, a: g.a, own: g.own, watching })) } };
    const saved = await CatflixFootball.updateOne({ _id: match._id, rev: match.rev }, update);
    if (saved.modifiedCount === 0) return null;
    const next = { ...match, ...set, goals: [...(match.goals ?? []), ...(update.$push?.goals.$each ?? [])] };
    await cheerCats(next, from, state.tick);
    for (const goal of goals) await payGoal(next, goal, now, watching);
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
// engine's state, when that state is from, and who's watching (`watching`,
// from watchersOf).
function matchView(match, viewerId, now, watching = watchersOf(match, null, now)) {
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
        // Who's watching now ({ name, me }), and what a goal pays now: goalShare for each of them.
        watching: watching.map((w) => ({ name: w.name, me: Boolean(viewerId && same(w.id, viewerId)) })),
        share: RULES.goalShare * Math.max(1, watching.length),
    };
}

// ---- watching ----
// Looks further apart than this: they'd stopped watching in between.
const GAP_MS = RULES.pauseMs;
// A look is written down at most this often (the page asks every 1.5 s).
const NOTE_MS = 5000;
const STREAK = RULES.watchStreak;
const DAY_MS = 24 * 60 * 60 * 1000;
const dayPlus = (day, n) => new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);
const daysFrom = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY_MS);
// The week `day` ("2026-12-29") is in, Monday to Sunday, by its Monday.
const weekOf = (day) => dayPlus(day, -((new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7));
// The first day from `from` on whose week has had no pack yet.
function openFrom(from, weeks) {
    let day = from;
    while (weeks.includes(weekOf(day))) day = dayPlus(weekOf(day), 7);
    return day;
}

// Everyone watching `match` now: who looked in the last pauseMs, and `me`
// ({ id, name }, the one looking now). [{ id, name }].
function watchersOf(match, me, now) {
    const seen = { ...(match.viewers ?? {}), ...(me ? { [me.id]: { at: now, name: me.name } } : {}) };
    return Object.entries(seen)
        .filter(([, v]) => v?.at && now - new Date(v.at) <= RULES.pauseMs)
        .map(([id, v]) => ({ id, name: v.name ?? "" }));
}

// Writes down that `me` is watching `match` (at most every few seconds).
async function noteViewer(match, me, now) {
    const was = match.viewers?.[me.id];
    if (was?.at && now - new Date(was.at) < NOTE_MS / 2) return;
    await CatflixFootball.updateOne({ _id: match._id }, { $set: { [`viewers.${me.id}`]: { at: now, name: me.name } } });
}

// Their watch streak, for the page: how long they've watched today (`ms`,
// of `need`), whether today counts yet (`today`), how many days in a row
// count towards this week's pack (`days`, of `of`), and whether a streak
// has already paid this week's (`weekDone`).
function streakView(watch, now) {
    const w = watch ?? {};
    const today = helsinkiDay(now);
    const need = STREAK.minutes * 60 * 1000;
    const weeks = w.weeks ?? [];
    const going = Boolean(w.last) && (w.last === today || w.last === dayPlus(today, -1));
    const from = going && w.from ? openFrom(w.from, weeks) : null;
    // The day a streak paid shows it done; the next one starts tomorrow.
    const days = w.paid === today ? STREAK.days : from && from <= w.last ? daysFrom(from, w.last) + 1 : 0;
    return { ms: Math.min(w.day === today ? (w.ms ?? 0) : 0, need), need, today: w.last === today, days, of: STREAK.days, weekDone: weeks.includes(weekOf(today)), pack: STREAK.pack };
}

// A look at Football Mode from `userId`: the time since their last look
// is watching (unless they'd stopped: more than GAP_MS between), and
// STREAK.minutes of it in a day makes the day count. STREAK.days days in a
// row that count, from a day whose week (Monday to Sunday) hasn't had one,
// get them a free STREAK.pack, and tell them; the next streak starts the
// day after. Resolves to { streak (streakView, `earned` if this look got
// the pack), fresh: true if they've only just started watching }.
async function watchLook(userId, now) {
    for (let attempt = 0; attempt < 4; attempt++) {
        const player = (await CatflixPlayer.findOne({ user: userId }).select("footballWatch").lean()) ?? (await playerOf(userId));
        const w = player.footballWatch ?? {};
        const at = w.at ? new Date(w.at).getTime() : null;
        const gap = at === null ? Infinity : now.getTime() - at;
        const fresh = gap > GAP_MS;
        if (!fresh && gap < NOTE_MS) return { streak: { ...streakView(w, now), earned: false }, fresh: false };
        const today = helsinkiDay(now);
        const next = { at: now, day: today, ms: (w.day === today ? (w.ms ?? 0) : 0) + (fresh ? 0 : gap), last: w.last ?? null, from: w.from ?? null, paid: w.paid ?? null, weeks: [...(w.weeks ?? [])] };
        let earned = false;
        if (next.ms >= STREAK.minutes * 60 * 1000 && w.last !== today) {
            // Today counts: on from yesterday's streak, or a new one.
            if (!(w.last === dayPlus(today, -1) && w.from)) next.from = today;
            next.last = today;
            const start = dayPlus(today, -(STREAK.days - 1));
            if (start >= next.from && !next.weeks.includes(weekOf(start))) {
                next.weeks = [...next.weeks, weekOf(start)].slice(-12);
                next.from = dayPlus(today, 1);
                next.paid = today;
                earned = true;
            }
        }
        const saved = await CatflixPlayer.updateOne(
            { user: userId, "footballWatch.at": w.at ?? null },
            { $set: { footballWatch: next }, ...(earned ? { $inc: { [`packs.${STREAK.pack}`]: 1 } } : {}) }
        );
        if (saved.modifiedCount === 0) continue; // another look of theirs got there first
        if (earned) {
            try {
                await noteFootballStreak(userId, STREAK.pack, now);
            } catch (error) {
                console.error("Football Mode couldn't tell them about their pack:", error.message);
            }
        }
        return { streak: { ...streakView(next, now), earned }, fresh };
    }
    return { streak: { ...streakView(null, now), earned: false }, fresh: false };
}

// A look at the match from a page with Football Mode open (`userId`, whose
// username is `name`): it plays on to now, and resolves to { match }
// (matchView) and { streak } (their watch streak: watchLook). Someone just
// starting to watch invites everyone else.
async function watch(userId, { name = "", now = new Date(), random = randomInt } = {}) {
    const me = { id: String(userId), name };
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
        const played = await advance(match, now, watchersOf(match, me, now).length);
        if (!played) continue;
        // Both at once: one wait for the database fewer on every look.
        const [, { streak, fresh }] = await Promise.all([noteViewer(played, me, now), watchLook(userId, now)]);
        const watching = watchersOf(played, me, now);
        if (fresh) {
            try {
                await noteFootballWatching(userId, watching.filter((w) => w.id !== me.id).map((w) => w.id), now);
            } catch (error) {
                console.error("Football Mode couldn't invite anyone to watch:", error.message);
            }
        }
        return { match: matchView(played, userId, now, watching), streak };
    }
    throw new CatflixError("Football Mode is busy. Try again in a moment.", 409);
}

module.exports = { watch, goalWorth, payGoal, cheerCats, matchView, watchLook, streakView, weekOf, LIVE };
