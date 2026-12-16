const FilmLog = require("../models/filmLogModel");
const Review = require("../models/reviewModel");
const User = require("../models/userModel");
const PickerRanking = require("../models/pickerRankingModel");
const Follow = require("../models/followModel");
const engine = require("../../shared/picker/engine.js");
const { PICKER, agreement, filmsInMode, isMode, minStarsOf, rankedPairs, sharedOrders } = require("../../shared/picker/rules.js");
const { mcuMap } = require("./pickerMcu");
const { MEMBER_FIELDS, userSummary } = require("./serialize");
const { areFriends } = require("./follows");

// Favourite Film Picker (shared/picker/engine.js): a member ranks the films
// they've rated or reviewed, two at a time. The server keeps the ranking
// and asks every question, so a finished Rank All is a real one: with 100
// films or more in it, it doubles their daily PP and PP cap
// (utils/wallet.js ppBoostOf).

class PickerError extends Error {
    constructor(message, status = 400, code = null) {
        super(message);
        this.status = status;
        this.code = code;
    }
}

const STALE = () => new PickerError("Your ranking changed in another tab. Here's where it is now.", 409, "STALE");

// The films a member can rank: every film they've watched and rated, and
// every film they've reviewed (a review can have no stars), by TMDB id.
async function filmsOf(userId) {
    const [logs, reviews] = await Promise.all([
        FilmLog.find({ user: userId, status: "completed", rating: { $ne: null } })
            .select("tmdbId title year posterPath rating")
            .lean(),
        Review.find({ user: userId }).select("tmdbId filmTitle filmYear posterPath rating").lean(),
    ]);
    const films = new Map();
    for (const r of reviews) {
        films.set(r.tmdbId, { tmdbId: r.tmdbId, title: r.filmTitle, year: r.filmYear ?? null, posterPath: r.posterPath ?? null, rating: r.rating ?? null, reviewed: true });
    }
    for (const log of logs) {
        const film = films.get(log.tmdbId);
        films.set(log.tmdbId, {
            tmdbId: log.tmdbId,
            title: log.title,
            year: log.year ?? film?.year ?? null,
            posterPath: log.posterPath ?? film?.posterPath ?? null,
            rating: log.rating,
            reviewed: Boolean(film),
        });
    }
    return [...films.values()].sort((a, b) => a.tmdbId - b.tmdbId);
}

// The TMDB ids of the films each of `userIds` can rank (filmsOf's films),
// in two queries for them all: a Map of id string to a Set.
async function filmIdsOf(userIds) {
    const [logs, reviews] = await Promise.all([
        FilmLog.find({ user: { $in: userIds }, status: "completed", rating: { $ne: null } }).select("user tmdbId").lean(),
        Review.find({ user: { $in: userIds } }).select("user tmdbId").lean(),
    ]);
    const sets = new Map(userIds.map((id) => [String(id), new Set()]));
    for (const row of [...logs, ...reviews]) sets.get(String(row.user))?.add(row.tmdbId);
    return sets;
}

const idsOf = (films) => films.map((film) => film.tmdbId);
// `mcu`: the MCU list (utils/pickerMcu.js mcuMap), for its phase tags.
const filmView = (film, mcu) => ({ ...film, phase: mcu.get(film.tmdbId) ?? null });

// Their rankings as saved, or fresh ones (rev 0, not saved yet). Each mode
// is a ranking of its own: `states` { all, top, mcu }, as engine.js keeps
// them. `finished` { all, mcu }: the order of their last finished Rank All
// and Rank MCU. Compare and friends' notifications go by it, so a ranking
// being done again (Rank Again), or with a new film to place, still counts
// as it was until it's finished again.
async function rankingOf(userId) {
    const doc = await PickerRanking.findOne({ user: userId }).lean();
    return (
        doc ?? { user: userId, states: {}, finished: {}, minStars: PICKER.defaultMinStars, rev: 0, allDoneAt: null, allDoneFilms: 0, mcuDoneAt: null }
    );
}
const stateOf = (doc, mode) => doc.states?.[mode] ?? engine.fresh();

// Saves `set` over the ranking at `doc.rev`. Someone else saved first (a
// second tab): STALE.
async function save(doc, set) {
    try {
        const result = await PickerRanking.updateOne(
            { user: doc.user, rev: doc.rev },
            { $set: { ...set, rev: doc.rev + 1 } },
            { upsert: true }
        );
        if (!result.matchedCount && !result.upsertedCount) throw STALE();
    } catch (error) {
        if (error?.code === 11000) throw STALE();
        throw error;
    }
    Object.assign(doc, set, { rev: doc.rev + 1 });
}

// Runs `work` (which loads the ranking and saves it) again if another save
// got in first. Opening a mode does it twice at once now and then (a
// double click, or React running a page's loading twice while developing),
// and the loser shouldn't be told about "another tab": it just goes again.
async function retrying(work) {
    for (let tries = 1; ; tries++) {
        try {
            return await work();
        } catch (error) {
            if (error?.code !== "STALE" || tries >= 4) throw error;
        }
    }
}

// A mode's ranking with `S` in it, to save.
const withState = (doc, mode, S) => ({ states: { ...(doc.states ?? {}), [mode]: S } });

// What finishing Rank All or Rank MCU now changes: its order in
// `finished`, and when (Rank All's size counts for the bonus). Rank Top
// Movies never counts. `tell`: their friends hear it (utils/notify.js
// notePickerDone), on the first finish and on one after Rank Again, but
// not for a new film slotted into a finished ranking.
function finishing(doc, S, films, mode, mcu) {
    const none = { set: {}, tell: false };
    if (mode === "top") return none;
    const pool = idsOf(filmsInMode(films, mode, null, mcu));
    if (!engine.isDone(S, pool)) return none;
    const order = engine.placedIn(S, pool);
    const before = doc.finished?.[mode];
    const changed = !before || before.length !== order.length || before.some((id, i) => id !== order[i]);
    if (!changed && !S.again) return none;
    const tell = !before || Boolean(S.again);
    delete S.again;
    const set = { finished: { ...(doc.finished ?? {}), [mode]: order } };
    if (mode === "all") {
        set.allDoneAt = new Date();
        set.allDoneFilms = Math.max(doc.allDoneFilms ?? 0, order.length);
    } else {
        set.mcuDoneAt = new Date();
    }
    return { set, tell };
}

// Tells their friends they finished `mode`, after the save that won (a
// second tab's can't). A notification that fails mustn't undo the pick.
async function tellFriends(userId, mode, films) {
    try {
        await require("./notify").notePickerDone(userId, mode, films);
    } catch (error) {
        console.error("Favourite Film Picker notification failed:", error.message);
    }
}

const hasBonus = (doc) => (doc?.allDoneFilms ?? 0) >= PICKER.bonusMinFilms;
const canCompare = (doc) => Boolean(doc?.allDoneAt || doc?.mcuDoneAt);

function bonusView(doc, films) {
    return {
        need: PICKER.bonusMinFilms,
        times: PICKER.bonusTimes,
        films: films.length,
        allDone: Boolean(doc.allDoneAt),
        allDoneFilms: doc.allDoneFilms ?? 0,
        active: hasBonus(doc),
    };
}

// The landing page: how many films each mode has, how far they've got,
// the bonus, and whether Compare is open. `stars`: how many films have each
// rating or more, for Rank Top Movies' minimum. Each mode's progress:
// { films, placed, done, again (being done again), finished (Rank All and
// Rank MCU: finished before) }.
async function summaryOf(userId) {
    const [doc, films, mcu] = await Promise.all([rankingOf(userId), filmsOf(userId), mcuMap()]);
    const progress = (mode, pool) => {
        const S = stateOf(doc, mode);
        const done = engine.isDone(S, pool);
        return { films: pool.length, placed: engine.placedIn(S, pool).length, done, again: Boolean(S.again), finished: mode === "top" ? done : Boolean(doc.finished?.[mode]) };
    };
    const stars = {};
    for (let s = 0.5; s <= 5; s += 0.5) stars[s] = films.filter((film) => film.rating != null && film.rating >= s).length;
    return {
        films: films.length,
        stars,
        minStars: doc.minStars ?? PICKER.defaultMinStars,
        answered: PICKER.modes.reduce((sum, mode) => sum + stateOf(doc, mode).answered, 0),
        progress: {
            all: progress("all", idsOf(films)),
            top: progress("top", idsOf(filmsInMode(films, "top", doc.minStars))),
            mcu: progress("mcu", idsOf(filmsInMode(films, "mcu", null, mcu))),
        },
        mcuDone: Boolean(doc.mcuDoneAt),
        bonus: bonusView(doc, films),
        canCompare: canCompare(doc),
    };
}

// The play page: the films in play, their ranking so far, the films still
// to place, the question, and the profile's favourites (for "Update
// favourite films"). `again`: being done again with Rank Again.
async function playView(userId, doc, films, mcu, mode, minStars, extra = {}) {
    const S = stateOf(doc, mode);
    const inPlay = filmsInMode(films, mode, minStars, mcu);
    const pool = idsOf(inPlay);
    const ranking = engine.placedIn(S, pool);
    const pair = engine.currentPair(S);
    const user = await User.findById(userId).select("favouriteFilms").lean();
    return {
        mode,
        minStars,
        rev: doc.rev,
        films: inPlay.map((film) => filmView(film, mcu)),
        ranking,
        unplaced: engine.unplacedIn(S, pool),
        question: pair.length
            ? {
                  pair,
                  insert: S.ins ? { id: S.ins.id, vsPlace: ranking.indexOf(S.ins.vs) + 1 } : null,
                  place: ranking.length + 1,
                  toGo: engine.picksToGo(S, pool),
              }
            : null,
        answered: S.answered,
        undo: S.undo.length,
        done: engine.isDone(S, pool),
        again: Boolean(S.again),
        favourites: user?.favouriteFilms ?? [],
        bonus: bonusView(doc, films),
        canCompare: canCompare(doc),
        ...extra,
    };
}

function scopeOf(mode, minStars) {
    if (!isMode(mode)) throw new PickerError("Pick Rank All, Rank Top Movies or Rank MCU.");
    return { mode, minStars: mode === "top" ? minStarsOf(minStars) : PICKER.defaultMinStars };
}

// Saves a mode's ranking after a change, finishing it if it now is, and
// tells their friends if that's news. Resolves to `finishing`'s set.
async function commit(userId, doc, films, mcu, scope, S, extra = {}) {
    const { set, tell } = finishing(doc, S, films, scope.mode, mcu);
    await save(doc, { ...withState(doc, scope.mode, S), ...extra, ...set });
    if (tell) await tellFriends(userId, scope.mode, set.finished[scope.mode].length);
    return set;
}

// Opens a mode: works out the question, and saves it.
function open(userId, body = {}) {
    const scope = scopeOf(body.mode, body.minStars);
    return retrying(() => opening(userId, scope));
}
async function opening(userId, scope) {
    const [doc, films, mcu] = await Promise.all([rankingOf(userId), filmsOf(userId), mcuMap()]);
    const S = stateOf(doc, scope.mode);
    const topChanged = scope.mode === "top" && doc.minStars !== scope.minStars;
    if (topChanged) {
        // Other films are in play: drop the question, and the undo too.
        S.duel = S.ins = null;
        S.undo = [];
    }
    const pool = idsOf(filmsInMode(films, scope.mode, scope.minStars, mcu));
    engine.settle(S, pool);
    engine.advance(S, pool);
    await commit(userId, doc, films, mcu, scope, S, topChanged ? { minStars: scope.minStars } : {});
    return playView(userId, doc, films, mcu, scope.mode, scope.minStars);
}

// Loads a mode's ranking for a pick or an undo. The page must be on the
// ranking as it is (else STALE).
async function loadFor(userId, body) {
    const scope = scopeOf(body.mode, body.minStars);
    const [doc, films, mcu] = await Promise.all([rankingOf(userId), filmsOf(userId), mcuMap()]);
    const stale = !doc.states?.[scope.mode] || (scope.mode === "top" && doc.minStars !== scope.minStars) || (body.rev != null && Number(body.rev) !== doc.rev);
    if (stale) throw STALE();
    return { scope, doc, films, mcu, S: doc.states[scope.mode], pool: idsOf(filmsInMode(films, scope.mode, scope.minStars, mcu)) };
}

// They picked `winner` from `pair` (the two films they were shown).
async function pick(userId, body = {}) {
    const { scope, doc, films, mcu, S, pool } = await loadFor(userId, body);
    const shown = engine.currentPair(S);
    engine.settle(S, pool);
    const now = engine.currentPair(S);
    const pair = Array.isArray(body.pair) ? body.pair.map(Number) : [];
    const winner = Number(body.winner);
    if (!now.length || now.length !== shown.length || pair.length !== 2 || !now.every((id) => pair.includes(id))) throw STALE();
    if (!now.includes(winner)) throw new PickerError("That film isn't one of the two being shown.");

    const hadBonus = hasBonus(doc);
    const result = engine.answer(S, pool, winner);
    const set = await commit(userId, doc, films, mcu, scope, S);
    return playView(userId, doc, films, mcu, scope.mode, scope.minStars, {
        result: {
            ...result,
            finished: set.allDoneAt ? "all" : set.mcuDoneAt ? "mcu" : null,
            bonusNow: !hadBonus && hasBonus(doc),
        },
    });
}

// They dragged film `id` to place `to` (0 is #1) in the ranking, to fix
// a slip. A finished Rank All or Rank MCU keeps its new order (Compare goes
// by it), without telling their friends again.
async function moveFilm(userId, body = {}) {
    const { scope, doc, films, mcu, S, pool } = await loadFor(userId, body);
    const id = Number(body.id);
    const to = Number(body.to);
    if (!Number.isInteger(to) || !engine.placedIn(S, pool).includes(id)) throw new PickerError("That film isn't in your ranking.");
    const moved = engine.move(S, pool, id, to);
    if (moved) {
        engine.settle(S, pool);
        engine.advance(S, pool);
        await commit(userId, doc, films, mcu, scope, S);
    }
    const view = await playView(userId, doc, films, mcu, scope.mode, scope.minStars);
    return { ...view, result: { moved: { id, at: view.ranking.indexOf(id) + 1 } } };
}

// Takes back their last pick.
async function undo(userId, body = {}) {
    const { scope, doc, films, mcu, S, pool } = await loadFor(userId, body);
    if (!engine.undo(S)) throw new PickerError("There's nothing to undo.");
    engine.settle(S, pool);
    engine.advance(S, pool);
    await save(doc, withState(doc, scope.mode, S));
    return playView(userId, doc, films, mcu, scope.mode, scope.minStars);
}

// Rank Again: starts one mode's ranking over from the first pick, whether
// anything changed or not. Their last finished order still counts (Compare,
// friends, the bonus) until the new one is finished and takes its place.
function rankAgain(userId, body = {}) {
    const scope = scopeOf(body.mode, body.minStars);
    return retrying(() => startingAgain(userId, scope));
}
async function startingAgain(userId, scope) {
    const [doc, films, mcu] = await Promise.all([rankingOf(userId), filmsOf(userId), mcuMap()]);
    const S = { ...engine.fresh(), again: true };
    engine.advance(S, idsOf(filmsInMode(films, scope.mode, scope.minStars, mcu)));
    await save(doc, { ...withState(doc, scope.mode, S), ...(scope.mode === "top" && { minStars: scope.minStars }) });
    return playView(userId, doc, films, mcu, scope.mode, scope.minStars);
}

// Clears every ranking. Rank All and Rank MCU are no longer finished, so
// the bonus and Compare go until they finish again.
async function reset(userId) {
    await retrying(async () => save(await rankingOf(userId), { states: {}, finished: {}, allDoneAt: null, allDoneFilms: 0, mcuDoneAt: null }));
    return summaryOf(userId);
}

// ---------- Compare ----------

// Whether `viewerId` may see `owner`'s ranking: their profile's privacy
// (public, friends, private).
async function canSee(owner, viewerId) {
    if (String(owner._id) === String(viewerId)) return true;
    const privacy = owner.privacy ?? "public";
    if (privacy === "public") return true;
    return privacy === "friends" && (await areFriends(owner._id, viewerId));
}

// Their last finished Rank All or Rank MCU (`scope`), in order, without
// films no longer among their films.
const rankedOf = (doc, films, scope) => {
    const have = new Set(idsOf(films));
    return (doc?.finished?.[scope] ?? []).filter((id) => have.has(id));
};

// Which rankings two members can compare: the ones both have finished
// ("all" for Rank All, "mcu" for Rank MCU). A ranking stays hidden from a
// member who hasn't finished the same one.
const sharedScopes = (a, b) => [...(a?.allDoneAt && b?.allDoneAt ? ["all"] : []), ...(a?.mcuDoneAt && b?.mcuDoneAt ? ["mcu"] : [])];

// Everyone else whose Rank All or Rank MCU they can compare with theirs:
// { doc (theirs), seen: [{ other (the ranking), owner (its member), scopes
// (the rankings both finished) }] }. A member with a private profile, or a
// friends-only one who isn't their friend, isn't among them.
async function othersToCompare(userId) {
    const doc = await rankingOf(userId);
    if (!canCompare(doc)) throw new PickerError("Finish Rank All or Rank MCU to compare rankings.", 403);
    const others = await PickerRanking.find({ user: { $ne: userId }, $or: [{ allDoneAt: { $ne: null } }, { mcuDoneAt: { $ne: null } }] })
        .select("user finished allDoneAt mcuDoneAt")
        .populate("user", MEMBER_FIELDS)
        .lean();
    const friends = new Set(
        (await Follow.find({ follower: userId }).select("following").lean()).map((row) => String(row.following))
    );
    const followers = new Set(
        (await Follow.find({ following: userId }).select("follower").lean()).map((row) => String(row.follower))
    );
    const seen = [];
    for (const other of others) {
        const owner = other.user;
        if (!owner) continue;
        const privacy = owner.privacy ?? "public";
        const friend = friends.has(String(owner._id)) && followers.has(String(owner._id));
        if (privacy === "private" || (privacy === "friends" && !friend)) continue;
        const scopes = sharedScopes(doc, other);
        if (scopes.length) seen.push({ other, owner, scopes });
    }
    return { doc, seen };
}

// The members they can compare with: everyone else who finished the same
// ranking as them (Rank All or Rank MCU) and lets them see it, most films
// in common first. `scopes`: the rankings both have finished; `agreement`:
// { all, mcu }, how alike the two rankings are for each of them (as
// compare() works it out, null for one they can't compare or with fewer
// than 2 films in common).
async function comparable(userId) {
    const { doc, seen } = await othersToCompare(userId);
    const [myFilms, mcu] = await Promise.all([filmsOf(userId), mcuMap()]);
    const mine = { all: rankedOf(doc, myFilms, "all"), mcu: rankedOf(doc, myFilms, "mcu") };
    const theirFilms = await filmIdsOf(seen.map(({ owner }) => owner._id));
    const rows = seen.map(({ other, owner, scopes }) => {
        const have = theirFilms.get(String(owner._id)) ?? new Set();
        const both = (scope) => {
            if (!scopes.includes(scope)) return { shared: 0, agreement: null };
            const theirs = (other.finished?.[scope] ?? []).filter((id) => have.has(id));
            const [a, b] = sharedOrders(mine[scope], theirs, (id) => scope === "all" || mcu.has(id));
            return { shared: a.length, agreement: agreement(a, b) };
        };
        const all = both("all");
        const mcuBoth = both("mcu");
        return {
            user: userSummary(owner),
            // Films in common in the first ranking both finished.
            shared: scopes[0] === "mcu" ? mcuBoth.shared : all.shared,
            sharedMcu: mcuBoth.shared,
            scopes,
            agreement: { all: all.agreement, mcu: mcuBoth.agreement },
        };
    });
    return rows.sort((a, b) => b.shared - a.shared || a.user.username.localeCompare(b.user.username));
}

// Their ranking next to another member's, over the films both have
// ranked (`scope` "mcu": the MCU's only), with how alike they are. Both
// must have finished that ranking.
async function compare(userId, otherId, scope = "all") {
    const [doc, otherDoc, owner] = await Promise.all([
        rankingOf(userId),
        PickerRanking.findOne({ user: otherId }).lean(),
        User.findById(otherId).select(MEMBER_FIELDS).lean(),
    ]);
    if (!canCompare(doc)) throw new PickerError("Finish Rank All or Rank MCU to compare rankings.", 403);
    if (!owner || !canCompare(otherDoc) || !(await canSee(owner, userId))) throw new PickerError("That member has no ranking to compare.", 404);
    const scopes = sharedScopes(doc, otherDoc);
    if (!scopes.includes(scope === "mcu" ? "mcu" : "all")) {
        throw new PickerError(scope === "mcu" ? "You both need to finish Rank MCU to compare it." : "You both need to finish Rank All to compare it.", 403);
    }
    const [myFilms, theirFilms, me, mcu] = await Promise.all([filmsOf(userId), filmsOf(otherId), User.findById(userId).select(MEMBER_FIELDS).lean(), mcuMap()]);

    const mcuOnly = scope === "mcu";
    const theirRanked = rankedOf(otherDoc, theirFilms, mcuOnly ? "mcu" : "all");
    const theirSet = new Set(theirRanked);
    const keep = (id) => theirSet.has(id) && (!mcuOnly || mcu.has(id));
    const mine = rankedOf(doc, myFilms, mcuOnly ? "mcu" : "all").filter(keep);
    const sharedSet = new Set(mine);
    const theirs = theirRanked.filter((id) => sharedSet.has(id));
    const byId = new Map([...theirFilms, ...myFilms].map((film) => [film.tmdbId, film]));

    return {
        scope: mcuOnly ? "mcu" : "all",
        scopes,
        me: userSummary(me),
        them: userSummary(owner),
        films: mine.map((id) => {
            const film = byId.get(id);
            return { tmdbId: id, title: film.title, year: film.year, posterPath: film.posterPath, phase: mcu.get(id) ?? null };
        }),
        mine,
        theirs,
        agreement: agreement(mine, theirs),
    };
}

// Every two members whose `scope` ranking ("all": Rank All, "mcu": Rank
// MCU) they can see, themselves among them: { scope, users, pairs: [{ a,
// b (ids), agreement, shared }] }, most alike first. Each over the films
// both still have (Rank MCU's: the MCU's only). Empty when they haven't
// finished that ranking themselves.
async function comparePairs(userId, scope = "all") {
    const key = scope === "mcu" ? "mcu" : "all";
    const { doc, seen } = await othersToCompare(userId);
    if (!(key === "mcu" ? doc.mcuDoneAt : doc.allDoneAt)) return { scope: key, users: [], pairs: [] };
    const inScope = seen.filter(({ scopes }) => scopes.includes(key));
    const [myFilms, mcu, me, theirFilms] = await Promise.all([
        filmsOf(userId),
        mcuMap(),
        User.findById(userId).select(MEMBER_FIELDS).lean(),
        filmIdsOf(inScope.map(({ owner }) => owner._id)),
    ]);
    const keep = (id) => key === "all" || mcu.has(id);
    const rankings = [
        { id: String(userId), order: rankedOf(doc, myFilms, key).filter(keep) },
        ...inScope.map(({ other, owner }) => {
            const have = theirFilms.get(String(owner._id)) ?? new Set();
            return { id: String(owner._id), order: (other.finished?.[key] ?? []).filter((id) => have.has(id) && keep(id)) };
        }),
    ];
    return { scope: key, users: [userSummary(me), ...inScope.map(({ owner }) => userSummary(owner))], pairs: rankedPairs(rankings) };
}

// Two other members' rankings side by side (`aId` and `bId`), like
// compare() (`me` is a, `them` is b). They must have finished `scope`
// themselves, and both members too, with rankings they can see.
async function compareOthers(userId, aId, bId, scope = "all") {
    const key = scope === "mcu" ? "mcu" : "all";
    const name = key === "mcu" ? "Rank MCU" : "Rank All";
    const doc = await rankingOf(userId);
    if (!(key === "mcu" ? doc?.mcuDoneAt : doc?.allDoneAt)) throw new PickerError(`Finish ${name} to compare it.`, 403);
    const nobody = () => new PickerError("Those members have no rankings to compare.", 404);
    if (String(aId) === String(bId)) throw nobody();
    const member = async (id) => {
        const [ranking, owner] = await Promise.all([PickerRanking.findOne({ user: id }).lean(), User.findById(id).select(MEMBER_FIELDS).lean()]);
        if (!owner || !(key === "mcu" ? ranking?.mcuDoneAt : ranking?.allDoneAt) || !(await canSee(owner, userId))) throw nobody();
        return { ranking, owner, films: await filmsOf(id) };
    };
    const [a, b, mcu] = await Promise.all([member(aId), member(bId), mcuMap()]);
    const keep = (id) => key === "all" || mcu.has(id);
    const [orderA, orderB] = sharedOrders(rankedOf(a.ranking, a.films, key), rankedOf(b.ranking, b.films, key), keep);
    const byId = new Map([...b.films, ...a.films].map((film) => [film.tmdbId, film]));
    return {
        scope: key,
        scopes: [key],
        me: userSummary(a.owner),
        them: userSummary(b.owner),
        films: orderA.map((id) => {
            const film = byId.get(id);
            return { tmdbId: id, title: film.title, year: film.year, posterPath: film.posterPath, phase: mcu.get(id) ?? null };
        }),
        mine: orderA,
        theirs: orderB,
        agreement: agreement(orderA, orderB),
    };
}

// ---------- Notifications ----------

// How `viewerId` sees each "pickerDone" notification (`rows`): a Map of
// the row's id to { scope, films, shown, top }. shown is "ranking" when
// the viewer has finished the same ranking (with `top`, the friend's first
// 5 for it), "locked" when they haven't (finish yours and compare!), or
// "gone" when the friend's ranking no longer is finished or can't be seen.
async function noticeViews(rows, viewerId) {
    const actorIds = [...new Set(rows.map((row) => String(row.actors[0])))];
    const [mine, docs, owners, mcu] = await Promise.all([
        PickerRanking.findOne({ user: viewerId }).select("allDoneAt mcuDoneAt").lean(),
        PickerRanking.find({ user: { $in: actorIds } }).select("user finished allDoneAt mcuDoneAt").lean(),
        User.find({ _id: { $in: actorIds } }).select("privacy").lean(),
        mcuMap(),
    ]);
    const docBy = new Map(docs.map((doc) => [String(doc.user), doc]));
    const ownerBy = new Map(owners.map((owner) => [String(owner._id), owner]));
    const visible = new Map();
    for (const id of actorIds) visible.set(id, Boolean(ownerBy.get(id)) && (await canSee(ownerBy.get(id), viewerId)));

    const filmsBy = new Map();
    const views = new Map();
    for (const row of rows) {
        const actor = String(row.actors[0]);
        const scope = row.picker?.scope === "mcu" ? "mcu" : "all";
        const theirs = docBy.get(actor);
        const done = (doc) => Boolean(scope === "mcu" ? doc?.mcuDoneAt : doc?.allDoneAt);
        const view = { scope, films: row.picker?.films ?? 0, shown: "gone", top: [] };
        if (done(theirs) && visible.get(actor)) {
            view.shown = done(mine) ? "ranking" : "locked";
            if (view.shown === "ranking") {
                if (!filmsBy.has(actor)) filmsBy.set(actor, await filmsOf(actor));
                const films = filmsBy.get(actor);
                const byId = new Map(films.map((film) => [film.tmdbId, film]));
                view.top = rankedOf(theirs, films, scope)
                    .filter((id) => scope === "all" || mcu.has(id))
                    .slice(0, 5)
                    .map((id) => ({ tmdbId: id, title: byId.get(id).title, year: byId.get(id).year, posterPath: byId.get(id).posterPath }));
            }
        }
        views.set(String(row._id), view);
    }
    return views;
}

// ---------- The bonus ----------

// The members whose finished Rank All doubles their daily PP and PP cap,
// as a Set of id strings (for the daily payout).
async function boostedMembers() {
    const rows = await PickerRanking.find({ allDoneFilms: { $gte: PICKER.bonusMinFilms } }).select("user").lean();
    return new Set(rows.map((row) => String(row.user)));
}

// How many times their daily PP and PP cap are multiplied: 2 with the
// bonus, else 1.
async function ppBoostOf(userId) {
    const doc = await PickerRanking.findOne({ user: userId }).select("allDoneFilms").lean();
    return hasBonus(doc) ? PICKER.bonusTimes : 1;
}

module.exports = {
    PickerError,
    filmsOf,
    filmIdsOf,
    summaryOf,
    open,
    pick,
    undo,
    reset,
    comparable,
    compare,
    comparePairs,
    compareOthers,
    rankAgain,
    moveFilm,
    noticeViews,
    boostedMembers,
    ppBoostOf,
};
