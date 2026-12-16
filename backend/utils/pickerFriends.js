const mongoose = require("mongoose");
const PickerGroup = require("../models/pickerGroupModel");
const User = require("../models/userModel");
const Follow = require("../models/followModel");
const engine = require("../../shared/picker/engine.js");
const { FRIENDS, rankedPairs } = require("../../shared/picker/rules.js");
const { PickerError, filmIdsOf, filmsOf } = require("./picker");
const { MEMBER_FIELDS, userSummary } = require("./serialize");
const tmdb = require("../services/tmdbService");

// Favourite Film Picker's Rank With Friends (models/pickerGroupModel.js): a
// member picks 2 to 20 films and a title ("Pokemon Movie Rankings") and
// invites other members, who hear about it in their notifications. Each
// player who accepts ranks the films they've rated or reviewed, two at a
// time, with the same questions as the other modes (shared/picker/engine.js),
// as often as they like. Once they've finished, they see how alike every
// two finished players' rankings are, most alike first, and can compare any
// two. A ranking is deleted FRIENDS.keepDays (2 years) after it was made.

// Where films are looked up on TMDB, swapped in the tests.
const deps = { getMovies: (ids) => tmdb.getMovies(ids) };

const KEEP_MS = FRIENDS.keepDays * 24 * 60 * 60 * 1000;
const STALE = () => new PickerError("Your ranking changed in another tab. Here's where it is now.", 409, "STALE");
const GONE = () => new PickerError("That ranking isn't there any more.", 404);

const sameId = (a, b) => String(a) === String(b);
const playerOf = (group, userId) => group.players.find((player) => sameId(player.user, userId)) ?? null;
const keptUntil = (group) => new Date(new Date(group.createdAt).getTime() + KEEP_MS);
// Rankings younger than keepDays: an older one counts as gone even before
// the database gets round to deleting it.
const alive = (now = Date.now()) => ({ createdAt: { $gt: new Date(now - KEEP_MS) } });
const finishedOrder = (player) => (player.status === "joined" && Array.isArray(player.finished) && player.finished.length ? player.finished : null);

// The ranking `groupId` with `userId` among its players (invited, joined or
// declined), or a 404.
async function groupFor(groupId, userId) {
    if (!mongoose.isValidObjectId(groupId)) throw GONE();
    const group = await PickerGroup.findOne({ _id: groupId, "players.user": userId, ...alive() }).lean();
    if (!group) throw GONE();
    return group;
}

// Runs `work` again if another save got in first (a double click on Start,
// or two tabs opening at once).
async function retrying(work) {
    for (let tries = 1; ; tries++) {
        try {
            return await work();
        } catch (error) {
            if (error?.code !== "STALE" || tries >= 4) throw error;
        }
    }
}

// ---------- Making one ----------

// New Ranking: `body` { title, films: [TMDB id], players: [member id] }.
// The films' titles, years and posters come from TMDB. The member making
// it is its first player; everyone in `players` is invited, and told.
// Resolves to the ranking as they see it (groupView).
async function createGroup(ownerId, body = {}) {
    const title = typeof body.title === "string" ? body.title.trim().replace(/\s+/g, " ") : "";
    if (!title) throw new PickerError("Give your ranking a title.");
    if (title.length > FRIENDS.maxTitle) throw new PickerError(`Keep the title to ${FRIENDS.maxTitle} characters.`);

    const ids = [...new Set((Array.isArray(body.films) ? body.films : []).map(Number))];
    if (ids.some((id) => !Number.isInteger(id) || id <= 0)) throw new PickerError("Pick the films from the search.");
    if (ids.length < FRIENDS.minFilms) throw new PickerError(`Pick at least ${FRIENDS.minFilms} films.`);
    if (ids.length > FRIENDS.maxFilms) throw new PickerError(`Pick up to ${FRIENDS.maxFilms} films.`);

    const playerIds = [...new Set((Array.isArray(body.players) ? body.players : []).map(String))].filter((id) => id !== String(ownerId));
    if (playerIds.some((id) => !mongoose.isValidObjectId(id))) throw new PickerError("Pick the players from the search.");
    if (!playerIds.length) throw new PickerError("Add at least one player to rank with.");
    if (playerIds.length > FRIENDS.maxPlayers) throw new PickerError(`Invite up to ${FRIENDS.maxPlayers} players.`);
    if ((await User.countDocuments({ _id: { $in: playerIds } })) !== playerIds.length) throw new PickerError("One of those members doesn't exist any more.", 404);

    let movies;
    try {
        movies = await deps.getMovies(ids);
    } catch {
        throw new PickerError("Couldn't reach TMDB. Try again in a moment.", 502);
    }
    const films = ids.map((tmdbId, i) => {
        const movie = movies[i];
        if (!movie) throw new PickerError("TMDB has no film with one of those ids.", 404);
        return { tmdbId, title: movie.title, year: movie.year ? Number(movie.year) : null, posterPath: movie.posterPath ?? null };
    });

    const now = new Date();
    const group = await PickerGroup.create({
        title,
        owner: ownerId,
        films,
        players: [
            { user: ownerId, status: "joined", invitedAt: now, joinedAt: now },
            ...playerIds.map((id) => ({ user: id, status: "invited", invitedAt: now })),
        ],
    });
    try {
        await require("./notify").notePickerInvite(playerIds, ownerId, group._id);
    } catch (error) {
        console.error("Rank With Friends invitations failed:", error.message);
    }
    return groupView(group.toObject(), ownerId);
}

// Every member who follows `userId`, A to Z: "Add All Followers".
async function followersOf(userId) {
    const ids = await Follow.find({ following: userId }).distinct("follower");
    const users = await User.find({ _id: { $in: ids } }).select(MEMBER_FIELDS).collation({ locale: "en" }).sort({ username: 1 }).lean();
    return { users: users.map(userSummary) };
}

// ---------- Their rankings ----------

// The landing page's lists: `current`, the ones they've been invited to or
// joined and haven't finished, and `past`, the ones they've finished, newest
// first. Declined ones aren't on either.
async function groupsOf(userId) {
    const groups = await PickerGroup.find({ "players.user": userId, ...alive() })
        .sort({ createdAt: -1 })
        .populate("owner", MEMBER_FIELDS)
        .lean();
    const current = [];
    const past = [];
    for (const group of groups) {
        const me = playerOf(group, userId);
        if (!me || me.status === "declined") continue;
        const joined = group.players.filter((player) => player.status === "joined");
        const row = {
            _id: group._id,
            title: group.title,
            owner: userSummary(group.owner),
            films: group.films.length,
            posters: group.films.slice(0, 5),
            players: { joined: joined.length, invited: group.players.filter((player) => player.status === "invited").length, finished: joined.filter(finishedOrder).length },
            me: { status: me.status, started: Boolean(me.state?.answered), finished: Boolean(finishedOrder(me)), again: Boolean(me.state?.again) },
            createdAt: group.createdAt,
            keptUntil: keptUntil(group),
        };
        (row.me.finished ? past : current).push(row);
    }
    return { current, past };
}

// One ranking as `userId` sees it: its films, each `seen` (they've rated
// or reviewed it) or not, the players, and where they are with it. Once
// they've finished, `pairs` (every two finished players, most alike first:
// { a, b, agreement, shared }) and `rankings` (each finished player's
// order, by id), over the films each has still rated or reviewed.
async function groupView(group, userId) {
    const me = playerOf(group, userId);
    const users = await User.find({ _id: { $in: [group.owner, ...group.players.map((player) => player.user)] } }).select(MEMBER_FIELDS).lean();
    const memberBy = new Map(users.map((user) => [String(user._id), userSummary(user)]));
    const mine = new Map((await filmsOf(userId)).map((film) => [film.tmdbId, film]));
    const films = group.films.map((film) => ({
        ...film,
        seen: mine.has(film.tmdbId),
        rating: mine.get(film.tmdbId)?.rating ?? null,
        reviewed: Boolean(mine.get(film.tmdbId)?.reviewed),
    }));
    const pool = films.filter((film) => film.seen).map((film) => film.tmdbId);
    const S = me.state;

    const view = {
        _id: group._id,
        title: group.title,
        owner: memberBy.get(String(group.owner)) ?? null,
        createdAt: group.createdAt,
        keptUntil: keptUntil(group),
        films,
        players: group.players
            .filter((player) => player.status !== "declined" && memberBy.has(String(player.user)))
            .map((player) => ({ user: memberBy.get(String(player.user)), status: player.status, finished: Boolean(finishedOrder(player)) })),
        me: {
            status: me.status,
            owner: sameId(group.owner, userId),
            seen: pool.length,
            started: Boolean(S?.answered),
            placed: S ? engine.placedIn(S, pool).length : 0,
            done: S ? engine.isDone(S, pool) : false,
            again: Boolean(S?.again),
            finished: Boolean(finishedOrder(me)),
        },
        pairs: null,
        rankings: null,
    };

    if (view.me.finished) {
        const finished = group.players.filter((player) => finishedOrder(player) && memberBy.has(String(player.user)));
        const still = await filmIdsOf(finished.map((player) => player.user));
        const rankings = finished.map((player) => ({ id: String(player.user), order: player.finished.filter((id) => still.get(String(player.user))?.has(id)) }));
        view.pairs = rankedPairs(rankings);
        view.rankings = Object.fromEntries(rankings.map((ranking) => [ranking.id, ranking.order]));
    }
    return view;
}

async function viewGroup(groupId, userId) {
    return groupView(await groupFor(groupId, userId), userId);
}

// Accepting the invitation (`accept`), or declining it. Declining is only
// for an invitation: the member who made it is in it from the start, and a
// player who has joined stays in. Someone who declined can still accept
// later, from the notification.
async function respond(groupId, userId, accept) {
    const group = await groupFor(groupId, userId);
    const me = playerOf(group, userId);
    if (accept) {
        if (me.status !== "joined") {
            await PickerGroup.updateOne({ _id: group._id, "players.user": userId }, { $set: { "players.$.status": "joined", "players.$.joinedAt": new Date() } });
        }
    } else {
        if (me.status === "joined") throw new PickerError("You've joined this ranking already.", 409);
        await PickerGroup.updateOne({ _id: group._id, "players.user": userId }, { $set: { "players.$.status": "declined" } });
    }
    return viewGroup(groupId, userId);
}

// ---------- Ranking ----------

// What a pick, a move or an undo works on: the ranking, their player, the
// films they've rated or reviewed among its films (with their rating), and
// those films' ids (the pool). Only a player who has joined ranks.
async function loadPlay(groupId, userId) {
    const group = await groupFor(groupId, userId);
    const me = playerOf(group, userId);
    if (me.status !== "joined") throw new PickerError("Accept the invitation first.", 403);
    const mine = new Map((await filmsOf(userId)).map((film) => [film.tmdbId, film]));
    const films = group.films
        .filter((film) => mine.has(film.tmdbId))
        .map((film) => ({ ...film, rating: mine.get(film.tmdbId).rating, reviewed: Boolean(mine.get(film.tmdbId).reviewed) }));
    return { group, me, films, pool: films.map((film) => film.tmdbId) };
}

// Saves `S` as their ranking, if nobody saved theirs since it was loaded
// (else STALE). Finished now, with an order that's new (or after Rank
// Again), it becomes their finished order. Resolves to whether it did.
async function saveState(ctx, S) {
    const { group, me, pool } = ctx;
    const set = { "players.$.state": S, "players.$.rev": me.rev + 1 };
    let finishedNow = false;
    if (engine.isDone(S, pool)) {
        const order = engine.placedIn(S, pool);
        const before = finishedOrder(me);
        const changed = !before || before.length !== order.length || before.some((id, i) => id !== order[i]);
        if (changed || S.again) {
            delete S.again;
            set["players.$.finished"] = order;
            set["players.$.finishedAt"] = new Date();
            finishedNow = true;
        }
    }
    const result = await PickerGroup.updateOne({ _id: group._id, players: { $elemMatch: { user: me.user, rev: me.rev } } }, { $set: set });
    if (!result.matchedCount) throw STALE();
    me.rev += 1;
    me.state = S;
    if (finishedNow) me.finished = set["players.$.finished"];
    return finishedNow;
}

// The play page: the films in play (the ones they've rated or reviewed),
// their ranking so far, the films still to place, and the question.
function playView(ctx, extra = {}) {
    const { group, me, films, pool } = ctx;
    const S = me.state ?? engine.fresh();
    const ranking = engine.placedIn(S, pool);
    const pair = engine.currentPair(S);
    return {
        group: { _id: group._id, title: group.title, films: group.films.length },
        rev: me.rev,
        films,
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
        finished: Boolean(finishedOrder(me)),
        ...extra,
    };
}

// Opens their ranking (Start Ranking, or carrying on): works out the
// question, and saves it.
function openGroup(groupId, userId) {
    return retrying(async () => {
        const ctx = await loadPlay(groupId, userId);
        const S = ctx.me.state ?? engine.fresh();
        engine.settle(S, ctx.pool);
        engine.advance(S, ctx.pool);
        const finished = await saveState(ctx, S);
        return playView(ctx, finished ? { result: { placed: [], finished: true } } : {});
    });
}

// The page must be on their ranking as it is (else STALE).
async function loadFor(groupId, userId, body) {
    const ctx = await loadPlay(groupId, userId);
    if (!ctx.me.state || (body.rev != null && Number(body.rev) !== ctx.me.rev)) throw STALE();
    return ctx;
}

// They picked `winner` from `pair` (the two films they were shown).
async function pickInGroup(groupId, userId, body = {}) {
    const ctx = await loadFor(groupId, userId, body);
    const S = ctx.me.state;
    const shown = engine.currentPair(S);
    engine.settle(S, ctx.pool);
    const now = engine.currentPair(S);
    const pair = Array.isArray(body.pair) ? body.pair.map(Number) : [];
    const winner = Number(body.winner);
    if (!now.length || now.length !== shown.length || pair.length !== 2 || !now.every((id) => pair.includes(id))) throw STALE();
    if (!now.includes(winner)) throw new PickerError("That film isn't one of the two being shown.");
    const result = engine.answer(S, ctx.pool, winner);
    const finished = await saveState(ctx, S);
    return playView(ctx, { result: { ...result, finished } });
}

// They dragged film `id` to place `to` (0 is #1), to fix a slip.
async function moveInGroup(groupId, userId, body = {}) {
    const ctx = await loadFor(groupId, userId, body);
    const S = ctx.me.state;
    const id = Number(body.id);
    const to = Number(body.to);
    if (!Number.isInteger(to) || !engine.placedIn(S, ctx.pool).includes(id)) throw new PickerError("That film isn't in your ranking.");
    if (engine.move(S, ctx.pool, id, to)) {
        engine.settle(S, ctx.pool);
        engine.advance(S, ctx.pool);
        await saveState(ctx, S);
    }
    const view = playView(ctx);
    return { ...view, result: { moved: { id, at: view.ranking.indexOf(id) + 1 } } };
}

// Takes back their last pick or move.
async function undoInGroup(groupId, userId, body = {}) {
    const ctx = await loadFor(groupId, userId, body);
    const S = ctx.me.state;
    if (!engine.undo(S)) throw new PickerError("There's nothing to undo.");
    engine.settle(S, ctx.pool);
    engine.advance(S, ctx.pool);
    await saveState(ctx, S);
    return playView(ctx);
}

// Rank Again: their ranking over from the first pick. Their last finished
// order still counts for the pairs until the new one is finished.
function rankGroupAgain(groupId, userId) {
    return retrying(async () => {
        const ctx = await loadPlay(groupId, userId);
        const S = { ...engine.fresh(), again: true };
        engine.advance(S, ctx.pool);
        await saveState(ctx, S);
        return playView(ctx);
    });
}

// ---------- Notifications ----------

// How `viewerId` sees each "pickerInvite" notification (`rows`): a Map of
// the row's id to { _id, title, films, posters, players, status, finished },
// leaving out invitations to rankings that are gone or that they're no
// longer in.
async function inviteViews(rows, viewerId) {
    const ids = [...new Set(rows.map((row) => String(row.pickerGroup)).filter((id) => mongoose.isValidObjectId(id)))];
    const groups = await PickerGroup.find({ _id: { $in: ids }, ...alive() }).select("title films players createdAt").lean();
    const groupBy = new Map(groups.map((group) => [String(group._id), group]));
    const views = new Map();
    for (const row of rows) {
        const group = groupBy.get(String(row.pickerGroup));
        const me = group && playerOf(group, viewerId);
        if (!me) continue;
        views.set(String(row._id), {
            _id: group._id,
            title: group.title,
            films: group.films.length,
            posters: group.films.slice(0, 5),
            players: group.players.filter((player) => player.status !== "declined").length,
            status: me.status,
            finished: Boolean(finishedOrder(me)),
        });
    }
    return views;
}

// Account deletion: they leave every ranking they're in, and a ranking
// nobody's joined any more goes.
// Deleting a ranking. The member who made it deletes it for everyone;
// anyone else takes it off their own lists, leaving it (their ranking of it
// goes, so it's out of everyone's pairs). A ranking nobody's joined any more
// goes too. Invitations to it go with it. Resolves to { deleted }: whether
// the ranking is gone for everyone.
async function removeGroup(groupId, userId) {
    const group = await groupFor(groupId, userId);
    if (sameId(group.owner, userId)) {
        await PickerGroup.deleteOne({ _id: group._id });
    } else {
        await PickerGroup.updateOne({ _id: group._id }, { $pull: { players: { user: userId } } });
        await PickerGroup.deleteOne({ _id: group._id, "players.status": { $ne: "joined" } });
    }
    const deleted = !(await PickerGroup.exists({ _id: group._id }));
    const Notification = require("../models/notificationModel");
    await Notification.deleteMany({ type: "pickerInvite", pickerGroup: group._id, ...(!deleted && { recipient: userId }) });
    return { deleted };
}

async function forgetPickerFriends(userId) {
    await PickerGroup.updateMany({ "players.user": userId }, { $pull: { players: { user: userId } } });
    await PickerGroup.deleteMany({ "players.status": { $ne: "joined" } });
}

module.exports = {
    deps,
    createGroup,
    followersOf,
    groupsOf,
    viewGroup,
    respond,
    openGroup,
    pickInGroup,
    moveInGroup,
    undoInGroup,
    rankGroupAgain,
    removeGroup,
    inviteViews,
    forgetPickerFriends,
};
