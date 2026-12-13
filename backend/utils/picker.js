const FilmLog = require("../models/filmLogModel");
const Review = require("../models/reviewModel");
const User = require("../models/userModel");
const PickerRanking = require("../models/pickerRankingModel");
const Follow = require("../models/followModel");
const engine = require("../../shared/picker/engine.js");
const { PICKER, agreement, filmsInMode, isMode, minStarsOf } = require("../../shared/picker/rules.js");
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

const idsOf = (films) => films.map((film) => film.tmdbId);
// `mcu`: the MCU list (utils/pickerMcu.js mcuMap), for its phase tags.
const filmView = (film, mcu) => ({ ...film, phase: mcu.get(film.tmdbId) ?? null });

// Their ranking as saved, or a fresh one (rev 0, not saved yet).
async function rankingOf(userId) {
    const doc = await PickerRanking.findOne({ user: userId }).lean();
    return doc ?? { user: userId, state: null, mode: "all", minStars: PICKER.defaultMinStars, rev: 0, allDoneAt: null, allDoneFilms: 0, mcuDoneAt: null };
}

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

// What finishing this mode now changes: Rank All's time and size, Rank
// MCU's time. Rank Top Movies never counts.
function finished(doc, S, films, mode, mcu) {
    const set = {};
    if (mode === "all") {
        const pool = idsOf(films);
        if (engine.isDone(S, pool) && (!doc.allDoneAt || pool.length > doc.allDoneFilms)) {
            set.allDoneAt = new Date();
            set.allDoneFilms = Math.max(doc.allDoneFilms ?? 0, pool.length);
        }
    }
    if (mode === "mcu" && !doc.mcuDoneAt && engine.isDone(S, idsOf(filmsInMode(films, "mcu", null, mcu)))) set.mcuDoneAt = new Date();
    return set;
}

// Finishing Rank All or Rank MCU for the first time tells their friends
// (utils/notify.js notePickerDone), once ever for each. What to save for it.
function announcements(doc, done) {
    const set = {};
    if (done.allDoneAt && !doc.allAnnouncedAt) set.allAnnouncedAt = done.allDoneAt;
    if (done.mcuDoneAt && !doc.mcuAnnouncedAt) set.mcuAnnouncedAt = done.mcuDoneAt;
    return set;
}

// Tells their friends, after the save that won (a second tab's can't).
// A notification that fails mustn't undo the pick.
async function announce(userId, said, films, mcu) {
    const { notePickerDone } = require("./notify");
    const sends = [];
    if (said.allAnnouncedAt) sends.push(notePickerDone(userId, "all", films.length));
    if (said.mcuAnnouncedAt) sends.push(notePickerDone(userId, "mcu", filmsInMode(films, "mcu", null, mcu).length));
    for (const result of await Promise.allSettled(sends)) {
        if (result.status === "rejected") console.error("Favourite Film Picker notification failed:", result.reason?.message);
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
// rating or more, for Rank Top Movies' minimum.
async function summaryOf(userId) {
    const [doc, films, mcu] = await Promise.all([rankingOf(userId), filmsOf(userId), mcuMap()]);
    const S = doc.state ?? engine.fresh();
    const progress = (pool) => ({ films: pool.length, placed: engine.placedIn(S, pool).length, done: engine.isDone(S, pool) });
    const stars = {};
    for (let s = 0.5; s <= 5; s += 0.5) stars[s] = films.filter((film) => film.rating != null && film.rating >= s).length;
    return {
        films: films.length,
        stars,
        minStars: doc.minStars ?? PICKER.defaultMinStars,
        answered: S.answered,
        progress: {
            all: progress(idsOf(films)),
            top: progress(idsOf(filmsInMode(films, "top", doc.minStars))),
            mcu: progress(idsOf(filmsInMode(films, "mcu", null, mcu))),
        },
        mcuDone: Boolean(doc.mcuDoneAt),
        bonus: bonusView(doc, films),
        canCompare: canCompare(doc),
    };
}

// The play page: the films in play, their ranking so far, the films still
// to place, the question, and the profile's favourites (for "Update
// favourite films").
async function playView(userId, doc, films, mcu, mode, minStars, extra = {}) {
    const S = doc.state;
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
const sameScope = (doc, { mode, minStars }) => doc.mode === mode && (mode !== "top" || doc.minStars === minStars);

// Opens a mode: works out the question, and saves it.
async function open(userId, body = {}) {
    const scope = scopeOf(body.mode, body.minStars);
    const [doc, films, mcu] = await Promise.all([rankingOf(userId), filmsOf(userId), mcuMap()]);
    const S = doc.state ?? engine.fresh();
    if (!sameScope(doc, scope)) {
        // Other films are in play: drop the question, and the undo too.
        S.duel = S.ins = null;
        S.undo = [];
    }
    const pool = idsOf(filmsInMode(films, scope.mode, scope.minStars, mcu));
    engine.settle(S, pool);
    engine.advance(S, pool);
    const done = finished(doc, S, films, scope.mode, mcu);
    const said = announcements(doc, done);
    await save(doc, { state: S, mode: scope.mode, ...(scope.mode === "top" && { minStars: scope.minStars }), ...done, ...said });
    await announce(userId, said, films, mcu);
    doc.state = S;
    return playView(userId, doc, films, mcu, scope.mode, scope.minStars);
}

// Loads their ranking for a pick or an undo in `scope`. The page must be
// on the mode the ranking is (else STALE).
async function loadFor(userId, body) {
    const scope = scopeOf(body.mode, body.minStars);
    const [doc, films, mcu] = await Promise.all([rankingOf(userId), filmsOf(userId), mcuMap()]);
    if (!doc.state || !sameScope(doc, scope) || (body.rev != null && Number(body.rev) !== doc.rev)) throw STALE();
    return { scope, doc, films, mcu, S: doc.state, pool: idsOf(filmsInMode(films, scope.mode, scope.minStars, mcu)) };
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
    const done = finished(doc, S, films, scope.mode, mcu);
    const said = announcements(doc, done);
    await save(doc, { state: S, ...done, ...said });
    await announce(userId, said, films, mcu);
    return playView(userId, doc, films, mcu, scope.mode, scope.minStars, {
        result: {
            ...result,
            finished: done.allDoneAt ? "all" : done.mcuDoneAt ? "mcu" : null,
            bonusNow: !hadBonus && hasBonus(doc),
        },
    });
}

// Takes back their last pick.
async function undo(userId, body = {}) {
    const { scope, doc, films, mcu, S, pool } = await loadFor(userId, body);
    if (!engine.undo(S)) throw new PickerError("There's nothing to undo.");
    engine.settle(S, pool);
    engine.advance(S, pool);
    await save(doc, { state: S });
    return playView(userId, doc, films, mcu, scope.mode, scope.minStars);
}

// Clears their whole ranking. Rank All and Rank MCU are no longer
// finished, so the bonus and Compare go until they finish again.
async function reset(userId) {
    const doc = await rankingOf(userId);
    await save(doc, { state: engine.fresh(), allDoneAt: null, allDoneFilms: 0, mcuDoneAt: null });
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

// Placed films that are still among their films, in order.
const rankedOf = (doc, films) => {
    const have = new Set(idsOf(films));
    return (doc.state?.placed ?? []).filter((id) => have.has(id));
};

// Which rankings two members can compare: the ones both have finished
// ("all" for Rank All, "mcu" for Rank MCU). A ranking stays hidden from a
// member who hasn't finished the same one.
const sharedScopes = (a, b) => [...(a?.allDoneAt && b?.allDoneAt ? ["all"] : []), ...(a?.mcuDoneAt && b?.mcuDoneAt ? ["mcu"] : [])];

// The members they can compare with: everyone else who finished the same
// ranking as them (Rank All or Rank MCU) and lets them see it, most films
// in common first. `scopes`: the rankings both have finished.
async function comparable(userId) {
    const doc = await rankingOf(userId);
    if (!canCompare(doc)) throw new PickerError("Finish Rank All or Rank MCU to compare rankings.", 403);
    const [myFilms, mcu] = await Promise.all([filmsOf(userId), mcuMap()]);
    const mine = new Set(rankedOf(doc, myFilms));
    const others = await PickerRanking.find({ user: { $ne: userId }, $or: [{ allDoneAt: { $ne: null } }, { mcuDoneAt: { $ne: null } }] })
        .select("user state.placed allDoneAt mcuDoneAt")
        .populate("user", MEMBER_FIELDS)
        .lean();
    const friends = new Set(
        (await Follow.find({ follower: userId }).select("following").lean()).map((row) => String(row.following))
    );
    const followers = new Set(
        (await Follow.find({ following: userId }).select("follower").lean()).map((row) => String(row.follower))
    );
    const rows = [];
    for (const other of others) {
        const owner = other.user;
        if (!owner) continue;
        const privacy = owner.privacy ?? "public";
        const friend = friends.has(String(owner._id)) && followers.has(String(owner._id));
        if (privacy === "private" || (privacy === "friends" && !friend)) continue;
        const scopes = sharedScopes(doc, other);
        if (!scopes.length) continue;
        const placed = other.state?.placed ?? [];
        rows.push({
            user: userSummary(owner),
            shared: placed.filter((id) => mine.has(id)).length,
            sharedMcu: placed.filter((id) => mine.has(id) && mcu.has(id)).length,
            scopes,
        });
    }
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
    const theirRanked = rankedOf(otherDoc, theirFilms);
    const theirSet = new Set(theirRanked);
    const keep = (id) => theirSet.has(id) && (!mcuOnly || mcu.has(id));
    const mine = rankedOf(doc, myFilms).filter(keep);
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
        PickerRanking.find({ user: { $in: actorIds } }).select("user state.placed allDoneAt mcuDoneAt").lean(),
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
                view.top = rankedOf(theirs, films)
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
    summaryOf,
    open,
    pick,
    undo,
    reset,
    comparable,
    compare,
    noticeViews,
    boostedMembers,
    ppBoostOf,
};
