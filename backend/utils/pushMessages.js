// Push notifications (utils/push.js): what each kind of notification says on
// a phone's lock screen, and the page tapping it opens. `row` is the
// notification, `names` a Map of member id to username, `titles` a Map of
// event id to its title.

const formatNumber = (amount) => Math.round(Number(amount) || 0).toLocaleString("en-GB");

const GAMES = {
    farkle: ["Kino Farkle", (row) => (row.match ? `/games/farkle/${row.match}` : "/games/farkle")],
    gomoku: ["Infinite Gomoku", (row) => (row.gomoku ? `/games/gomoku/${row.gomoku}` : "/games/gomoku")],
    pool: ["8 Ball Pool", (row) => (row.pool ? `/games/pool/${row.pool}` : "/games/pool")],
};

// Challenges and games, the same for Farkle, Gomoku and Pool.
function versus(game, row, a) {
    const [title, link] = GAMES[game];
    const said = {
        Challenge: `${a} challenged you`,
        Turn: `It's your turn against ${a}`,
        Accepted: `${a} accepted your challenge. The game's on`,
        Declined: `${a} turned your challenge down`,
        Expired: `Your challenge to ${a} went unanswered`,
        Over: `Your game against ${a} is over`,
        Result: `A game ${a} played has ended`,
    }[row.type.slice(game.length)];
    return said && { title, body: said, url: link(row) };
}

const MESSAGES = {
    like: (row, a, others) => ({ title: "Kino Kaverit", body: `${a}${others} liked your review`, url: `/reviews/${row.review}` }),
    dislike: (row, a, others) => ({ title: "Kino Kaverit", body: `${a}${others} disliked your review`, url: `/reviews/${row.review}` }),
    review: (row, a) => ({ title: "New review", body: `${a} posted a review`, url: `/reviews/${row.review}` }),
    trending: (row, a) => ({ title: "Trending", body: `${a}'s review is trending`, url: `/reviews/${row.review}` }),
    reply: (row, a) => ({ title: "New reply", body: `${a} replied to you`, url: `/reviews/${row.review}` }),
    follow: (row, a) => ({ title: "New follower", body: `${a} started following you`, url: `/users/${row.actors[0]}` }),
    pvp: (row, a) => ({ title: "PVP", body: `${a} turned PVP on`, url: `/users/${row.actors[0]}` }),
    event: (row, a, others, title) => ({ title: "Club events", body: title ? `New event: ${title}` : "There's a new club event", url: `/club_events/${row.event}` }),
    eventAttending: (row, a, others, title) => ({ title: "Club events", body: `${a} is going to ${title || "an event"}`, url: `/club_events/${row.event}` }),
    eventInterested: (row, a, others, title) => ({ title: "Club events", body: `${a} is interested in ${title || "an event"}`, url: `/club_events/${row.event}` }),
    cut: (row, a) => ({ title: "Cuts", body: `${a} posted a cut`, url: `/cuts/${row.cut}` }),
    cutReply: (row, a) => ({ title: "Cuts", body: `${a} replied to your cut`, url: `/cuts/${row.cut}` }),

    payout: (row) => ({ title: "Wallet", body: `The 12:00 payout gave you ${formatNumber(row.amount)} PP`, url: "/wallet" }),
    gift: (row, a) => ({ title: "Wallet", body: `${a} gifted you ${formatNumber(row.amount)} P-PP`, url: "/wallet" }),
    adminGrant: (row, a) => ({ title: "Wallet", body: `${a} sent you ${formatNumber(row.amount)} P-PP`, url: "/wallet" }),
    loanCollector: (row) => ({ title: "Loan Shark", body: `Kaveri took ${formatNumber(row.amount)} PP for King Loan Shark`, url: "/games/loan-shark" }),
    loanMissed: () => ({ title: "Loan Shark", body: "You missed a payment to King Loan Shark", url: "/games/loan-shark" }),
    loanJob: (row) => ({ title: "Loan Shark", body: `A job took ${formatNumber(row.amount)} off your debt`, url: "/games/loan-shark" }),
    loanRepay: (row, a) => ({ title: "Loan Shark", body: `${formatNumber(row.amount)} PP went to ${a}, whom you owe`, url: "/games/loan-shark" }),
    loanRepaid: (row, a) => ({ title: "Loan Shark", body: `${a} paid you back ${formatNumber(row.amount)} P-PP`, url: "/games/loan-shark" }),
    loanBorrowed: (row, a) => ({ title: "Loan Shark", body: `${a} borrowed ${formatNumber(row.amount)} PP from you`, url: "/games/loan-shark" }),
    blackFriday: () => ({ title: "Black Market", body: "The Black Friday Sale has started", url: "/games/loan-shark/black-market" }),
    doublePrizes: () => ({ title: "Box Office Scratch", body: "Double Prize Weekend has started", url: "/games/scratch" }),

    poolLive: (row, a) => ({ title: "8 Ball Pool", body: `${a} started a game. Watch it and bet on it`, url: row.pool ? `/games/pool/${row.pool}` : "/games/pool" }),
    poolBetTaken: (row, a) => ({ title: "8 Ball Pool", body: `${a} took your bet of ${formatNumber(row.amount)}`, url: "/games/pool" }),
    poolBetWon: (row) => ({ title: "8 Ball Pool", body: `Your bet won ${formatNumber(row.amount)} P-PP`, url: "/games/pool" }),
    poolBetLost: (row) => ({ title: "8 Ball Pool", body: `Your bet of ${formatNumber(row.amount)} lost`, url: "/games/pool" }),
    poolBetBack: (row) => ({ title: "8 Ball Pool", body: `Nobody took your bet of ${formatNumber(row.amount)}, so it's back in your wallet`, url: "/games/pool" }),

    stealAttacked: (row, a) => ({ title: "Steal and Defend", body: `${a} is attacking you. There's still time to swap items`, url: row.stealAttack ? `/games/steal-and-defend/attacks/${row.stealAttack}` : "/games/steal-and-defend" }),
    stealResult: (row) => ({ title: "Steal and Defend", body: "An attack you were in has ended", url: row.stealAttack ? `/games/steal-and-defend/attacks/${row.stealAttack}` : "/games/steal-and-defend" }),
    stealCrit: (row, a, others, title, b) => ({ title: "Steal and Defend", body: `${a} landed a Critical Hit on ${b}`, url: "/games/steal-and-defend" }),
    stealFlag: () => ({ title: "Steal and Defend", body: "The game spotted something suspicious", url: "/games/steal-and-defend/admin" }),
    crashBigWin: (row, a) => ({ title: "Box Office Crash", body: `${a} cashed out at 10x or more`, url: "/games/crash" }),
    crashResult: (row, a) => ({ title: "Box Office Crash", body: `${a} played a round`, url: "/games/crash" }),
    crashInvite: (row, a) => ({ title: "Box Office Crash", body: `${a} invited you into their room`, url: "/games/crash" }),
    pickerInvite: (row, a) => ({ title: "Favourite Film Picker", body: `${a} invited you to Rank With Friends`, url: `/games/favourite-film-picker/friends/${row.pickerGroup}` }),
    pickerDone: (row, a) => ({ title: "Favourite Film Picker", body: `${a} finished a ranking`, url: "/feed" }),
    tradeOffer: (row, a) => ({ title: "Catflix No Chill", body: `${a} offered you a trade`, url: "/games/catflix" }),
    tradeCounter: (row, a) => ({ title: "Catflix No Chill", body: `${a} answered your trade offer`, url: "/games/catflix" }),
    tradeDone: (row, a) => ({ title: "Catflix No Chill", body: `${a} took your answer. The trade's done`, url: "/games/catflix" }),
    tradeDeclined: (row, a) => ({ title: "Catflix No Chill", body: `${a} turned the trade down`, url: "/games/catflix" }),
    tradeExpired: (row, a) => ({ title: "Catflix No Chill", body: `Your trade with ${a} ran out of time`, url: "/games/catflix" }),
    catflixGift: (row, a) => ({ title: "Catflix No Chill", body: `${a}'s cat brought you ${formatNumber(row.amount)} P-PP`, url: "/games/catflix" }),
    catflixStolen: (row, a) => ({ title: "Catflix No Chill", body: `Your cat gave ${a} ${formatNumber(row.amount)} of your PP`, url: "/games/catflix" }),
    packAward: () => ({ title: "Catflix No Chill", body: "You got a booster pack", url: "/games/catflix" }),
    kittyRaceInvite: (row, a) => ({ title: "Catflix No Chill", body: `${a} opened a Kitty Race`, url: "/games/catflix" }),
    footballGoal: (row) => ({
        title: "Football Mode",
        body: `${row.catflix?.petName ? `${row.catflix.petName}'s` : "Your cat's"} team scored${row.football?.last ? `: +${formatNumber(row.football.last)} P-PP` : ""}${row.football?.goals > 1 ? `. ${formatNumber(row.amount)} P-PP from ${row.football.goals} goals so far` : ""}`,
        url: "/games/catflix#football",
    }),
    footballWatch: (row, a) => ({ title: "Football Mode", body: `${a} is watching Football Mode: come watch together, every goal pays more for each of you`, url: "/games/catflix#football" }),
    footballStreak: () => ({ title: "Football Mode", body: "3 days in a row watching Football Mode: a free Single Spell Pack", url: "/games/catflix#football" }),
    quizWinner: (row, a) => ({ title: "Daily Quiz", body: `${a} won the weekly draw: ${formatNumber(row.amount)} P-PP`, url: "/daily-quiz" }),
    quizStreak: (row) => ({ title: "Daily Quiz", body: `You played all 7 quizzes last week: ${formatNumber(row.amount)} P-PP`, url: "/daily-quiz" }),
    goldenRush: () => ({ title: "Box Office Scratch", body: "Your Golden Rush has started", url: "/games/scratch" }),

    scratchWin: (row, a) => ({ title: "Box Office Scratch", body: `${a} won on a scratch card`, url: "/games/scratch" }),
    scratchJackpot: (row, a) => ({ title: "Box Office Scratch", body: `${a} won the jackpot: ${formatNumber(row.amount)} P-PP`, url: "/games/scratch" }),
    doublePlay: (row, a) => ({ title: "Double or Nothing", body: `${a} played Double or Nothing`, url: "/games/double-or-nothing" }),
    doubleWin: (row, a) => ({ title: "Double or Nothing", body: `${a} won ${formatNumber(row.amount)} P-PP`, url: "/games/double-or-nothing" }),
    slotTriple: (row, a) => ({ title: "Slot Machine", body: `${a} tripled their credits`, url: "/games/slots" }),
    slotJackpot: (row, a) => ({ title: "Slot Machine", body: `${a} hit the jackpot: ${formatNumber(row.amount)} PP`, url: "/games/slots" }),
    pokerWin: (row, a) => ({ title: "Kino Poker", body: `${a} left the table ${formatNumber(row.amount)} P-PP up`, url: "/games/poker" }),
    forrestCashOut: (row, a) => ({ title: "Forrest Bounce", body: `${a} cashed out a run`, url: "/games/forrest-bounce" }),
    forrestBigWin: (row, a) => ({ title: "Forrest Bounce", body: `${a} cashed out a big win`, url: "/games/forrest-bounce" }),
    forrestBest: (row, a) => ({ title: "Forrest Bounce", body: `${a} beat their best run`, url: "/games/forrest-bounce" }),
    forrestRecord: (row, a) => ({ title: "Forrest Bounce", body: `${a} set a new site record`, url: "/games/forrest-bounce" }),
    serpentCashOut: (row, a) => ({ title: "Wormhole Serpent", body: `${a} cashed out a run`, url: "/games/wormhole-serpent" }),
    serpentBigWin: (row, a) => ({ title: "Wormhole Serpent", body: `${a} cashed out a big win`, url: "/games/wormhole-serpent" }),
    serpentBest: (row, a) => ({ title: "Wormhole Serpent", body: `${a} beat their longest serpent`, url: "/games/wormhole-serpent" }),
    serpentRecord: (row, a) => ({ title: "Wormhole Serpent", body: `${a} set a new site record`, url: "/games/wormhole-serpent" }),
    serpentEndurance: (row, a) => ({ title: "Wormhole Serpent", body: `${a} won an Endurance round's pot`, url: "/games/wormhole-serpent" }),
    ruinCashOut: (row, a) => ({ title: "Ruin Run", body: `${a} cashed out a run`, url: "/games/catflix" }),
    ruinBigWin: (row, a) => ({ title: "Ruin Run", body: `${a} cashed out a big win`, url: "/games/catflix" }),
    ruinBest: (row, a) => ({ title: "Ruin Run", body: `${a} beat their best speed`, url: "/games/catflix" }),
    ruinRecord: (row, a) => ({ title: "Ruin Run", body: `${a} set a new site record`, url: "/games/catflix" }),

    gymShare: (row, a) => ({ title: "Gym Kaverit", body: `${a} shared a workout plan with you`, url: `/extra/gym-kaverit?plan=${row.gymShare}` }),
    gymAccepted: (row, a) => ({ title: "Gym Kaverit", body: `${a} accepted your workout plan`, url: "/extra/gym-kaverit" }),
    macroInvite: (row, a) => ({ title: "Macro Log Kaverit", body: `${a} invited you to Macro Log Kaverit`, url: "/extra/macro-log-kaverit" }),
    macroJoined: (row, a) => ({ title: "Macro Log Kaverit", body: `${a} accepted your invitation to Macro Log Kaverit`, url: "/extra" }),
};

// { title, body, url, tag } for `row`, or null for a kind that's never pushed.
function pushMessage(row, names = new Map(), titles = new Map()) {
    const actors = (row.actors ?? []).map((id) => names.get(String(id))).filter(Boolean);
    const a = actors[0] ?? "A member";
    const b = actors[1] ?? "another member";
    const more = actors.length - 1;
    const others = more > 0 ? ` and ${more} ${more === 1 ? "other" : "others"}` : "";
    const title = row.event ? titles.get(String(row.event)) : null;

    const game = Object.keys(GAMES).find((prefix) => row.type.startsWith(prefix) && !MESSAGES[row.type]);
    const message = game ? versus(game, row, a) : MESSAGES[row.type]?.(row, a, others, title, b);
    // One notification on the phone per notification here: a newer like on
    // the same review replaces the older one.
    return message ? { ...message, tag: `n-${row._id}` } : null;
}

module.exports = { pushMessage };
