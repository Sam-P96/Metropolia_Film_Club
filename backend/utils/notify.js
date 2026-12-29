const User = require("../models/userModel");
const Review = require("../models/reviewModel");
const Comment = require("../models/commentModel");
const Cut = require("../models/cutModel");
const Follow = require("../models/followModel");
const Notification = require("../models/notificationModel");

// A review is trending once it has more likes than this. It then goes out,
// once, to the Feed of every member who doesn't already follow its author.
const TRENDING_LIKES = 5;

// A cut is a viral take once it has this many likes. It then goes out,
// once, to every member's Feed. Matches VIRAL_LIKES in
// frontend/src/components/feed/FeedItem.jsx.
const VIRAL_LIKES = 5;

const VOTE_TYPES = ["like", "dislike"];
const FROM_ONE_MEMBER = [
    "review", "trending", "reply", "follow", "pvp", ...Object.values(Notification.EVENT_RSVP_TYPES), "cut", "cutReply", "gift", "scratchWin", "scratchJackpot",
    "doublePlay", "doubleWin", "slotTriple", "slotJackpot", "pokerWin", ...Notification.FARKLE_TYPES, ...Notification.GOMOKU_TYPES, ...Notification.POOL_TYPES, ...Notification.STEAL_TYPES,
    "loanJob", "loanRepay", "loanRepaid", "loanBorrowed", "quizWinner", ...Notification.CRASH_TYPES, ...Notification.FORREST_TYPES, ...Notification.SERPENT_TYPES, ...Notification.RUIN_TYPES,
    ...Notification.TRADE_TYPES, ...Notification.PICKER_TYPES, ...Notification.GYM_TYPES, ...Notification.MACRO_TYPES,
];

// The Farkle notifications that wait for the member to act, pinned to the
// top of their Notifications page. "farkleTurn" isn't sent any more (games
// being played show at the very top of Notifications by themselves:
// controllers/feedController.js), but is still cleared with the rest.
const FARKLE_PINNED = ["farkleChallenge", "farkleTurn"];

// How many lines a PvP announcement can be made with. Matches PVP_LINES in
// frontend/src/components/feed/FeedItem.jsx.
const PVP_LINES = 10;

// `voter` changed their vote on `review` (anything with _id and user) to
// "like", "dislike" or null. Likes and dislikes are grouped per review, so
// they come off whichever group they were in, and onto the new one at the
// front, which moves it to the top of the Feed. Voting on your own review
// tells nobody.
async function noteReviewVote(review, voter, vote) {
    if (String(review.user) === String(voter._id)) return;

    const group = { recipient: review.user, review: review._id };

    await Notification.updateMany(
        { ...group, type: { $in: VOTE_TYPES } },
        { $pull: { actors: voter._id } }
    );
    await Notification.deleteMany({ ...group, type: { $in: VOTE_TYPES }, actors: { $size: 0 } });

    if (vote) {
        await Notification.updateOne(
            { ...group, type: vote },
            { $push: { actors: { $each: [voter._id], $position: 0 } }, $set: { at: new Date() } },
            { upsert: true }
        );
    }
}

function sendToEach(recipients, notification) {
    if (recipients.length === 0) return null;
    return Notification.insertMany(recipients.map((recipient) => ({ ...notification, recipient })));
}

// A member posted a new review: tell everyone who follows them.
async function noteNewReview(review) {
    const followers = await Follow.find({ following: review.user }).distinct("follower");
    await sendToEach(followers, { type: "review", review: review._id, actors: [review.user] });
}

// After a like: if the review has just passed the trending line, mark it so
// it only goes out once, and send it to everyone but its author and the
// members who follow them (they got it as a new review).
async function noteTrending(reviewId) {
    const review = await Review.findOneAndUpdate(
        { _id: reviewId, trendingAt: null, likeCount: { $gt: TRENDING_LIKES } },
        { $set: { trendingAt: new Date() } },
        { timestamps: false }
    ).select("user").lean();

    if (!review) return;

    const [members, followers] = await Promise.all([
        User.find().distinct("_id"),
        Follow.find({ following: review.user }).distinct("follower"),
    ]);
    const skip = new Set([String(review.user), ...followers.map(String)]);

    await sendToEach(
        members.filter((id) => !skip.has(String(id))),
        { type: "trending", review: review._id, actors: [review.user] }
    );
}

// A new comment: tell whoever it answers. That's the comment it replies to,
// or the author of `subject` (the review, or the cut for a reply under a
// cut) for one straight under it. Not yourself.
async function noteReply(comment, subject) {
    const parent = comment.parent
        ? await Comment.findById(comment.parent).select("user").lean()
        : null;
    const recipient = parent ? parent.user : subject.user;

    if (!recipient || String(recipient) === String(comment.user)) return;

    await Notification.create({
        recipient,
        ...(comment.cut ? { type: "cutReply", cut: subject._id } : { type: "reply", review: subject._id }),
        comment: comment._id,
        actors: [comment.user],
    });
}

// `followerId` started following `followingId`. Unfollowing takes it back
// without a word, so following again doesn't leave two.
async function noteFollow(followerId, followingId) {
    await forgetFollow(followerId, followingId);
    await Notification.create({ recipient: followingId, type: "follow", actors: [followerId] });
}

function forgetFollow(followerId, followingId) {
    return Notification.deleteMany({ recipient: followingId, type: "follow", actors: followerId });
}

// `userId` turned PvP on: everyone else hears about it, each with a line
// picked at random. Any earlier announcement goes first, so switching PvP
// off and on can't pile them up.
async function noteEnabledPvp(userId) {
    await forgetPvp(userId);

    const members = await User.find({ _id: { $ne: userId } }).distinct("_id");
    if (members.length === 0) return;

    await Notification.insertMany(members.map((recipient) => ({
        recipient,
        type: "pvp",
        actors: [userId],
        variant: Math.floor(Math.random() * PVP_LINES),
    })));
}

// They turned PvP off again: the announcement quietly goes.
function forgetPvp(userId) {
    return Notification.deleteMany({ type: "pvp", actors: userId });
}

// A new event. A club event goes to every member, whoever posted it
// included. A member screening goes to its host, the members who follow
// them, and every moderator and admin (who look after screenings), each
// once.
async function noteNewEvent(event) {
    if (event.official !== false) {
        const members = await User.find().distinct("_id");
        await sendToEach(members, { type: "event", event: event._id, actors: [event.createdBy] });
        return;
    }

    const [followers, staff] = await Promise.all([
        Follow.find({ following: event.createdBy }).distinct("follower"),
        User.find({ role: { $in: ["moderator", "admin"] } }).distinct("_id"),
    ]);
    const recipients = [...new Map(
        [event.createdBy, ...followers, ...staff].map((id) => [String(id), id])
    ).values()];

    await sendToEach(recipients, { type: "event", event: event._id, actors: [event.createdBy] });
}

// A member screening made official is a new club event for every member
// who hasn't heard about it yet (its host and their followers have),
// whoever promoted it included. It's promoted: it waits at the top of their
// Notifications until they've seen it.
async function notePromotedEvent(event) {
    const [members, told] = await Promise.all([
        User.find().distinct("_id"),
        Notification.find({ type: "event", event: event._id }).distinct("recipient"),
    ]);
    const skip = new Set(told.map(String));

    await sendToEach(
        members.filter((id) => !skip.has(String(id))),
        { type: "event", event: event._id, actors: [event.createdBy], promoted: true }
    );
}

// The Promote button on an event's page: it goes out again, to every member
// for a club event, or for a member screening to its host and their
// followers. Whoever already had it loses the old one, so it shows once,
// and it waits at the top of their Notifications until they've seen it.
// Returns how many members it went to.
async function noteRepostedEvent(event) {
    let recipients;

    if (event.official !== false) {
        recipients = await User.find().distinct("_id");
    } else {
        // Looked up again so a host who has since deleted their account drops out.
        const followers = await Follow.find({ following: event.createdBy }).distinct("follower");
        recipients = await User.find({ _id: { $in: [event.createdBy, ...followers] } }).distinct("_id");
    }

    await Notification.deleteMany({ type: "event", event: event._id, recipient: { $in: recipients } });
    await sendToEach(recipients, { type: "event", event: event._id, actors: [event.createdBy], promoted: true });
    return recipients.length;
}

function forgetEvent(eventId) {
    return Notification.deleteMany({ event: eventId });
}

// Who hears about `userId` going to or being interested in an event: their
// followers, as far as their profile's privacy setting lets them see it (the
// rule in controllers/userControllers.js): every follower for a public
// profile, only friends (followers they follow back) for "friends", nobody
// for a private one, which event pages don't name either.
async function rsvpAudience(userId) {
    const member = await User.findById(userId).select("privacy").lean();
    const privacy = member?.privacy ?? "public";
    if (!member || privacy === "private") return [];

    const followers = await Follow.find({ following: userId }).distinct("follower");
    if (privacy === "public") return followers;

    const followedBack = new Set(
        (await Follow.find({ follower: userId, following: { $in: followers } }).distinct("following")).map(String)
    );
    return followers.filter((id) => followedBack.has(String(id)));
}

// `userId` pressed Attend or Interested on `eventId` (`rsvp`: "attending",
// "interested", or null for neither). Their followers hear (rsvpAudience),
// in place of whatever they'd heard from them about it before, so changing
// their mind never piles them up, and null quietly takes it back.
async function noteEventRsvp(eventId, userId, rsvp) {
    await forgetEventRsvp(eventId, userId);

    if (!Object.hasOwn(Notification.EVENT_RSVP_TYPES, rsvp ?? "")) return;
    const type = Notification.EVENT_RSVP_TYPES[rsvp];

    await sendToEach(await rsvpAudience(userId), { type, event: eventId, actors: [userId] });
}

function forgetEventRsvp(eventId, userId) {
    return Notification.deleteMany({
        type: { $in: Object.values(Notification.EVENT_RSVP_TYPES) },
        event: eventId,
        actors: userId,
    });
}

// A member posted a cut: it goes to everyone who follows them, and to them,
// so they see it went out (and can delete it from there). Replies under it
// go through noteReply.
async function noteNewCut(cut) {
    const followers = await Follow.find({ following: cut.user }).distinct("follower");
    await sendToEach([cut.user, ...followers], { type: "cut", cut: cut._id, actors: [cut.user] });
}

// After a like on a cut: if it has just reached the viral line, mark it so
// it only goes out once, and send it to every member, its author included,
// at the top of their Feed. Whoever had it already (its author and their
// followers) loses that copy, so it shows once.
async function noteViralCut(cutId) {
    const cut = await Cut.findOneAndUpdate(
        { _id: cutId, viralAt: null, likeCount: { $gte: VIRAL_LIKES } },
        { $set: { viralAt: new Date() } },
        { timestamps: false }
    ).select("user").lean();

    if (!cut) return;

    const members = await User.find().distinct("_id");
    await Notification.deleteMany({ type: "cut", cut: cut._id });
    await sendToEach(members, { type: "cut", cut: cut._id, actors: [cut.user] });
}

// A cut was deleted: it goes, and so do the replies to it.
function forgetCut(cutId) {
    return Notification.deleteMany({ cut: cutId });
}

// A review or comment was deleted, so its notifications go too.
function forgetReview(reviewId) {
    return Notification.deleteMany({ review: reviewId });
}

function forgetComment(commentId) {
    return Notification.deleteMany({ comment: commentId });
}

// The 12:00 payout gave `userId` `amount` PP. Yesterday's goes first, so
// there's only ever the latest one, not a month of them.
async function notePayout(userId, amount) {
    await Notification.deleteMany({ recipient: userId, type: "payout" });
    await Notification.create({ recipient: userId, type: "payout", amount });
}

// `fromId` gifted `toId` `amount` P-PP (utils/wallet.js giftPpp).
function noteGift(toId, fromId, amount) {
    return Notification.create({ recipient: toId, type: "gift", amount, actors: [fromId] });
}

// An admin sent them `amount` P-PP from the admin panel (utils/admin.js),
// with `note` if they wrote one.
function noteAdminGrant(toId, adminId, amount, note = "") {
    return Notification.create({ recipient: toId, type: "adminGrant", amount, actors: [adminId], ...(note && { note }) });
}

// Box Office Scratch (utils/scratch.js): `winnerId` won `tier` (its key)
// on a `ticketType` ticket, worth `amount`. Everyone who follows them hears
// about it.
async function noteScratchWin(winnerId, tier, amount, ticketType) {
    const followers = await Follow.find({ following: winnerId }).distinct("follower");
    await sendToEach(followers, { type: "scratchWin", tier, ticketType, amount, actors: [winnerId] });
}

// `winnerId` won the jackpot of Box Office Scratch's `ticketType` tickets,
// `amount` P-PP: every member hears about it, the winner included, like a
// club event.
async function noteScratchJackpot(winnerId, amount, ticketType) {
    const members = await User.find().distinct("_id");
    await sendToEach(members, { type: "scratchJackpot", ticketType, amount, actors: [winnerId] });
}

// The Daily Quiz's weekly draw (utils/quiz.js): `winnerId` won `amount`
// P-PP. Every member hears about it, the winner included.
async function noteQuizWinner(winnerId, amount) {
    const members = await User.find().distinct("_id");
    await sendToEach(members, { type: "quizWinner", amount, actors: [winnerId] });
}

// The Daily Quiz's 7 day streak: each of `userIds` played every quiz of
// the week, and gets `amount` P-PP.
function noteQuizStreak(userIds, amount) {
    return sendToEach(userIds, { type: "quizStreak", amount });
}

// A calendar event started (utils/siteEvents.js): every member hears about
// it. `type` is "blackFriday" or "doublePrizes".
async function noteSiteEvent(type) {
    const members = await User.find().distinct("_id");
    await sendToEach(members, { type });
}

// Box Office Scratch's Golden Rush started (utils/scratch.js
// goldenRushNotice): the one member picked hears when it runs, `from` to
// `to`, pinned to the top of their Notifications until it's over.
function noteGoldenRush(recipient, from, to) {
    return Notification.create({ recipient, type: "goldenRush", rush: { from, to, shared: "one" }, pinned: true });
}

// A Golden Rush an admin started on the Admin Event Page (utils/scratch.js
// startAdminRush), from `from` until an admin ends it (`to` null till
// then), pinned to the top of each recipient's Notifications. `shared`:
// "everyone" told, "some" (a few members), or "one" (only them).
function noteAdminRush(recipients, from, shared) {
    return sendToEach(recipients, { type: "goldenRush", rush: { from, to: null, shared }, pinned: true });
}

// An admin (`adminId`) awarded `recipient` a Catflix No Chill booster pack
// of `kind` (utils/catflix/awards.js): for attending the event called
// `eventTitle`, or from the admin panel (null). An event's award comes with
// `ppp` P-PP and a Box Office Scratch FREE PLAY ticket (`freePlay`, its
// ticket type), in this one notification.
function notePackAward(recipient, adminId, kind, eventTitle = null, { ppp = 0, freePlay = null } = {}) {
    return Notification.create({
        recipient,
        type: "packAward",
        actors: [adminId],
        packKind: kind,
        ...(eventTitle && { note: eventTitle }),
        ...(ppp > 0 && { amount: ppp }),
        ...(freePlay && { ticketType: freePlay }),
    });
}

// The Slot Machine (utils/slots.js): `playerId` tripled what they put in
// this session. Big news: every member hears about it, the player included.
async function noteSlotTriple(playerId) {
    const members = await User.find().distinct("_id");
    await sendToEach(members, { type: "slotTriple", actors: [playerId] });
}

// `playerId` hit the Slot Machine jackpot, winning `amount` on that spin.
// Every member hears about it, the player included.
async function noteSlotJackpot(playerId, amount) {
    const members = await User.find().distinct("_id");
    await sendToEach(members, { type: "slotJackpot", amount, actors: [playerId] });
}

// Kino Poker (games/poker/live.js): `winnerId` left the table `amount` P-PP
// up, having won `hands` hands, the best at a showdown `best` (or null).
// Every member hears about it, the winner included.
async function notePokerWin(winnerId, amount, { hands = 0, best = null } = {}) {
    const members = await User.find().distinct("_id");
    await sendToEach(members, { type: "pokerWin", amount, poker: { hands, best }, actors: [winnerId] });
}

// A game of Double or Nothing ended (utils/double.js). A win is big news:
// every member hears about it, the winner included, like the jackpot.
// Otherwise (the Ban List or the Waiting List), everyone who follows the
// player does.
async function noteDoubleResult(game) {
    if (game.outcome === "win") {
        const members = await User.find().distinct("_id");
        await sendToEach(members, {
            type: "doubleWin",
            doubleGame: game._id,
            amount: game.payout + game.bonusWon,
            actors: [game.userId],
        });
        return;
    }
    const followers = await Follow.find({ following: game.userId }).distinct("follower");
    await sendToEach(followers, { type: "doublePlay", doubleGame: game._id, actors: [game.userId] });
}

// A round of Box Office Crash ended (games/crash/rooms.js): how each player
// came out. A cash-out at 10x or more (CRASH_RULES.bigWinAt) is big news:
// every member hears about it, the player included. Otherwise everyone who
// follows the player hears what they won or lost. `players`: the round's,
// each { userId, bet, cashedAt (null if it crashed on them), payout:
// { total } }; `endedBy`: "crash", "cap" or "time".
async function noteCrashResults(players, endedBy) {
    const { CRASH_RULES } = require("../../shared/crash/rules.js");
    let members = null;
    for (const player of players) {
        if (!player.userId) continue;
        const total = player.payout?.total ?? 0;
        const crash = { multiplier: player.cashedAt, bet: player.bet, net: total - player.bet, endedBy };
        if (player.cashedAt !== null && player.cashedAt >= CRASH_RULES.bigWinAt) {
            members ??= await User.find().distinct("_id");
            await sendToEach(members, { type: "crashBigWin", amount: total, crash, actors: [player.userId] });
            continue;
        }
        const followers = await Follow.find({ following: player.userId }).distinct("follower");
        await sendToEach(followers, { type: "crashResult", amount: total, crash, actors: [player.userId] });
    }
}

// Box Office Crash (games/crash/rooms.js invite): `from` invited `to` into
// the room `roomId`. Their notification has Play and Spectate while the
// room is open.
async function noteCrashInvite(from, to, roomId) {
    await Notification.create({ recipient: to, type: "crashInvite", actors: [from], crash: { room: roomId } });
}

// Forrest Bounce (utils/forrest.js): a run cashed out. 5 times the entry
// or more (FORREST.bigWinTimes) is big news: every member hears it, the
// player included. Anything less goes to the player's followers: what came
// back, and what they won or lost on it.
async function noteForrestCashOut(run, total) {
    const { FORREST } = require("../../shared/forrest/rules.js");
    const big = run.cost > 0 && total >= FORREST.bigWinTimes * run.cost;
    const recipients = big ? await User.find().distinct("_id") : await Follow.find({ following: run.user }).distinct("follower");
    await sendToEach(recipients, {
        type: big ? "forrestBigWin" : "forrestCashOut",
        amount: total,
        forrest: { entry: run.cost, score: run.score, fruit: run.fruit, level: run.level, net: total - run.cost },
        actors: [run.user],
    });
}

// Forrest Bounce: a new best run, the site's (`site`) or their own. Every
// member hears it.
async function noteForrestBest(userId, { fruit, score, level, previous, site }) {
    const members = await User.find().distinct("_id");
    await sendToEach(members, { type: site ? "forrestRecord" : "forrestBest", forrest: { fruit, score, level, previous }, actors: [userId] });
}

// Favourite Film Picker (utils/picker.js): `userId` finished their Rank All
// or Rank MCU (`scope`), with `films` films in it: the first time, or again
// after Rank Again. Their friends (members they follow who follow them
// back) hear it, unless their profile is private. Each friend only ever
// has one about each of their rankings: finishing again updates it and
// brings it back to the top, but at most once a day (PICKER_RENOTE_MS), so
// ranking a few films over and over can't flood anyone's Notifications.
// Whether a friend sees the ranking is decided when their Feed is drawn
// (utils/picker.js noticeViews).
const PICKER_RENOTE_MS = 24 * 60 * 60 * 1000;
// Rank With Friends (utils/pickerFriends.js): `ownerId` made a ranking
// (`groupId`) and invited `recipients` to it.
function notePickerInvite(recipients, ownerId, groupId) {
    return sendToEach(recipients, { type: "pickerInvite", actors: [ownerId], pickerGroup: groupId });
}

async function notePickerDone(userId, scope, films) {
    const user = await User.findById(userId).select("privacy").lean();
    if (!user || user.privacy === "private") return;
    const [following, followers] = await Promise.all([
        Follow.find({ follower: userId }).distinct("following"),
        Follow.find({ following: userId }).distinct("follower"),
    ]);
    const back = new Set(followers.map(String));
    const friends = following.filter((id) => back.has(String(id)));
    if (!friends.length) return;

    const now = new Date();
    const about = { type: "pickerDone", actors: [userId], "picker.scope": scope };
    // Theirs from more than a day ago come back to the top.
    await Notification.updateMany({ ...about, recipient: { $in: friends }, at: { $lt: new Date(now - PICKER_RENOTE_MS) } }, { $set: { at: now } });
    await Notification.bulkWrite(
        friends.map((recipient) => ({
            updateOne: {
                filter: { ...about, recipient },
                update: { $set: { "picker.films": films }, $setOnInsert: { at: now } },
                upsert: true,
            },
        }))
    );
}

// Wormhole Serpent (utils/serpent.js), as Forrest Bounce's: a run cashed
// out. 5 times the bet or more (SERPENT.bigWinTimes) is big news: every
// member hears it, the player included. Anything less goes to the player's
// followers: what came back, and what they won or lost on it.
async function noteSerpentCashOut(run, total) {
    const { SERPENT } = require("../../shared/serpent/rules.js");
    const big = run.bet > 0 && total >= SERPENT.bigWinTimes * run.bet;
    const recipients = big ? await User.find().distinct("_id") : await Follow.find({ following: run.user }).distinct("follower");
    await sendToEach(recipients, {
        type: big ? "serpentBigWin" : "serpentCashOut",
        amount: total,
        serpent: { bet: run.bet, length: run.length, net: total - run.bet },
        actors: [run.user],
    });
}

// Wormhole Serpent: a new longest length, the site's (`site`) or their
// own. Every member hears it.
async function noteSerpentBest(userId, { length, previous, site }) {
    const members = await User.find().distinct("_id");
    await sendToEach(members, { type: site ? "serpentRecord" : "serpentBest", serpent: { length, previous }, actors: [userId] });
}

// Wormhole Serpent: an Endurance Mode round's pot won (utils/serpent.js
// settleEnduranceRounds), with the longest serpent of `players`. Every
// member hears it, the winner included.
async function noteSerpentEnduranceWin(userId, { pot, length, players }) {
    const members = await User.find().distinct("_id");
    await sendToEach(members, { type: "serpentEndurance", amount: pot, serpent: { length, players }, actors: [userId] });
}

// Catflix No Chill's Ruin Run (utils/catflix/ruinRun.js), as Forrest
// Bounce's: a run cashed out. 5 times the bet or more (ruinRun.bigWinTimes)
// is big news: every member hears it, the player included. Anything less
// goes to the player's followers: what came back, and what they won or
// lost on it.
async function noteRuinCashOut(run, total) {
    const { CATFLIX } = require("../../shared/catflix/rules.js");
    const big = run.bet > 0 && total >= CATFLIX.ruinRun.bigWinTimes * run.bet;
    const recipients = big ? await User.find().distinct("_id") : await Follow.find({ following: run.user }).distinct("follower");
    await sendToEach(recipients, {
        type: big ? "ruinBigWin" : "ruinCashOut",
        amount: total,
        ruin: { bet: run.bet, speed: run.speed, metres: run.metres, net: total - run.bet },
        actors: [run.user],
    });
}

// Ruin Run: a new best speed, the site's (`site`) or their own. Every
// member hears it.
async function noteRuinBest(userId, { speed, metres, previous, site }) {
    const members = await User.find().distinct("_id");
    await sendToEach(members, { type: site ? "ruinRecord" : "ruinBest", ruin: { speed, metres, previous }, actors: [userId] });
}

// Steal and Defend (utils/steal/attacks.js). `attackerId` has started an
// attack on `victimId`: they hear about it straight away, so there's time
// to swap items.
function noteStealAttacked(victimId, attackerId, attackId) {
    return Notification.create({ recipient: victimId, type: "stealAttacked", stealAttack: attackId, actors: [attackerId] });
}

// The attack is over: the "attack started" notice goes, and both players
// hear how it ended. Only the two of them ever hear about a failure.
async function noteStealResult(attack) {
    await Notification.deleteMany({ stealAttack: attack._id, type: "stealAttacked" });
    const actors = [attack.attacker, attack.victim];
    await Notification.insertMany([
        { recipient: attack.attacker, type: "stealResult", stealAttack: attack._id, actors },
        { recipient: attack.victim, type: "stealResult", stealAttack: attack._id, actors },
    ]);
}

// A Critical Hit: every member hears about it, in gold, like a jackpot.
async function noteStealCrit(attack) {
    const members = await User.find().distinct("_id");
    await sendToEach(members, {
        type: "stealCrit",
        stealAttack: attack._id,
        amount: attack.amounts?.attackerGot ?? 0,
        actors: [attack.attacker, attack.victim],
    });
}

function forgetStealAttacks(attackIds) {
    return Notification.deleteMany({ stealAttack: { $in: attackIds } });
}

// Loan Shark (utils/loanShark/). Kaveri took `amount` of their
// daily PP for King Loan Shark, with line `variant`
// (shared/loanShark/lines.js), `left` still owed. `cleared`: that was the
// last of it, told with its own line.
function noteLoanCollector(userId, amount, left, variant, cleared) {
    return Notification.create({
        recipient: userId,
        type: "loanCollector",
        amount,
        variant: cleared ? null : variant,
        loan: { left, cleared },
    });
}

// They missed a shark payment, and the rate is now `rate`%.
function noteLoanMissed(userId, rate, left) {
    return Notification.create({ recipient: userId, type: "loanMissed", loan: { rate, left } });
}

// `doerId` did one of their jobs (`job`: review, dislike or steal), taking
// `amount` off their shark debt, `left` still owed.
function noteLoanJob(userId, doerId, job, amount, left) {
    return Notification.create({ recipient: userId, type: "loanJob", amount, actors: [doerId], loan: { job, left } });
}

// `amount` went to `lenderId` from the borrower: out of their 12:00 payout
// (`auto`), or paid off early. `left` still owed to them.
function noteLoanRepay(borrowerId, lenderId, amount, left, auto) {
    return Notification.create({ recipient: borrowerId, type: "loanRepay", amount, actors: [lenderId], loan: { left, auto } });
}

// `borrowerId` paid the lender back: `amount` P-PP to them after `tax`
// income tax, `left` still owed.
function noteLoanRepaid(lenderId, borrowerId, amount, tax, left, auto) {
    return Notification.create({ recipient: lenderId, type: "loanRepaid", amount, actors: [borrowerId], loan: { tax, left, auto } });
}

// `borrowerId` borrowed `amount` PP from one of the lender's offers.
function noteLoanBorrowed(lenderId, borrowerId, amount) {
    return Notification.create({ recipient: lenderId, type: "loanBorrowed", amount, actors: [borrowerId] });
}

// A Loan Shark job's dislike came off again, so it leaves the review
// author's dislike notification too.
async function forgetDislike(reviewId, voterId) {
    const group = { review: reviewId, type: "dislike" };
    await Notification.updateMany(group, { $pull: { actors: voterId } });
    await Notification.deleteMany({ ...group, actors: { $size: 0 } });
}

// Farkle between members (utils/farkle.js). A challenge waiting on someone
// is pinned: it sits at the top of their Notifications until they answer.
// Each new one for a game takes the place of the last, so there's only
// ever one. Games being played aren't notifications at all: the
// Notifications page lists them above everything, as they are right now.
function unpinFarkle(matchId) {
    return Notification.deleteMany({ match: matchId, type: { $in: FARKLE_PINNED } });
}

// The terms on the table (match.offer) are waiting on `offer.to`.
async function noteFarkleChallenge(match) {
    await unpinFarkle(match._id);
    await Notification.create({
        recipient: match.offer.to,
        type: "farkleChallenge",
        match: match._id,
        actors: [match.offer.by],
        pinned: true,
    });
}

// The challenge was answered, or wasn't: its pinned notice goes, and with
// a `type` ("farkleAccepted", "farkleDeclined", "farkleExpired"), `to`
// hears about it from `from`.
async function noteFarkleAnswer(match, type = null, to = null, from = null) {
    await unpinFarkle(match._id);
    if (type) await Notification.create({ recipient: to, type, match: match._id, actors: [from] });
}

// The game is over: the pinned notice goes, and each player hears how it
// ended, except `skip` (a member who has just left the club).
async function noteFarkleOver(match, skip = null) {
    await unpinFarkle(match._id);

    const [first, second] = match.players.map((player) => player.user);
    const notes = [
        { recipient: first, actors: [second] },
        { recipient: second, actors: [first] },
    ].filter((note) => note.recipient && String(note.recipient) !== String(skip));

    if (notes.length === 0) return;
    await Notification.insertMany(notes.map((note) => ({ ...note, type: "farkleOver", match: match._id })));
}

// The game is over: everyone who follows either player hears who won how
// much from whom, once each, even if they follow both (then `actors` has
// both). Not the players themselves, who got farkleOver, and nothing about
// `skip`, a member who has just left the club.
async function noteFarkleResult(match, skip = null) {
    const players = match.players.map((player) => player.user).filter(Boolean);
    const followed = players.filter((id) => String(id) !== String(skip));
    if (followed.length === 0) return;

    const isPlayer = new Set(players.map(String));
    const follows = await Follow.find({ following: { $in: followed } }).select("follower following").lean();

    const notes = new Map();
    for (const follow of follows) {
        if (isPlayer.has(String(follow.follower))) continue;
        const note = notes.get(String(follow.follower)) ?? { recipient: follow.follower, actors: [] };
        note.actors.push(follow.following);
        notes.set(String(follow.follower), note);
    }

    if (notes.size === 0) return;
    await Notification.insertMany([...notes.values()].map((note) => ({ ...note, type: "farkleResult", match: match._id })));
}

// A game that never got going was deleted.
function forgetFarkleMatch(matchId) {
    return Notification.deleteMany({ match: matchId });
}

// Infinite Gomoku between members (utils/gomoku.js), the same way as
// Farkle: a challenge waiting on someone is pinned until they answer, and
// each new one for a game takes the place of the last. Games being played
// aren't notifications: the Notifications page lists them at the top.
function unpinGomoku(gameId) {
    return Notification.deleteMany({ gomoku: gameId, type: "gomokuChallenge" });
}

// The terms on the table (game.offer) are waiting on `offer.to`.
async function noteGomokuChallenge(game) {
    await unpinGomoku(game._id);
    await Notification.create({
        recipient: game.offer.to,
        type: "gomokuChallenge",
        gomoku: game._id,
        actors: [game.offer.by],
        pinned: true,
    });
}

// The challenge was answered, or wasn't: its pinned notice goes, and with
// a `type` ("gomokuAccepted", "gomokuDeclined", "gomokuExpired"), `to`
// hears about it from `from`.
async function noteGomokuAnswer(game, type = null, to = null, from = null) {
    await unpinGomoku(game._id);
    if (type) await Notification.create({ recipient: to, type, gomoku: game._id, actors: [from] });
}

// The game is over: each player hears how it ended, except `skip` (a
// member who has just left the club).
async function noteGomokuOver(game, skip = null) {
    await unpinGomoku(game._id);
    const [first, second] = game.players.map((player) => player.user);
    const notes = [
        { recipient: first, actors: [second] },
        { recipient: second, actors: [first] },
    ].filter((note) => note.recipient && String(note.recipient) !== String(skip));

    if (notes.length === 0) return;
    await Notification.insertMany(notes.map((note) => ({ ...note, type: "gomokuOver", gomoku: game._id })));
}

// A game played for points is over, and someone won it: everyone who
// follows either player hears who won how much from whom, once each (both
// in `actors` if they follow both). Not the players, and nothing about
// `skip`. Games For Fun and draws stay between the two of them.
async function noteGomokuResult(game, skip = null) {
    if (!(game.stake > 0) || game.winner === null || game.winner === undefined) return;

    const players = game.players.map((player) => player.user).filter(Boolean);
    const followed = players.filter((id) => String(id) !== String(skip));
    if (followed.length === 0) return;

    const isPlayer = new Set(players.map(String));
    const follows = await Follow.find({ following: { $in: followed } }).select("follower following").lean();

    const notes = new Map();
    for (const follow of follows) {
        if (isPlayer.has(String(follow.follower))) continue;
        const note = notes.get(String(follow.follower)) ?? { recipient: follow.follower, actors: [] };
        note.actors.push(follow.following);
        notes.set(String(follow.follower), note);
    }

    if (notes.size === 0) return;
    await Notification.insertMany([...notes.values()].map((note) => ({ ...note, type: "gomokuResult", gomoku: game._id })));
}

// A game that never got going was deleted.
function forgetGomokuMatch(gameId) {
    return Notification.deleteMany({ gomoku: gameId });
}

// 8 Ball Pool between members (utils/pool.js), the same way as Infinite
// Gomoku: a challenge waiting on someone is pinned until they answer, and
// each new one for a game takes the place of the last. Games being played
// aren't notifications: the Notifications page lists them at the top.
function unpinPool(gameId) {
    return Notification.deleteMany({ pool: gameId, type: "poolChallenge" });
}

// The terms on the table (game.offer) are waiting on `offer.to`.
async function notePoolChallenge(game) {
    await unpinPool(game._id);
    await Notification.create({ recipient: game.offer.to, type: "poolChallenge", pool: game._id, actors: [game.offer.by], pinned: true });
}

// The challenge was answered, or wasn't: its pinned notice goes, and with
// a `type` ("poolAccepted", "poolDeclined", "poolExpired"), `to` hears
// about it from `from`.
async function notePoolAnswer(game, type = null, to = null, from = null) {
    await unpinPool(game._id);
    if (type) await Notification.create({ recipient: to, type, pool: game._id, actors: [from] });
}

// Everyone who follows a player of `game` and isn't playing in it, once
// each, with the players they follow: [{ recipient, actors }]. Nothing
// about `skip` (a member who has just left the club).
async function poolFollowers(game, skip = null) {
    const players = game.players.map((player) => player.user).filter(Boolean);
    const followed = players.filter((id) => String(id) !== String(skip));
    if (followed.length === 0) return [];

    const isPlayer = new Set(players.map(String));
    const follows = await Follow.find({ following: { $in: followed } }).select("follower following").lean();
    const notes = new Map();
    for (const follow of follows) {
        if (isPlayer.has(String(follow.follower))) continue;
        const note = notes.get(String(follow.follower)) ?? { recipient: follow.follower, actors: [] };
        note.actors.push(follow.following);
        notes.set(String(follow.follower), note);
    }
    return [...notes.values()];
}

// A game has started: everyone who follows either player hears they can
// watch it, and bet on it.
async function notePoolLive(game) {
    const notes = await poolFollowers(game);
    if (notes.length === 0) return;
    await Notification.insertMany(notes.map((note) => ({ ...note, type: "poolLive", pool: game._id })));
}

// The game is over: each player hears how it ended, except `skip`, and
// the "watch it" notices about it go.
async function notePoolOver(game, skip = null) {
    await unpinPool(game._id);
    await Notification.deleteMany({ pool: game._id, type: "poolLive" });
    const [first, second] = game.players.map((player) => player.user);
    const notes = [
        { recipient: first, actors: [second] },
        { recipient: second, actors: [first] },
    ].filter((note) => note.recipient && String(note.recipient) !== String(skip));

    if (notes.length === 0) return;
    await Notification.insertMany(notes.map((note) => ({ ...note, type: "poolOver", pool: game._id })));
}

// A game played for points is over: everyone who follows either player
// hears who won how much from whom. Games For Fun stay between the two.
async function notePoolResult(game, skip = null) {
    if (!(game.stake > 0) || game.winner === null || game.winner === undefined) return;
    const notes = await poolFollowers(game, skip);
    if (notes.length === 0) return;
    await Notification.insertMany(notes.map((note) => ({ ...note, type: "poolResult", pool: game._id })));
}

// A bet on someone else's game (utils/poolBets.js): `type` is
// "poolBetTaken", "poolBetWon", "poolBetLost" or "poolBetBack"; `to` hears
// about `amount`, and `from` is the member on the other side, if any.
function notePoolBet(type, to, gameId, amount, from = null) {
    return Notification.create({ recipient: to, type, pool: gameId, amount, actors: from ? [from] : [] });
}

// A game that never got going was deleted.
function forgetPoolMatch(gameId) {
    return Notification.deleteMany({ pool: gameId });
}

// An account was deleted: their own Feed, everything about their reviews
// and cuts, the notifications they set off, and their name in vote groups.
async function forgetMember(userId, reviewIds, cutIds = []) {
    await Notification.deleteMany({
        $or: [
            { recipient: userId },
            { review: { $in: reviewIds } },
            { cut: { $in: cutIds } },
            { type: { $in: FROM_ONE_MEMBER }, actors: userId },
        ],
    });
    await Notification.updateMany({ actors: userId }, { $pull: { actors: userId } });
    await Notification.deleteMany({ type: { $in: VOTE_TYPES }, actors: { $size: 0 } });
}

// Catflix No Chill (utils/catflix/gifts.js): `pet`, `ownerId`'s cat,
// brought `friendId` a gift of `amount` P-PP (new points: nothing came out
// of the owner's wallet). The friend hears, with the cat.
function noteCatflixGift({ ownerId, friendId, pet, amount }) {
    const catflix = { pet: pet._id, petName: pet.name, skinId: pet.skinId };
    return Notification.create({ recipient: friendId, type: "catflixGift", amount, catflix, actors: [ownerId] });
}

// Football Mode (utils/catflix/football.js): `recipient`'s cat `pet` ({
// _id, name, skinId }) was on the team that scored, which paid them
// `amount` P-PP (0 with no daily PP). Each member has one Football Mode
// notification, not one a goal: it grows with every goal (`amount`: all
// it's paid them, `football.goals`: how many goals, `football.last` and
// the rest: the latest), and comes back to the top of their Notifications,
// and to their phone, at most once every `noticeEveryMs`
// (shared/catflix/rules.js football), so a match full of goals doesn't
// buzz them for each one.
async function noteFootballGoal(recipient, { pet, amount, match, map, score, team, scorer, own = false, now = new Date() }) {
    const { CATFLIX } = require("../../shared/catflix/rules.js");
    const filter = { recipient, type: "footballGoal" };
    const before = await Notification.findOne(filter).select("at").lean();
    const again = !before || now - before.at >= CATFLIX.football.noticeEveryMs;
    await Notification.updateOne(
        filter,
        {
            $inc: { amount, "football.goals": 1 },
            $set: {
                catflix: { pet: pet._id, petName: pet.name, skinId: pet.skinId },
                "football.match": match,
                "football.map": map,
                "football.score": score,
                "football.team": team,
                "football.scorer": scorer,
                "football.own": own,
                "football.last": amount,
                "football.lastAt": now,
                ...(again ? { at: now } : {}),
            },
        },
        { upsert: true }
    );
}

// Football Mode: `watcherId` has just started watching (and `watching`,
// the ids of everyone else watching now, already were). Everyone else is
// asked to come and watch with them: one notification each, which says who
// started watching last (the feed shows who's watching right then), and
// comes back to the top of their Notifications, and to their phone, at
// most once every `noticeEveryMs` (shared/catflix/rules.js football).
async function noteFootballWatching(watcherId, watching = [], now = new Date()) {
    const { CATFLIX } = require("../../shared/catflix/rules.js");
    const others = await User.find({ _id: { $nin: [watcherId, ...watching] } }).distinct("_id");
    if (others.length === 0) return;
    const type = "footballWatch";
    const recent = new Date(now.getTime() - CATFLIX.football.noticeEveryMs);
    // Told within the hour: who it is now, but not to the top again.
    await Notification.updateMany({ type, recipient: { $in: others }, at: { $gt: recent } }, { $set: { actors: [watcherId] } });
    // The rest: back to the top (and their phones).
    await Notification.updateMany({ type, recipient: { $in: others }, at: { $lte: recent } }, { $set: { actors: [watcherId], at: now } });
    const told = new Set((await Notification.find({ type, recipient: { $in: others } }).distinct("recipient")).map(String));
    await sendToEach(
        others.filter((id) => !told.has(String(id))),
        { type, actors: [watcherId], at: now }
    );
}

// Football Mode's watch streak (utils/catflix/football.js): `recipient`
// watched long enough 3 days in a row, and got a `kind` booster pack.
function noteFootballStreak(recipient, kind, now = new Date()) {
    return Notification.create({ recipient, type: "footballStreak", packKind: kind, at: now });
}

// Nekomusume: Kitty Race (utils/catflix/kittyRace.js): `hostId` opened
// `raceId` for others to join. Every other member hears, asked to join.
async function noteKittyRaceInvite(hostId, raceId) {
    const members = await User.find({ _id: { $ne: hostId } }).distinct("_id");
    await sendToEach(members, { type: "kittyRaceInvite", race: raceId, actors: [hostId] });
}

// The race has started or been called off: nobody can join it any more.
function forgetKittyRaceInvites(raceId) {
    return Notification.deleteMany({ type: "kittyRaceInvite", race: raceId });
}

module.exports = {
    notePickerDone,
    notePickerInvite,
    noteCatflixGift,
    noteFootballGoal,
    noteFootballWatching,
    noteFootballStreak,
    noteKittyRaceInvite,
    forgetKittyRaceInvites,
    noteForrestCashOut,
    noteForrestBest,
    noteSerpentCashOut,
    noteSerpentBest,
    noteSerpentEnduranceWin,
    noteRuinCashOut,
    noteRuinBest,
    noteCrashResults,
    noteCrashInvite,
    TRENDING_LIKES,
    VIRAL_LIKES,
    noteReviewVote,
    noteNewReview,
    noteTrending,
    noteReply,
    noteFollow,
    forgetFollow,
    noteNewEvent,
    notePromotedEvent,
    noteRepostedEvent,
    noteEnabledPvp,
    forgetPvp,
    forgetEvent,
    noteEventRsvp,
    forgetReview,
    forgetComment,
    noteNewCut,
    noteViralCut,
    forgetCut,
    forgetMember,
    notePayout,
    noteGift,
    noteAdminGrant,
    noteScratchWin,
    noteScratchJackpot,
    noteSlotTriple,
    noteSlotJackpot,
    noteQuizWinner,
    noteQuizStreak,
    noteSiteEvent,
    noteGoldenRush,
    noteAdminRush,
    notePackAward,
    noteDoubleResult,
    notePokerWin,
    noteStealAttacked,
    noteStealResult,
    noteStealCrit,
    forgetStealAttacks,
    noteFarkleChallenge,
    noteFarkleAnswer,
    noteFarkleOver,
    noteFarkleResult,
    forgetFarkleMatch,
    notePoolChallenge,
    notePoolAnswer,
    notePoolLive,
    notePoolOver,
    notePoolResult,
    notePoolBet,
    forgetPoolMatch,
    noteGomokuChallenge,
    noteGomokuAnswer,
    noteGomokuOver,
    noteGomokuResult,
    forgetGomokuMatch,
    noteLoanCollector,
    noteLoanMissed,
    noteLoanJob,
    noteLoanRepay,
    noteLoanRepaid,
    noteLoanBorrowed,
    forgetDislike,
};
