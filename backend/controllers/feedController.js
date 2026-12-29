const User = require("../models/userModel");
const Review = require("../models/reviewModel");
const Comment = require("../models/commentModel");
const Notification = require("../models/notificationModel");
const Follow = require("../models/followModel");
const Event = require("../models/eventModel");
const CatflixPlayer = require("../models/catflixPlayerModel");
const Cut = require("../models/cutModel");
const Report = require("../models/reportModel");
const PasswordReset = require("../models/passwordResetModel");
const FarkleMatch = require("../models/farkleMatchModel");
const GomokuMatch = require("../models/gomokuMatchModel");
const DoubleGame = require("../models/doubleGameModel");
const StealAttack = require("../models/stealAttackModel");
const StealFlag = require("../models/stealFlagModel");
const { hasRole, canApproveReset } = require("../middleware/auth");
const { ownSettings } = require("../utils/serialize");
const { catchUp, matchViews } = require("../utils/farkle");
const gomoku = require("../utils/gomoku");
const PoolMatch = require("../models/poolMatchModel");
const pool = require("../utils/pool");
const { AUTHOR_FIELDS, MEMBER_FIELDS, userSummary, reviewWithUser } = require("../utils/serialize");
const { withAuthorStanding } = require("../utils/level");
const { CUT_FIELDS, cutDetails } = require("../utils/cuts");
const { parseOffset } = require("../utils/paging");
const { getTable: getPokerTable } = require("../games/poker/live");
const { getCrashRooms } = require("../games/crash/live");

// The Feed shows a member's newest notifications, this many at most, a page
// at a time. Older ones are deleted after 90 days (models/notificationModel.js).
const FEED_SIZE = 100;
const PAGE_SIZE = 10;

// The filters at the top of Notifications, and the notifications each one
// shows. "all" (or anything not listed here) shows everything.
//   events   club events and member screenings, and members they follow
//            going to one or interested in it, and nothing else: none of
//            the big news below (feedQuery), no jackpots or Crash rooms
//            up top (getFeed)
//   reviews  votes on their reviews, replies, new reviews from members they
//            follow, trending reviews, and members turning PvP on (which
//            decides who can dislike reviews)
//   cuts     cuts (theirs, the members they follow, and viral ones) and
//            replies to their cuts
//   games    Farkle, Infinite Gomoku, Box Office Scratch, Double or Nothing, the Slot
//            Machine and Kino Poker, Loan Shark, and the daily PP payout
//            and gifts (points are only for games)
// New followers are only in "all".
const FEED_FILTERS = {
    events: ["event", ...Object.values(Notification.EVENT_RSVP_TYPES)],
    reviews: ["like", "dislike", "review", "trending", "reply", "pvp"],
    cuts: ["cut", "cutReply"],
    games: ["payout", "gift", "adminGrant", "scratchWin", "scratchJackpot", "doublePlay", "doubleWin", "slotTriple", "slotJackpot", "pokerWin", ...Notification.FARKLE_TYPES, ...Notification.GOMOKU_TYPES, ...Notification.POOL_TYPES, ...Notification.STEAL_TYPES, ...Notification.LOAN_TYPES, ...Notification.QUIZ_TYPES, ...Notification.SITE_EVENT_TYPES, ...Notification.CRASH_TYPES, ...Notification.FORREST_TYPES, ...Notification.SERPENT_TYPES, ...Notification.RUIN_TYPES, ...Notification.PICKER_TYPES, ...Notification.TRADE_TYPES, ...Notification.CATFLIX_TYPES, ...Notification.PACK_AWARD_TYPES, ...Notification.KITTY_RACE_TYPES, ...Notification.FOOTBALL_TYPES, ...Notification.SCRATCH_RUSH_TYPES],
};
// What Reviews, Cuts and Games show whatever else they leave out: club
// events, and big news (a trending review, a jackpot, a Double or Nothing
// win, someone tripling their Slot Machine credits, a Steal and Defend
// Critical Hit, and a viral cut, found by its cut in feedQuery). Events is
// strictly events. Forrest Bounce (and Wormhole Serpent), its big wins
// and site records too, is only ever with All and Games.
const ALWAYS = ["event", "trending", "scratchJackpot", "doubleWin", "slotTriple", "slotJackpot", "stealCrit", "quizWinner", "crashBigWin", ...Notification.SITE_EVENT_TYPES];

// The jackpots, which wait just under the games until they've been seen.
const JACKPOT_TYPES = ["scratchJackpot", "slotJackpot", "quizWinner"];

// The filter asked for (?filter=), if it's a real one; "all" otherwise.
const filterOf = (asked) => (Object.hasOwn(FEED_FILTERS, asked) ? asked : "all");

// Which of `viewer`'s notifications `filter` shows, as a MongoDB query.
async function feedQuery(viewer, filter) {
    const mine = { recipient: viewer._id };
    if (filter === "all") return mine;
    // Strictly events: none of the big news, no viral cuts.
    if (filter === "events") return { ...mine, type: { $in: FEED_FILTERS.events } };

    // A viral cut is an ordinary cut notification about a cut that went viral.
    const viralCuts = await Cut.distinct("_id", { viralAt: { $ne: null } });
    return {
        ...mine,
        $or: [{ type: { $in: [...new Set([...FEED_FILTERS[filter], ...ALWAYS])] } }, { type: "cut", cut: { $in: viralCuts } }],
    };
}

// Full review cards (as review lists send them) for `ids`, keyed by id string.
async function reviewCards(ids, viewer) {
    const reviews = await Review.find({ _id: { $in: ids } }).populate("user", AUTHOR_FIELDS).lean();
    const cards = await Review.withMyVote(
        await withAuthorStanding(reviews.filter((review) => review.user).map(reviewWithUser)),
        viewer
    );

    return new Map(cards.map((card) => [String(card._id), card]));
}

// "Reset Locally" password reset requests waiting for a moderator or admin,
// newest first, leaving out any `viewer` may not decide (see
// canApproveReset). Each with the member (never their email), when they
// asked, and when it times out.
async function openPasswordResets(viewer) {
    const requests = await PasswordReset.find({ kind: "local", status: "pending", expiresAt: { $gt: new Date() } })
        .sort({ createdAt: -1 })
        .populate("user", MEMBER_FIELDS)
        .lean();

    return requests
        .filter((request) => request.user && canApproveReset(viewer, request.user))
        .map((request) => ({
            _id: request._id,
            user: userSummary(request.user),
            at: request.createdAt,
            expiresAt: request.expiresAt,
        }));
}

// Open reports for moderators and admins, one per review, newest report
// first: the review card and everyone who reported it, with when.
async function openReports(viewer) {
    const groups = await Report.aggregate([
        { $match: { status: "open" } },
        { $sort: { createdAt: -1 } },
        {
            $group: {
                _id: "$review",
                reporters: { $push: { user: "$reporter", at: "$createdAt" } },
                latest: { $max: "$createdAt" },
            },
        },
        { $sort: { latest: -1 } },
    ]);

    if (groups.length === 0) return [];

    const [cards, people] = await Promise.all([
        reviewCards(groups.map((group) => group._id), viewer),
        User.find({ _id: { $in: groups.flatMap((group) => group.reporters.map((r) => r.user)) } })
            .select(MEMBER_FIELDS)
            .lean(),
    ]);
    const personById = new Map(people.map((person) => [String(person._id), userSummary(person)]));

    return groups.flatMap((group) => {
        const review = cards.get(String(group._id));
        if (!review) return [];

        const reporters = group.reporters
            .filter((report) => personById.has(String(report.user)))
            .map((report) => ({ ...personById.get(String(report.user)), reportedAt: report.at }));

        return [{ _id: String(group._id), review, reporters, at: group.latest }];
    });
}

// Turns notifications into what the Feed draws: each review as a full review
// card, the members involved, a reply's text, each cut with its votes and
// how many replies it has, for a new follower whether you follow them back,
// each event as it is now, and each Farkle game as it is now. Leaves out any
// whose review, comment, cut, event, game or members have since been
// deleted (a Farkle opponent who left the club is fine: the game stays).
async function hydrate(rows, viewer) {
    const idsOf = (pick) => [...new Set(rows.flatMap(pick).filter(Boolean).map(String))];
    const followers = idsOf((row) => (row.type === "follow" ? row.actors : []));

    const matches = await FarkleMatch.find({ _id: { $in: idsOf((row) => row.match) } }).lean();
    const doubleGames = await DoubleGame.find({ _id: { $in: idsOf((row) => row.doubleGame) } }).lean();
    const doubleById = new Map(doubleGames.map((game) => [String(game._id), game]));
    const stealAttacks = await StealAttack.find({ _id: { $in: idsOf((row) => row.stealAttack) } })
        .select("attacker victim status outcome crit stone percent attempted amounts resolvedAt")
        .lean();
    const stealById = new Map(stealAttacks.map((attack) => [String(attack._id), attack]));
    const stealFlags = await StealFlag.find({ _id: { $in: idsOf((row) => row.stealFlag) } }).lean();
    const flagById = new Map(stealFlags.map((flag) => [String(flag._id), flag]));
    const matchById = new Map((await matchViews(matches, viewer._id)).map((match) => [String(match._id), match]));
    const gomokuGames = await GomokuMatch.find({ _id: { $in: idsOf((row) => row.gomoku) } }).lean();
    const gomokuById = new Map((await gomoku.matchViews(gomokuGames, viewer._id)).map((game) => [String(game._id), game]));
    const poolGames = await PoolMatch.find({ _id: { $in: idsOf((row) => row.pool) } }).select("-balls -lastShot").lean();
    const poolById = new Map((await pool.matchViews(poolGames, viewer._id)).map((game) => [String(game._id), game]));

    const [reviewById, actors, comments, followedBack, events, cuts] = await Promise.all([
        reviewCards(idsOf((row) => row.review), viewer),
        User.find({ _id: { $in: idsOf((row) => row.actors) } }).select(MEMBER_FIELDS).lean(),
        Comment.find({ _id: { $in: idsOf((row) => row.comment) } }).select("text parent").lean(),
        Follow.find({ follower: viewer._id, following: { $in: followers } }).distinct("following"),
        Event.find({ _id: { $in: idsOf((row) => row.event) } })
            .select("title startsAt location description film gifUrl official")
            .lean(),
        Cut.find({ _id: { $in: idsOf((row) => row.cut) } }).select(CUT_FIELDS).lean(),
    ]);
    const following = new Set(followedBack.map(String));

    const byId = (list) => new Map(list.map((item) => [String(item._id), item]));
    const memberById = byId(actors.map(userSummary));
    const commentById = byId(comments);
    const cutById = byId(await cutDetails(cuts, viewer));
    // Events from before member screenings have no `official`; they're official.
    const eventById = byId(events.map((event) => ({ ...event, official: event.official !== false })));
    // Their unopened booster packs, for awarded packs' "Open now".
    // Trade Spell: each trade, as the viewer sees it (one that's gone: nothing to show).
    const tradeRows = rows.filter((row) => Notification.TRADE_TYPES.includes(row.type) && row.trade);
    const tradeBy = new Map();
    if (tradeRows.length) {
        const CatflixTrade = require("../models/catflixTradeModel");
        const { tradeViews } = require("../utils/catflix/trades");
        const found = await CatflixTrade.find({ _id: { $in: tradeRows.map((row) => row.trade) } }).lean();
        for (const view of await tradeViews(found, viewer._id)) tradeBy.set(view.id, view);
    }
    const packs = rows.some((row) => row.type === "packAward" || row.type === "footballStreak") ? ((await CatflixPlayer.findOne({ user: viewer._id }).select("packs").lean())?.packs ?? {}) : {};
    // Football Mode's "come and watch": who's watching right now (but the reader), and what a goal pays now.
    let footballWatching = null;
    if (rows.some((row) => row.type === "footballWatch")) {
        const CatflixFootball = require("../models/catflixFootballModel");
        const { CATFLIX } = require("../../shared/catflix/rules.js");
        const live = await CatflixFootball.findOne({ slot: "live" }).select("viewers").lean();
        const now = Date.now();
        const all = Object.entries(live?.viewers ?? {}).filter(([, v]) => v?.at && now - new Date(v.at).getTime() <= CATFLIX.football.pauseMs);
        footballWatching = { names: all.filter(([id]) => id !== String(viewer._id)).map(([, v]) => v.name ?? ""), share: CATFLIX.football.goalShare * Math.max(1, all.length + 1) };
    }
    // Kitty Race invites: each race as it is now (one that's started or been
    // called off: nothing to show).
    const raceRows = rows.filter((row) => row.type === "kittyRaceInvite" && row.race);
    const raceBy = new Map();
    if (raceRows.length) {
        const CatflixRace = require("../models/catflixRaceModel");
        const found = await CatflixRace.find({ _id: { $in: raceRows.map((row) => row.race) }, status: "open" }).select("entries.user entries.username entries.name entries.skinId createdAt").lean();
        for (const race of found) raceBy.set(String(race._id), race);
    }

    // Favourite Film Picker: each finished ranking, as this viewer may see it.
    const pickerRows = rows.filter((row) => row.type === "pickerDone");
    const pickerBy = pickerRows.length ? await require("../utils/picker").noticeViews(pickerRows, viewer._id) : new Map();
    // Rank With Friends invitations: each ranking as it is now.
    const inviteRows = rows.filter((row) => row.type === "pickerInvite");
    const inviteBy = inviteRows.length ? await require("../utils/pickerFriends").inviteViews(inviteRows, viewer._id) : new Map();
    // Gym Kaverit: each workout plan as it is now.
    const gymRows = rows.filter((row) => Notification.GYM_TYPES.includes(row.type));
    const gymBy = gymRows.length ? await require("../utils/gym").noticeViews(gymRows) : new Map();

    return rows.flatMap((row) => {
        const review = reviewById.get(String(row.review));
        const members = row.actors.map((id) => memberById.get(String(id))).filter(Boolean);
        const comment = row.comment ? commentById.get(String(row.comment)) : null;

        // The host may have deleted their account since; the event stays.
        if (row.type === "event") {
            const event = eventById.get(String(row.event));
            return event ? [{ _id: row._id, type: row.type, at: row.at, event, actors: members }] : [];
        }

        // A member they follow going to an event, or interested in it. Gone
        // if the event is, or the member left.
        if (Object.values(Notification.EVENT_RSVP_TYPES).includes(row.type)) {
            const event = eventById.get(String(row.event));
            return event && members.length > 0 ? [{ _id: row._id, type: row.type, at: row.at, event, actors: members }] : [];
        }

        if (row.type === "payout" || row.type === "quizStreak") {
            return [{ _id: row._id, type: row.type, at: row.at, amount: row.amount }];
        }

        // From the admins: the admin who sent it may have left since; it stays.
        if (row.type === "adminGrant") {
            return [{ _id: row._id, type: row.type, at: row.at, amount: row.amount, note: row.note ?? null }];
        }

        // The Black Friday Sale and Double Prize Weekend starting: nobody's in
        // them, just that.
        // Box Office Scratch's Golden Rush: when it runs (an admin's has no
        // end until they end it), and whether anyone else was told.
        if (row.type === "goldenRush") {
            return [{ _id: row._id, type: row.type, at: row.at, rush: { from: row.rush?.from ?? null, to: row.rush?.to ?? null, shared: row.rush?.shared ?? "one" }, actors: [] }];
        }

        if (Notification.SITE_EVENT_TYPES.includes(row.type)) {
            return [{ _id: row._id, type: row.type, at: row.at, actors: [] }];
        }

        // Loan Shark. Kaveri and missed payments have nobody else in them;
        // the rest are about another member, who may have left since.
        if (row.type.startsWith("loan")) {
            if (row.type !== "loanCollector" && row.type !== "loanMissed" && members.length === 0) return [];
            return [{
                _id: row._id,
                type: row.type,
                at: row.at,
                actors: members,
                amount: row.amount,
                variant: row.variant,
                loan: {
                    left: row.loan?.left ?? 0,
                    rate: row.loan?.rate ?? null,
                    tax: row.loan?.tax ?? 0,
                    job: row.loan?.job ?? null,
                    cleared: Boolean(row.loan?.cleared),
                    auto: Boolean(row.loan?.auto),
                },
            }];
        }

        // Old "your turn" notices: the games list at the top does that now.
        if (row.type === "farkleTurn") return [];

        if (row.type.startsWith("farkle")) {
            const match = matchById.get(String(row.match));
            // A result about someone you follow is no use once they're gone.
            if (!match || (row.type === "farkleResult" && members.length === 0)) return [];
            return [{ _id: row._id, type: row.type, at: row.at, pinned: Boolean(row.pinned), actors: members, match }];
        }

        // Infinite Gomoku, the same way: the game as it is now.
        if (row.type.startsWith("gomoku")) {
            const game = gomokuById.get(String(row.gomoku));
            if (!game || (row.type === "gomokuResult" && members.length === 0)) return [];
            return [{ _id: row._id, type: row.type, at: row.at, pinned: Boolean(row.pinned), actors: members, gomoku: game }];
        }

        // 8 Ball Pool, the same way: the game as it is now. A bet's notice
        // keeps its amount; one about a game that's gone is dropped.
        if (row.type.startsWith("pool")) {
            const game = poolById.get(String(row.pool));
            if (!game) return [];
            if ((row.type === "poolResult" || row.type === "poolLive") && members.length === 0) return [];
            // A "watch it" notice is no use once the game is over.
            if (row.type === "poolLive" && game.status !== "active") return [];
            return [{ _id: row._id, type: row.type, at: row.at, pinned: Boolean(row.pinned), actors: members, amount: row.amount, pool: game }];
        }

        // Football Mode: their cat's team scored; one each, grown with every
        // goal (utils/notify.js noteFootballGoal). No actors.
        if (row.type === "footballGoal") {
            const catflix = { pet: row.catflix?.pet ? String(row.catflix.pet) : null, petName: row.catflix?.petName ?? "Your cat", skinId: row.catflix?.skinId ?? null };
            const f = row.football ?? {};
            const football = { map: f.map ?? null, score: f.score ?? null, team: f.team ?? null, scorer: f.scorer ?? null, own: Boolean(f.own), last: f.last ?? 0, lastAt: f.lastAt ?? row.at, goals: f.goals ?? 1 };
            return [{ _id: row._id, type: row.type, at: row.at, actors: [], amount: row.amount ?? 0, catflix, football }];
        }

        // Football Mode's watch streak: a free booster pack (and how many of that kind are unopened, for Open Now). No actors.
        if (row.type === "footballStreak") {
            const kind = row.packKind ?? "single";
            return [{ _id: row._id, type: row.type, at: row.at, actors: [], pack: { kind, unopened: packs[kind] ?? 0 } }];
        }

        if (members.length === 0) return [];

        // Steal and Defend: the attack as it is now, from the reader's side.
        if (row.type === "stealAttacked" || row.type === "stealResult" || row.type === "stealCrit") {
            const attack = stealById.get(String(row.stealAttack));
            if (!attack) return [];
            const role = String(attack.attacker) === String(viewer._id) ? "attacker" : String(attack.victim) === String(viewer._id) ? "defender" : null;
            return [{
                _id: row._id,
                type: row.type,
                at: row.at,
                actors: members,
                amount: row.amount,
                attack: {
                    _id: attack._id,
                    role,
                    playing: attack.status !== "done",
                    outcome: attack.outcome,
                    crit: attack.crit,
                    stone: attack.stone,
                    percent: attack.percent,
                    attempted: attack.attempted,
                    // Only the two players see a failure's sums.
                    amounts: role || attack.outcome === "success" ? attack.amounts : null,
                },
            }];
        }

        if (row.type === "stealFlag") {
            const flag = flagById.get(String(row.stealFlag));
            if (!flag) return [];
            return [{
                _id: row._id,
                type: row.type,
                at: row.at,
                actors: members,
                flag: { _id: flag._id, kind: flag.kind, details: flag.details, count: flag.count, status: flag.status },
            }];
        }

        if (row.type === "gift") {
            return [{ _id: row._id, type: row.type, at: row.at, actors: members, amount: row.amount }];
        }

        if (row.type === "pokerWin") {
            return [{ _id: row._id, type: row.type, at: row.at, actors: members, amount: row.amount, poker: { hands: row.poker?.hands ?? 0, best: row.poker?.best ?? null } }];
        }

        if (row.type === "slotTriple" || row.type === "slotJackpot" || row.type === "quizWinner") {
            return [{ _id: row._id, type: row.type, at: row.at, actors: members, amount: row.amount }];
        }

        // Forrest Bounce: a cash-out, or a new best.
        if (Notification.FORREST_TYPES.includes(row.type)) {
            const forrest = {
                entry: row.forrest?.entry ?? 0,
                score: row.forrest?.score ?? 0,
                fruit: row.forrest?.fruit ?? 0,
                level: row.forrest?.level ?? 1,
                net: row.forrest?.net ?? 0,
                previous: row.forrest?.previous ?? 0,
            };
            return [{ _id: row._id, type: row.type, at: row.at, actors: members, amount: row.amount, forrest }];
        }

        // Wormhole Serpent: a cash-out, a new longest length, or an Endurance
        // Mode pot won (with how many played for it).
        if (Notification.SERPENT_TYPES.includes(row.type)) {
            const serpent = {
                bet: row.serpent?.bet ?? 0,
                length: row.serpent?.length ?? 0,
                net: row.serpent?.net ?? 0,
                previous: row.serpent?.previous ?? 0,
                ...(row.type === "serpentEndurance" && { players: row.serpent?.players ?? 0 }),
            };
            return [{ _id: row._id, type: row.type, at: row.at, actors: members, amount: row.amount, serpent }];
        }

        // Catflix No Chill's Ruin Run: a cash-out, or a new best speed.
        // Favourite Film Picker: a friend finished a ranking. `picker`: {
        // scope, films, shown: "ranking" (with `top`, their first 5),
        // "locked" (the viewer hasn't finished the same one) or "gone" }.
        // Rank With Friends: `group` { _id, title, films, posters, players,
        // status (theirs: invited, joined or declined), finished }. Gone
        // once the ranking is, or they're no longer in it.
        // Gym Kaverit: a friend shared a workout plan, or accepted yours.
        // `plan`: { _id, status (new, accepted or declined), workouts
        // (their names) }. Gone with the plan.
        if (Notification.GYM_TYPES.includes(row.type)) {
            const plan = gymBy.get(String(row._id));
            return members.length && plan ? [{ _id: row._id, type: row.type, at: row.at, actors: members, plan }] : [];
        }
        // Macro Log Kaverit: an admin invited them (`macro`: their
        // invitation as it is now, { status: invited, declined or member };
        // gone once it's called off), or someone accepted theirs.
        if (row.type === "macroInvite") {
            const macro = require("../utils/macro").inviteView(viewer);
            return members.length && macro ? [{ _id: row._id, type: row.type, at: row.at, actors: members, macro }] : [];
        }
        if (row.type === "macroJoined") return members.length ? [{ _id: row._id, type: row.type, at: row.at, actors: members }] : [];
        if (row.type === "pickerInvite") {
            const group = inviteBy.get(String(row._id));
            return members.length && group ? [{ _id: row._id, type: row.type, at: row.at, actors: members, group }] : [];
        }
        if (Notification.PICKER_TYPES.includes(row.type)) {
            const picker = pickerBy.get(String(row._id));
            return members.length && picker ? [{ _id: row._id, type: row.type, at: row.at, actors: members, picker }] : [];
        }

        if (Notification.RUIN_TYPES.includes(row.type)) {
            const ruin = {
                bet: row.ruin?.bet ?? 0,
                speed: row.ruin?.speed ?? 100,
                metres: row.ruin?.metres ?? 0,
                net: row.ruin?.net ?? 0,
                previous: row.ruin?.previous ?? 0,
            };
            return [{ _id: row._id, type: row.type, at: row.at, actors: members, amount: row.amount, ruin }];
        }

        // Catflix No Chill: a booster pack an admin gave them (for attending
        // `eventTitle`, or from the admin panel), and how many of that kind
        // they have to open. The admin may have left since.
        if (Notification.TRADE_TYPES.includes(row.type)) {
            const trade = tradeBy.get(String(row.trade));
            if (!trade) return [];
            return [{ _id: row._id, type: row.type, at: row.at, pinned: Boolean(row.pinned), actors: members, trade }];
        }

        // Football Mode: `actors[0]` started watching; who's watching now
        // (`watching`, without the reader: none if it's over) and what a goal
        // would pay with the reader watching too (`share`).
        if (row.type === "footballWatch") {
            return [{ _id: row._id, type: row.type, at: row.at, actors: members, watching: footballWatching?.names ?? [], share: footballWatching?.share ?? 0.01 }];
        }

        if (row.type === "packAward") {
            const kind = row.packKind ?? "blackGold";
            return [{ _id: row._id, type: row.type, at: row.at, actors: members, pack: { kind, unopened: packs[kind] ?? 0 }, eventTitle: row.note ?? null, ppp: row.amount ?? 0, freePlay: row.ticketType ?? null }];
        }

        // Nekomusume: Kitty Race: someone opened a race. Who's in it so far
        // (a spot each, up to `racers`), what it pays now and what it would
        // if they joined, and when it starts by itself.
        if (row.type === "kittyRaceInvite") {
            const race = raceBy.get(String(row.race));
            if (!race || !members.length) return [];
            const { CATFLIX, kittyRacePays } = require("../../shared/catflix/rules.js");
            const rules = CATFLIX.kittyRace;
            const entries = race.entries.map((entry) => ({ user: String(entry.user), username: entry.username, name: entry.name, skinId: entry.skinId ?? null }));
            return [{
                _id: row._id,
                type: row.type,
                at: row.at,
                actors: members,
                race: {
                    id: String(race._id),
                    entries,
                    spots: rules.racers,
                    joined: entries.some((entry) => entry.user === String(viewer._id)),
                    paysNow: kittyRacePays(entries.length),
                    paysIfJoined: kittyRacePays(entries.length + 1),
                    startsAt: new Date(race.createdAt.getTime() + rules.lobbyMinutes * 60 * 1000),
                },
            }];
        }

        // Catflix No Chill: a friend's cat stole for them, or theirs for a friend.
        if (Notification.CATFLIX_TYPES.includes(row.type)) {
            if (!members.length) return [];
            const catflix = { pet: row.catflix?.pet ? String(row.catflix.pet) : null, petName: row.catflix?.petName ?? "A cat", skinId: row.catflix?.skinId ?? null };
            return [{ _id: row._id, type: row.type, at: row.at, actors: members, amount: row.amount, catflix }];
        }

        // Box Office Crash: an invite into a room, and whether it's still open.
        if (row.type === "crashInvite") {
            const room = row.crash?.room ?? null;
            return [{ _id: row._id, type: row.type, at: row.at, actors: members, crash: { room, open: Boolean(room && getCrashRooms()?.isOpen(room)) } }];
        }

        // Box Office Crash: how the round went for them.
        if (row.type === "crashBigWin" || row.type === "crashResult") {
            const crash = { multiplier: row.crash?.multiplier ?? null, bet: row.crash?.bet ?? 0, net: row.crash?.net ?? 0, endedBy: row.crash?.endedBy ?? null };
            return [{ _id: row._id, type: row.type, at: row.at, actors: members, amount: row.amount, crash }];
        }

        if (row.type === "scratchWin" || row.type === "scratchJackpot") {
            return [{ _id: row._id, type: row.type, at: row.at, actors: members, amount: row.amount, tier: row.tier, ticketType: row.ticketType ?? null }];
        }

        // Double or Nothing: how the game went, as it ended.
        if (row.type === "doublePlay" || row.type === "doubleWin") {
            const game = doubleById.get(String(row.doubleGame));
            if (!game) return [];
            return [{
                _id: row._id,
                type: row.type,
                at: row.at,
                actors: members,
                amount: row.amount,
                game: {
                    bet: game.bet,
                    results: game.rounds.map((round) => round.result),
                    auto: game.rounds.some((round) => round.auto),
                    outcome: game.outcome,
                    payout: game.payout,
                    bonusWon: game.bonusWon,
                    newBet: game.newBet,
                    // On the Ban List or the Waiting List (only once the bonus
                    // pot's in play; always, before that rule).
                    listed: (game.outcome === "ban" || game.outcome === "wait") && game.listed !== false,
                },
            }];
        }

        if (row.type === "cut") {
            const cut = cutById.get(String(row.cut));
            return cut ? [{ _id: row._id, type: row.type, at: row.at, actors: members, cut }] : [];
        }

        if (row.type === "cutReply") {
            const cut = cutById.get(String(row.cut));
            if (!cut || !comment) return [];

            return [{
                _id: row._id,
                type: row.type,
                at: row.at,
                actors: members,
                cut: { _id: cut._id, text: cut.text },
                reply: { _id: comment._id, text: comment.text, toComment: Boolean(comment.parent) },
            }];
        }

        if (row.type === "pvp") {
            return [{ _id: row._id, type: row.type, at: row.at, actors: members, variant: row.variant ?? 0 }];
        }


        if (row.type === "follow") {
            return [{
                _id: row._id,
                type: row.type,
                at: row.at,
                actors: members,
                followingBack: following.has(String(members[0]._id)),
            }];
        }

        if (!review || (row.type === "reply" && !comment)) return [];

        return [{
            _id: row._id,
            type: row.type,
            at: row.at,
            review,
            actors: members,
            ...(comment && {
                reply: { _id: comment._id, text: comment.text, toComment: Boolean(comment.parent) },
            }),
        }];
    });
}

// The Farkle games between members they're playing right now, for the very
// top of the page: their turn first, then the rest, latest move first.
// Worked out fresh each time rather than stored as notifications, so it's
// always as the game is now. A game whose three days ran out is ended first
// (utils/farkle.js catchUp), so it doesn't show as still going.
async function ongoingGames(viewer) {
    const found = await FarkleMatch.find({ mode: "pvp", status: "active", "players.user": viewer._id }).lean();
    const going = [];
    for (const match of found) {
        const now = await catchUp(match);
        if (now.status === "active") going.push(now);
    }

    const yourTurnFirst = (a, b) => Number(b.current === b.mySeat) - Number(a.current === a.mySeat)
        || new Date(b.lastMoveAt) - new Date(a.lastMoveAt);
    return (await matchViews(going, viewer._id)).sort(yourTurnFirst);
}

// The same for the 8 Ball Pool games they're playing.
async function ongoingPool(viewer) {
    const found = await PoolMatch.find({ status: "active", "players.user": viewer._id }).select("-balls -lastShot").lean();
    const going = [];
    for (const game of found) {
        const now = await pool.catchUp(game);
        if (now.status === "active") going.push(now);
    }
    const yourTurnFirst = (a, b) => Number(b.current === b.mySeat) - Number(a.current === a.mySeat)
        || new Date(b.lastMoveAt) - new Date(a.lastMoveAt);
    return (await pool.matchViews(going, viewer._id)).sort(yourTurnFirst);
}

// The same for the Infinite Gomoku games they're playing.
async function ongoingGomoku(viewer) {
    const found = await GomokuMatch.find({ status: "active", "players.user": viewer._id }).lean();
    const going = [];
    for (const game of found) {
        const now = await gomoku.catchUp(game);
        if (now.status === "active") going.push(now);
    }

    const yourTurnFirst = (a, b) => Number(b.current === b.mySeat) - Number(a.current === a.mySeat)
        || new Date(b.lastMoveAt) - new Date(a.lastMoveAt);
    return (await gomoku.matchViews(going, viewer._id)).sort(yourTurnFirst);
}

// Unread jackpot notices, newest first, for just under the games: a
// jackpot is big news, so until it's been seen it doesn't wait in line.
async function unreadJackpots(viewer, since) {
    const rows = await Notification.find({ recipient: viewer._id, type: { $in: JACKPOT_TYPES }, at: { $gt: since } })
        .sort({ at: -1, _id: -1 })
        .limit(FEED_SIZE)
        .lean();
    return hydrate(rows, viewer);
}

// Promoted events they haven't seen yet (the Promote button, or a member
// screening made official: utils/notify.js), newest first, for the very top
// of the page. Events show with every filter, so these do too.
async function unseenPromotions(viewer, since) {
    const rows = await Notification.find({ recipient: viewer._id, type: "event", promoted: true, at: { $gt: since } })
        .sort({ at: -1, _id: -1 })
        .limit(FEED_SIZE)
        .lean();
    return hydrate(rows, viewer);
}

// When they last opened Notifications, as a date to compare with: anything
// newer is unread. Never opened counts as "the start of time".
const seenSince = (viewer) => viewer.notificationsSeenAt ?? new Date(0);

// ?skip=n&filter=all|events|reviews|cuts|games. { items, hasMore, next,
// background, filter }: `next` is the skip for the next page, `background`
// the member's Notifications background setting, and `filter` the one used
// (FEED_FILTERS above). The first page also brings:
//   promoted  promoted events they haven't seen yet, for the very top
//             (they're in `items` too, in date order: the page leaves
//             those out)
//   games     the Farkle games they're playing, near the very top (with
//             "all" and "games")
//   gomoku    the Infinite Gomoku games they're playing, with those
//   poker     the Kino Poker table while members are playing at it, beside
//             the games: who's there, and whether the reader is (table.js
//             liveFor), or null
//   jackpots  jackpot notices they haven't seen yet, just under the games
//             (they're in `items` too, in date order: the page leaves
//             those out); none with "events"
//   seenAt    when they last opened the page (null if never), and `now`,
//             for marking everything up to it seen (markSeen below)
//   crash     the open Box Office Crash rooms, with every filter but
//             "events", at the very top under anything only moderators and
//             admins get (games/crash/rooms.js lobbyView; the page keeps it
//             live)
// Moderators and admins also get `passwordResets` (whatever the filter: a
// member is waiting on them, in person) and `reports`, with "all" and
// "reviews": the open ones, above everything. In `items`, pinned notifications come first
// (Farkle challenges waiting on them), then the rest newest first.
async function getFeed(req, res) {
    const now = new Date();
    const skip = Math.min(parseOffset(req.query.skip), FEED_SIZE);
    const limit = Math.min(PAGE_SIZE, FEED_SIZE - skip);
    const filter = filterOf(req.query.filter);
    const mine = await feedQuery(req.user, filter);

    const [rows, total] = await Promise.all([
        limit > 0
            ? Notification.find(mine).sort({ pinned: -1, at: -1, _id: -1 }).skip(skip).limit(limit).lean()
            : [],
        Notification.countDocuments(mine),
    ]);

    res.json({
        items: await hydrate(rows, req.user),
        hasMore: skip + rows.length < Math.min(total, FEED_SIZE),
        next: skip + rows.length,
        background: req.user.feedBackground ?? "default",
        filter,
        // Only with the first page, so loading more never wipes them.
        ...(skip === 0 && {
            promoted: await unseenPromotions(req.user, seenSince(req.user)),
            games: filter === "all" || filter === "games" ? await ongoingGames(req.user) : [],
            gomoku: filter === "all" || filter === "games" ? await ongoingGomoku(req.user) : [],
            pool: filter === "all" || filter === "games" ? await ongoingPool(req.user) : [],
            poker: filter === "all" || filter === "games" ? (getPokerTable()?.liveFor(req.user._id) ?? null) : null,
            // Events is strictly events: no jackpots or Crash rooms up top.
            jackpots: filter === "events" ? [] : await unreadJackpots(req.user, seenSince(req.user)),
            crash: filter === "events" ? [] : (getCrashRooms()?.lobbyView() ?? []),
            seenAt: req.user.notificationsSeenAt ?? null,
            now,
        }),
        ...(skip === 0 && hasRole(req.user, "moderator") && {
            passwordResets: await openPasswordResets(req.user),
            reports: filter === "all" || filter === "reviews" ? await openReports(req.user) : [],
        }),
    });
}

// What lights up the bell in the nav: { unread, games }, with their own
// settings that change what the nav shows (extra, push, macro:
// utils/serialize.js ownSettings), so a change made on another device reaches this one. `unread`: anything
// new since they last opened Notifications (the bell glows purple).
// `games`: some of it is about games (it blinks red instead): a game
// notification, or a Farkle or Infinite Gomoku game that's come round to their turn. For
// moderators and admins, new reports and password reset requests count too. The nav asks every minute
// or so, so each check is a quick "is there
// at least one?" rather than loading anything.
async function getUnread(req, res) {
    const viewer = req.user;
    const since = seenSince(viewer);
    const newer = { recipient: viewer._id, at: { $gt: since } };

    const [gameNotice, yourTurn, yourGomokuTurn, yourPoolTurn] = await Promise.all([
        Notification.exists({ ...newer, type: { $in: Notification.GAME_TYPES } }),
        FarkleMatch.exists({
            mode: "pvp",
            status: "active",
            "players.user": viewer._id,
            lastMoveAt: { $gt: since },
            $expr: { $eq: [{ $arrayElemAt: ["$players.user", "$current"] }, viewer._id] },
        }),
        GomokuMatch.exists({
            status: "active",
            "players.user": viewer._id,
            lastMoveAt: { $gt: since },
            $expr: { $eq: [{ $arrayElemAt: ["$players.user", "$current"] }, viewer._id] },
        }),
        PoolMatch.exists({
            status: "active",
            "players.user": viewer._id,
            lastMoveAt: { $gt: since },
            $expr: { $eq: [{ $arrayElemAt: ["$players.user", "$current"] }, viewer._id] },
        }),
    ]);
    const games = Boolean(gameNotice || yourTurn || yourGomokuTurn || yourPoolTurn);

    let unread = games || Boolean(await Notification.exists({ ...newer, type: { $ne: "farkleTurn" } }));
    if (!unread && hasRole(viewer, "moderator")) {
        const [report, resets] = await Promise.all([
            Report.exists({ status: "open", createdAt: { $gt: since } }),
            openPasswordResets(viewer),
        ]);
        unread = Boolean(report) || resets.some((request) => request.at > since);
    }

    res.json({ unread, games, ...ownSettings(viewer) });
}

// { until }: they've opened Notifications, so everything up to `until` (the
// `now` their page came with) is seen. Never later than right now, and
// never earlier than it already was, so an old page can't make things
// unread again.
async function markSeen(req, res) {
    const now = new Date();
    const until = new Date(req.body?.until ?? now);
    const seenAt = Number.isNaN(until.getTime()) || until > now ? now : until;

    await User.updateOne(
        { _id: req.user._id, $or: [{ notificationsSeenAt: null }, { notificationsSeenAt: { $lt: seenAt } }] },
        { $set: { notificationsSeenAt: seenAt } }
    );
    res.json({ ok: true });
}

module.exports = { getFeed, getUnread, markSeen };
