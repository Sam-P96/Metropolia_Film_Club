const mongoose = require("mongoose");

const Schema = mongoose.Schema;

// MongoDB deletes a notification this long after its last activity. The
// reviews and comments it points at stay.
const KEEP_FOR_DAYS = 90;

// One entry in a member's Feed.
//   like / dislike  votes on their review: one per review and kind, with
//                   everyone who voted in `actors`, newest first.
//   review          someone they follow (`actors[0]`) posted `review`.
//   trending        `review`, by someone they don't follow, passed the
//                   trending line (see utils/notify.js).
//   reply           `actors[0]` wrote `comment`, straight under their review
//                   or under one of their comments.
//   follow          `actors[0]` started following them. No review; it goes
//                   again if they unfollow.
//   pvp             `actors[0]` turned PvP on. `variant` picks the line it's
//                   announced with (frontend/src/components/feed/FeedItem.jsx).
//                   It goes again if they turn PvP off. No review.
//   event           `event` was posted: a club event (to every member, its
//                   poster included) or a
//                   member screening by `actors[0]`: to its host, their
//                   followers, and moderators and admins. The event page's
//                   Promote button sends it again, in place of the old one,
//                   and so does a member screening being made official, to
//                   whoever hadn't had it: those are `promoted`, and wait at
//                   the top of Notifications until they've been seen.
//                   No review.
//   eventAttending  `actors[0]`, whom they follow, is going to `event`
//   eventInterested `actors[0]`, whom they follow, is interested in `event`
//                   (EVENT_RSVP_TYPES below)
//   cut             `actors[0]` posted `cut`: to them and their followers,
//                   and once it goes viral, to every member in place of
//                   the one they had. No review.
//   cutReply        `actors[0]` wrote `comment`, straight under their `cut`
//                   or under one of their replies there. No review.
//   payout          the 12:00 payout gave them `amount` PP. Each day's
//                   replaces the one before. No review, no actors.
//   gift            `actors[0]` gifted them `amount` P-PP ("Gift PP" in the
//                   Wallet). No review.
//   scratchWin      `actors[0]`, whom they follow, won `tier` (a key in
//                   shared/scratch/config.js) on a Box Office Scratch
//                   `ticketType` ticket: `amount` P-PP, or for the refund
//                   tier, the ticket price back.
//   scratchJackpot  `actors[0]` won the jackpot of Box Office Scratch's
//                   `ticketType` tickets, `amount` P-PP. Goes to every member.
//                   Both: no `ticketType` means Standard (from before there
//                   were ticket types).
//   doublePlay      `actors[0]`, whom they follow, played Double or Nothing
//                   and didn't win (`doubleGame`: how it went).
//   doubleWin       `actors[0]` won Double or Nothing: `amount` P-PP in all,
//                   the bonus pot included (`doubleGame`: how it went).
//                   Goes to every member, the winner included.
//   slotTriple      `actors[0]` tripled the credits they put in the Slot
//                   Machine this session. Goes to every member.
//   slotJackpot     `actors[0]` hit the Slot Machine jackpot, winning
//                   `amount` PP on that spin. Goes to every member.
//   pokerWin        `actors[0]` left the Kino Poker table `amount` P-PP up
//                   (`poker`: how many hands they won, and their best at a
//                   showdown, or null). Goes to every member, the winner
//                   included.
// Farkle against `actors[0]`, about `match` (utils/notify.js). No review.
//   farkleChallenge  their challenge or counter, waiting on an answer. Pinned.
//   farkleTurn       no longer sent: games being played are listed at the
//                    top of Notifications by the page itself
//   farkleAccepted   they accepted your challenge: the game's on
//   farkleDeclined   they turned your challenge down
//   farkleExpired    your challenge to them went unanswered for three days
//   farkleOver       the game ended: `match` says who won and how
//   farkleResult     a game ended for a member you follow (`actors`: the
//                    one you follow, or both if you follow both): who won
//                    how much from whom. Against the bot too.
const FARKLE_TYPES = ["farkleChallenge", "farkleTurn", "farkleAccepted", "farkleDeclined", "farkleExpired", "farkleOver", "farkleResult"];

// Infinite Gomoku against `actors[0]`, about `gomoku` (utils/notify.js),
// the same as Farkle's. No review.
//   gomokuChallenge  their challenge or counter, waiting on an answer. Pinned.
//   gomokuAccepted   they accepted your challenge: the game's on
//   gomokuDeclined   they turned your challenge down
//   gomokuExpired    your challenge to them went unanswered for three days
//   gomokuOver       the game ended: `gomoku` says who won and how
//   gomokuResult     a game for points ended for a member you follow
//                    (`actors`: the one you follow, or both)
const GOMOKU_TYPES = ["gomokuChallenge", "gomokuAccepted", "gomokuDeclined", "gomokuExpired", "gomokuOver", "gomokuResult"];

// Steal and Defend (utils/steal/), about `stealAttack`. No review.
//   stealAttacked  `actors[0]` has started an attack on them: there's still
//                  time to swap items
//   stealResult    an attack they were in ended (`actors`: the attacker,
//                  then the defender): success, failure or fizzle. Only the
//                  two of them hear about a failure.
//   stealCrit      `actors[0]` landed a Critical Hit on `actors[1]`,
//                  winning `amount` P-PP. Goes to every member, in gold.
//   stealFlag      for admins: the game spotted something suspicious
//                  (`stealFlag`, with the members in `actors`)
const STEAL_TYPES = ["stealAttacked", "stealResult", "stealCrit", "stealFlag"];

// Loan Shark (utils/loanShark/), with the numbers in `amount` and `loan`.
// No review.
//   loanCollector  Kaveri took `amount` of their daily PP for King
//                  Loan Shark; `loan.left` still owed (`loan.cleared`: that
//                  was the last of it). `variant` is the line it's told with
//                  (shared/loanShark/lines.js).
//   loanMissed     they missed a shark payment: the rate is now `loan.rate`%
//   loanJob        a job was done (`actors[0]` did it; `loan.job` which
//                  kind): `amount` off their shark debt, `loan.left` left
//   loanRepay      `amount` of their payout went to `actors[0]`, whom they
//                  owe (`loan.auto`), or they paid it all off early;
//                  `loan.left` still owed to them
//   loanRepaid     `actors[0]` paid them back: `amount` P-PP to them, after
//                  `loan.tax` income tax; `loan.left` still owed
//   loanBorrowed   `actors[0]` borrowed `amount` PP from their offer
const LOAN_TYPES = ["loanCollector", "loanMissed", "loanJob", "loanRepay", "loanRepaid", "loanBorrowed"];

// 8 Ball Pool against `actors[0]`, about `pool` (utils/notify.js), the
// same as Infinite Gomoku's, and the crowd's bets on a game. No review.
//   poolChallenge  their challenge or counter, waiting on an answer. Pinned.
//   poolAccepted   they accepted your challenge: the game's on
//   poolDeclined   they turned your challenge down
//   poolExpired    your challenge to them went unanswered for three days
//   poolOver       the game ended: `pool` says who won and how
//   poolResult     a game for points ended for a member you follow
//                  (`actors`: the one you follow, or both)
//   poolLive       a member you follow (`actors`: them, or both players)
//                  started a game: you can watch it and bet on it
//   poolBetTaken   `actors[0]` took the other side of your bet of `amount`
//   poolBetWon     your bet won: `amount` P-PP, from `actors[0]`
//   poolBetLost    your bet of `amount` lost, to `actors[0]`
//   poolBetBack    nobody took your bet of `amount` before the game ended:
//                  it's back in your wallet
const POOL_TYPES = ["poolChallenge", "poolAccepted", "poolDeclined", "poolExpired", "poolOver", "poolResult", "poolLive", "poolBetTaken", "poolBetWon", "poolBetLost", "poolBetBack"];

// The game ones: unread, they make the bell blink red rather than just
// glow purple (controllers/feedController.js). farkleTurn isn't shown any
// more, so it never counts as unread at all.
// The Daily Quiz (utils/quiz.js):
//   quizWinner  `actors[0]` won the weekly draw: `amount` P-PP. Goes to
//               every member, the winner included.
//   quizStreak  they played all 7 of last week's quizzes: `amount` P-PP
const QUIZ_TYPES = ["quizWinner", "quizStreak"];

// The admin panel (utils/admin.js):
//   adminGrant  an admin (`actors[0]`) sent them `amount` P-PP, with `note`
const ADMIN_TYPES = ["adminGrant"];

// The calendar events (utils/siteEvents.js, shared/events.js), sent to every
// member once when one starts:
//   blackFriday   the Black Market's Black Friday Sale
//   doublePrizes  Box Office Scratch's Double Prize Weekend
const SITE_EVENT_TYPES = ["blackFriday", "doublePrizes"];

// Box Office Crash (utils/notify.js), as a round ends:
//   crashBigWin  `actors[0]` cashed out at 10x or more: every member hears
//   crashResult  `actors[0]`, whom they follow, won or lost a round
// `amount` is what came back, and `crash` the round: { multiplier (null if
// it crashed on them), bet, net, endedBy }. And from a room:
//   crashInvite  `actors[0]` invited them into their room, `crash.room`
const CRASH_TYPES = ["crashBigWin", "crashResult", "crashInvite"];

// Forrest Bounce (utils/notify.js):
//   forrestCashOut  `actors[0]`, whom they follow, cashed a run out:
//                   `amount` came back
//   forrestBigWin   `actors[0]` cashed out 5 times their entry or more:
//                   every member hears
//   forrestBest     `actors[0]` beat their own best run (every member)
//   forrestRecord   `actors[0]` beat the site's best run (every member)
// `forrest`: { entry (0: free play), score, fruit (before the multiplier),
// level, net (won or lost), previous (the best it beat) }.
const FORREST_TYPES = ["forrestCashOut", "forrestBigWin", "forrestBest", "forrestRecord"];

// Wormhole Serpent (utils/notify.js), like Forrest Bounce's:
//   serpentCashOut  `actors[0]`, whom they follow, cashed a run out:
//                   `amount` came back
//   serpentBigWin   `actors[0]` cashed out 5 times their bet or more:
//                   every member hears
//   serpentBest     `actors[0]` beat their own longest length (every member)
//   serpentRecord   `actors[0]` beat the site's longest (every member)
//   serpentEndurance  `actors[0]` won an Endurance Mode round's pot
//                   (`amount`), with the longest serpent (every member)
// `serpent`: { bet (0: free play), length (the longest it got), net (won or
// lost), previous (the best it beat), players (an Endurance round's) }.
const SERPENT_TYPES = ["serpentCashOut", "serpentBigWin", "serpentBest", "serpentRecord", "serpentEndurance"];

// Catflix No Chill's Ruin Run (utils/notify.js), like Forrest Bounce's:
//   ruinCashOut  `actors[0]`, whom they follow, cashed a run out: `amount`
//                came back
//   ruinBigWin   `actors[0]` cashed out 5 times their bet or more: every
//                member hears
//   ruinBest     `actors[0]` beat their own best speed (every member)
//   ruinRecord   `actors[0]` beat the site's best speed (every member)
// `ruin`: { bet (0: free play), speed (a percent), metres, net (won or
// lost), previous (the best speed it beat) }.
const RUIN_TYPES = ["ruinCashOut", "ruinBigWin", "ruinBest", "ruinRecord"];

// Favourite Film Picker (utils/notify.js notePickerDone):
//   pickerDone  `actors[0]`, their friend, finished their Rank All or Rank
//               MCU for the first time. `picker`: { scope ("all" or
//               "mcu"), films (how many it had) }. Their ranking only
//               shows to a friend who has finished the same one
//               (utils/picker.js noticeViews).
//   pickerInvite `actors[0]` made a Rank With Friends ranking
//               (`pickerGroup`) and invited them to it
//               (utils/pickerFriends.js). They accept or decline from it.
const PICKER_TYPES = ["pickerDone", "pickerInvite"];

// Gym Kaverit, the first Kino Kaverit Extra app (utils/gym.js), about the
// workout plan `gymShare`:
//   gymShare     `actors[0]`, a friend, shared a workout plan with them. They
//                accept or decline it in Gym Kaverit.
//   gymAccepted  `actors[0]` accepted the plan they shared
const GYM_TYPES = ["gymShare", "gymAccepted"];

// Macro Log Kaverit, the invite-only Extra app (utils/macro.js):
//   macroInvite  `actors[0]`, an admin, invited them to it. They accept or
//                decline from it; accepting turns Extra on for them.
//   macroJoined  `actors[0]` accepted their invitation
const MACRO_TYPES = ["macroInvite", "macroJoined"];

// Catflix No Chill's Trade Spell (utils/catflix/trades.js), about `trade`,
// with `actors[0]` the other member:
//   tradeOffer     they offered you a card (and points): pinned until you
//                  answer or it ends
//   tradeCounter   they answered your offer: pinned until you take it or not
//   tradeDone      they took your answer: the trade's done
//   tradeDeclined  they turned it down: what you put in is back
//   tradeExpired   it wasn't answered in time: what you put in is back
const TRADE_TYPES = ["tradeOffer", "tradeCounter", "tradeDone", "tradeDeclined", "tradeExpired"];

// Catflix No Chill (utils/catflix/gifts.js): a friend's cat that loves you
// stole some of its owner's PP for you.
//   catflixGift    to you: `actors[0]` is its owner; `amount` P-PP is yours
//   catflixStolen  to its owner: `actors[0]` got `amount` of their PP
// `catflix`: the cat ({ pet, petName, skinId }).
const CATFLIX_TYPES = ["catflixGift", "catflixStolen"];
// And (utils/catflix/awards.js):
//   packAward  `actors[0]`, an admin, gave them a booster pack (`packKind`, a
//              key of shared/catflix/rules.js packs): for attending an
//              event (`note`: its title, as it was then; `amount`: the
//              P-PP that came with it; `ticketType`: the Box Office Scratch
//              FREE PLAY ticket that came with it), or from the admin
//              panel (none of those). No review.
const PACK_AWARD_TYPES = ["packAward"];
// And Nekomusume: Kitty Race (utils/catflix/kittyRace.js):
//   kittyRaceInvite  `actors[0]` opened a race for others to join, `race`:
//                    every other member hears, with who's in it so far and
//                    what it'd pay if they joined. Gone again once the race
//                    starts or is called off. No review.
const KITTY_RACE_TYPES = ["kittyRaceInvite"];

// And Football Mode (utils/catflix/football.js, utils/notify.js
// noteFootballGoal):
//   footballGoal  their cat's team scored. One each, growing with every
//                 goal: `amount` is all the P-PP goals have paid them,
//                 `football` the latest goal, `catflix` the cat. No review.
//   footballWatch   `actors[0]` started watching (the latest to): come and
//                   watch too, every goal pays more for each member
//                   watching. One each, back to the top at most once an
//                   hour (utils/notify.js noteFootballWatching).
//   footballStreak  they watched 5 minutes a day, 3 days in a row: a free
//                   booster pack (`packKind`), once a week.
const FOOTBALL_TYPES = ["footballGoal", "footballWatch", "footballStreak"];

// Box Office Scratch's Golden Rush (utils/scratch.js goldenRushNotice):
//   goldenRush  a Golden Rush window has started, `rush.from` to `rush.to`:
//               1 in 50 cards hides the Golden Ticket. Only one member is
//               told, pinned to the top of their Notifications until it's
//               over. No review, no actors.
const SCRATCH_RUSH_TYPES = ["goldenRush"];

// The Attend and Interested buttons on an event's page (utils/notify.js
// noteEventRsvp), by the RSVP each one is for: a member's followers hear
// they're going or interested, in place of whatever they'd heard about that
// event from them before. Taking the RSVP back takes it back. No review.
const EVENT_RSVP_TYPES = { attending: "eventAttending", interested: "eventInterested" };

const GAME_TYPES = [
    ...CRASH_TYPES,
    ...PICKER_TYPES,
    ...FORREST_TYPES,
    ...SERPENT_TYPES,
    ...RUIN_TYPES,
    ...TRADE_TYPES,
    ...CATFLIX_TYPES,
    ...PACK_AWARD_TYPES,
    ...KITTY_RACE_TYPES,
    ...FOOTBALL_TYPES,
    ...SCRATCH_RUSH_TYPES,
    ...QUIZ_TYPES,
    ...FARKLE_TYPES.filter((type) => type !== "farkleTurn"),
    ...GOMOKU_TYPES,
    ...POOL_TYPES,
    "scratchWin", "scratchJackpot", "doublePlay", "doubleWin", "slotTriple", "slotJackpot", "pokerWin",
    "stealAttacked", "stealResult", "stealCrit",
    "loanCollector", "loanMissed",
];

const notificationSchema = new Schema({
    recipient: {type: Schema.Types.ObjectId, ref: "User", required: true},
    type: {
        type: String,
        enum: ["like", "dislike", "review", "trending", "reply", "follow", "event", ...Object.values(EVENT_RSVP_TYPES), "pvp", "cut", "cutReply", "payout", "gift", "scratchWin", "scratchJackpot", "doublePlay", "doubleWin", "slotTriple", "slotJackpot", "pokerWin", ...FARKLE_TYPES, ...GOMOKU_TYPES, ...POOL_TYPES, ...STEAL_TYPES, ...LOAN_TYPES, ...QUIZ_TYPES, ...ADMIN_TYPES, ...SITE_EVENT_TYPES, ...CRASH_TYPES, ...FORREST_TYPES, ...SERPENT_TYPES, ...RUIN_TYPES, ...PICKER_TYPES, ...GYM_TYPES, ...MACRO_TYPES, ...TRADE_TYPES, ...CATFLIX_TYPES, ...PACK_AWARD_TYPES, ...KITTY_RACE_TYPES, ...FOOTBALL_TYPES, ...SCRATCH_RUSH_TYPES],
        required: true,
    },
    review: {
        type: Schema.Types.ObjectId,
        ref: "Review",
        default: null,
        required() {
            return !["follow", "event", ...Object.values(EVENT_RSVP_TYPES), "pvp", "cut", "cutReply", "payout", "gift", "scratchWin", "scratchJackpot", "doublePlay", "doubleWin", "slotTriple", "slotJackpot", "pokerWin", ...FARKLE_TYPES, ...GOMOKU_TYPES, ...POOL_TYPES, ...STEAL_TYPES, ...LOAN_TYPES, ...QUIZ_TYPES, ...ADMIN_TYPES, ...SITE_EVENT_TYPES, ...CRASH_TYPES, ...FORREST_TYPES, ...SERPENT_TYPES, ...RUIN_TYPES, ...PICKER_TYPES, ...GYM_TYPES, ...MACRO_TYPES, ...TRADE_TYPES, ...CATFLIX_TYPES, ...PACK_AWARD_TYPES, ...KITTY_RACE_TYPES, ...FOOTBALL_TYPES, ...SCRATCH_RUSH_TYPES].includes(this.type);
        },
    },
    match: {type: Schema.Types.ObjectId, ref: "FarkleMatch", default: null},
    // Infinite Gomoku: the game it's about.
    gomoku: {type: Schema.Types.ObjectId, ref: "GomokuMatch", default: null},
    // 8 Ball Pool: the game it's about.
    pool: {type: Schema.Types.ObjectId, ref: "PoolMatch", default: null},
    // Double or Nothing: the game it's about.
    doubleGame: {type: Schema.Types.ObjectId, ref: "DoubleGame", default: null},
    // Steal and Defend: the attack it's about, or the admin flag.
    stealAttack: {type: Schema.Types.ObjectId, ref: "StealAttack", default: null},
    stealFlag: {type: Schema.Types.ObjectId, ref: "StealFlag", default: null},
    amount: {type: Number, default: null},
    // An admin's P-PP send: the note they wrote with it.
    note: {type: String},
    // Box Office Crash: the round, from this player's side, or the room
    // an invite is to.
    crash: {
        multiplier: {type: Number},
        bet: {type: Number},
        net: {type: Number},
        endedBy: {type: String},
        room: {type: String},
    },
    // Forrest Bounce: the run.
    forrest: {
        entry: {type: Number},
        score: {type: Number},
        fruit: {type: Number},
        level: {type: Number},
        net: {type: Number},
        previous: {type: Number},
    },
    // Wormhole Serpent: the run.
    serpent: {
        bet: {type: Number},
        length: {type: Number},
        net: {type: Number},
        previous: {type: Number},
        players: {type: Number},
    },
    // Favourite Film Picker: the ranking finished.
    picker: {
        scope: {type: String},
        films: {type: Number},
    },
    // Rank With Friends: the ranking they were invited to.
    pickerGroup: {type: Schema.Types.ObjectId, ref: "PickerGroup"},
    // Gym Kaverit: the workout plan shared.
    gymShare: {type: Schema.Types.ObjectId, ref: "GymShare"},
    // Catflix No Chill's Trade Spell: the trade.
    trade: {type: Schema.Types.ObjectId, ref: "CatflixTrade"},
    // Catflix No Chill's Ruin Run: the run.
    ruin: {
        bet: {type: Number},
        speed: {type: Number},
        metres: {type: Number},
        net: {type: Number},
        previous: {type: Number},
    },
    // Catflix No Chill: the cat that stole for a friend.
    catflix: {
        pet: {type: Schema.Types.ObjectId},
        petName: {type: String},
        skinId: {type: String},
    },
    // Catflix No Chill: the kind of booster pack awarded (packAward).
    packKind: {type: String},
    // Football Mode: the latest goal their cat's team scored (footballGoal):
    // the match, its stadium's name, the score after it, the team (0 or 1),
    // the cat that scored, whether it was an own goal, what it paid them,
    // when, and how many goals have paid them in all.
    football: {
        match: {type: Schema.Types.ObjectId},
        map: {type: String},
        score: {type: [Number], default: undefined},
        team: {type: Number},
        scorer: {type: String},
        own: {type: Boolean},
        last: {type: Number},
        lastAt: {type: Date},
        goals: {type: Number},
    },
    // Nekomusume: Kitty Race: the race they're invited to (kittyRaceInvite).
    race: {type: Schema.Types.ObjectId, ref: "CatflixRace"},
    // Box Office Scratch's Golden Rush: when the window starts and ends
    // (`to` null for one an admin started, until they end it), and who else
    // heard: "one" (only them), "some" or "everyone".
    rush: {
        from: {type: Date},
        to: {type: Date},
        shared: {type: String},
    },
    // Kino Poker: a win's hands won and best hand.
    poker: {
        hands: {type: Number},
        best: {type: String},
    },
    // Loan Shark: what's left owed, the rate, the income tax, which job.
    loan: {
        left: {type: Number},
        rate: {type: Number},
        tax: {type: Number},
        job: {type: String},
        cleared: {type: Boolean},
        auto: {type: Boolean},
    },
    // Box Office Scratch: the tier won, by its key in shared/scratch/config.js,
    // and the ticket type it was won on (only set on scratchWin and
    // scratchJackpot).
    tier: {type: String, default: null},
    ticketType: {type: String},
    // Pinned ones sit at the top of the Notifications page until the member
    // acts on them. Only ever true or missing (never false), so that sorting
    // by it leaves every other notification in date order.
    pinned: {type: Boolean},
    // An event sent out by promoting it (utils/notify.js): it waits at the
    // top of Notifications until they've seen it, then takes its place by
    // date. Only ever true or missing.
    promoted: {type: Boolean},
    event: {type: Schema.Types.ObjectId, ref: "Event", default: null},
    variant: {type: Number, default: null},
    comment: {type: Schema.Types.ObjectId, ref: "Comment", default: null},
    cut: {type: Schema.Types.ObjectId, ref: "Cut", default: null},
    actors: {type: [{type: Schema.Types.ObjectId, ref: "User"}], default: []},
    // The last activity: when it was made, or when someone last voted.
    at: {type: Date, default: Date.now},
});

notificationSchema.index({recipient: 1, at: -1});
notificationSchema.index({at: 1}, {expireAfterSeconds: KEEP_FOR_DAYS * 24 * 60 * 60});
// Finding a vote group, and clearing up after a deleted review or comment.
notificationSchema.index({recipient: 1, type: 1, review: 1});
notificationSchema.index({review: 1});
notificationSchema.index({comment: 1});
notificationSchema.index({event: 1});
notificationSchema.index({cut: 1});
notificationSchema.index({match: 1});
notificationSchema.index({gomoku: 1});
notificationSchema.index({pool: 1});
notificationSchema.index({doubleGame: 1});
notificationSchema.index({stealAttack: 1});
notificationSchema.index({race: 1}, {sparse: true});
notificationSchema.index({gymShare: 1}, {sparse: true});
// The Notifications page: pinned first, then newest first.
notificationSchema.index({recipient: 1, pinned: -1, at: -1});

const Notification = mongoose.model("Notification", notificationSchema);
Notification.FARKLE_TYPES = FARKLE_TYPES;
Notification.GOMOKU_TYPES = GOMOKU_TYPES;
Notification.POOL_TYPES = POOL_TYPES;
Notification.QUIZ_TYPES = QUIZ_TYPES;
Notification.GAME_TYPES = GAME_TYPES;
Notification.CRASH_TYPES = CRASH_TYPES;
Notification.FORREST_TYPES = FORREST_TYPES;
Notification.SERPENT_TYPES = SERPENT_TYPES;
Notification.RUIN_TYPES = RUIN_TYPES;
Notification.PICKER_TYPES = PICKER_TYPES;
Notification.GYM_TYPES = GYM_TYPES;
Notification.MACRO_TYPES = MACRO_TYPES;
Notification.TRADE_TYPES = TRADE_TYPES;
Notification.CATFLIX_TYPES = CATFLIX_TYPES;
Notification.PACK_AWARD_TYPES = PACK_AWARD_TYPES;
Notification.KITTY_RACE_TYPES = KITTY_RACE_TYPES;
Notification.FOOTBALL_TYPES = FOOTBALL_TYPES;
Notification.STEAL_TYPES = STEAL_TYPES;
Notification.LOAN_TYPES = LOAN_TYPES;
Notification.SITE_EVENT_TYPES = SITE_EVENT_TYPES;
Notification.SCRATCH_RUSH_TYPES = SCRATCH_RUSH_TYPES;
Notification.EVENT_RSVP_TYPES = EVENT_RSVP_TYPES;

module.exports = Notification;
