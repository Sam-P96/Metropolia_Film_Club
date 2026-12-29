const mongoose = require("mongoose");

const Schema = mongoose.Schema;

// One change to a member's wallet: how much PP and P-PP it added (positive)
// or took away (negative), why, and what the wallet held right after. The
// wallet itself lives on the user (models/userModel.js); this is the
// receipt, so any balance can be explained.
//   dailyPayout   the 12:00 payout (jobs/dailyPayout.js)
//   bet           points put up for a Farkle game
//   win           a Farkle win, always paid in P-PP
//   refund        a bet handed back (a cancelled or expired game)
//   shop          P-PP spent on a badge or trophy
//   admin         changed by hand by an admin
//   giftSent      P-PP gifted to `other`, plus the 1 point fee ("Gift PP")
//   giftReceived  P-PP gifted by `other`
//   scratchTicket   a Box Office Scratch ticket bought (`card`)
//   scratchWin      a Box Office Scratch tier won, in P-PP
//   scratchRefund   the Straight to DVD tier: the ticket price handed back
//   jackpot         the Box Office Scratch jackpot, in P-PP
//   doubleBet       a Double or Nothing bet (`game`)
//   doubleWin       a Double or Nothing win: twice the bet, in P-PP
//   doubleBonus     the Double or Nothing bonus pot, won with a win
//   slotCredits     points moved into the Slot Machine (PP first, then P-PP)
//   slotCashOut     the Slot Machine cashed out: PP back as PP, P-PP as P-PP
// Steal and Defend (utils/steal/), with the attack, listing or trade in `steal`:
//   stealWin        a successful steal, crit and Rogue extras included, in P-PP
//   stealLoss       robbed: what the victim lost (PP first, then P-PP)
//   stealWilson     Wilson giving a robbed victim some back, in P-PP
//   stealFine       a failed thief's fine (and Revenge Dagger), into debt if need be
//   stealFineWon    the defender's share of that fine, in P-PP
//   stealBuy        an item bought from the shop or the player market
//   stealSell       an item sold back to the shop, or to another player, in P-PP
//   stealTrade      PP in a trade: put in escrow, handed back, paid or received
//   stealTakeback   turning PvP off: steals taken back, or a victim paid back
//   pokerBuyIn      chips for the Kino Poker table (PP first, then P-PP)
//   pokerCashOut    leaving the table: the stake back as it went in, winnings as P-PP
// Loan Shark (utils/loanShark/), with the other member in `other`:
//   loanSharkBorrow  borrowed from King Loan Shark, in P-PP
//   loanSharkRepay   paid King Loan Shark back (PP first, then P-PP)
//   loanOffer        PP put up as a loan offer, out of the wallet until borrowed
//   loanOfferBack    an offer taken down: the PP nobody borrowed, back
//   loanBorrow       borrowed from `other`'s offer, in PP
//   loanRepay        paid `other` back early ("Pay off now"), PP first, then P-PP
//   loanRepaid       `other` paid back what they borrowed, less income tax, in P-PP
//   blackMarket      a cosmetic bought at the Black Market, in P-PP (burned)
// Infinite Gomoku (utils/gomoku.js, utils/gomokuShop.js), with the game in `gomoku`:
//   gomokuBet        a stake put up (PP first, then P-PP)
//   gomokuWin        a win: both stakes, in P-PP
//   gomokuRefund     a stake handed back: a draw, or a game that never got going
//                    (against Clanker too, utils/gomokuClanker.js, where a
//                    win pays 150% or 200% of the stake)
//   gomokuShop       a piece, shockwave, board or grid bought (PP first, then P-PP)
// 8 Ball Pool (utils/pool.js, utils/poolBets.js), with the game in `pool`:
//   poolBet          a stake put up (PP first, then P-PP)
//   poolWin          a win: both stakes, in P-PP
//   poolRefund       a stake handed back: a game that never got going
//   poolSideBet      a bet on someone else's game (`poolBet`: the bet), put
//                    up when it's offered or taken (PP first, then P-PP)
//   poolSideWin      that bet won: both amounts, in P-PP
//   poolSideRefund   that bet handed back: taken back, or nobody took it
//   poolShop         a cue bought in 8 Ball Pool's shop (PP first, then P-PP;
//                    utils/poolShop.js)
// Crash (utils/crash.js), with the round in `crash`:
//   crashBet         a bet as the round starts (PP first, then P-PP)
//   crashWin         a cash-out: the stake back in its own coins, profit in P-PP
//                    (in a protected round, half of any loss back too)
//   crashProtect     a protected round (5 or more players) crashed on them: half
//                    the bet back, in the coins it was paid in
//   crashRefund      a bet handed back: a round that couldn't start, or one
//                    the server stopped in the middle of
// Forrest Bounce (utils/forrest.js), with the run in `forrest`:
//   forrestEntry     a run's entry (PP first, then P-PP)
//   forrestCashOut   a run cashed out: the entry back in its own coins, the
//                    rest in P-PP (less than the entry: split like it)
// Wormhole Serpent (utils/serpent.js), with the run in `serpent`:
//   serpentBet       a run's bet (PP first, then P-PP)
//   serpentCashOut   a run cashed out: the bet back in its own coins, the
//                    rest in P-PP (less than the bet: split like it)
//   serpentEnduranceEntry  an Endurance Mode run's entry (PP first, then P-PP)
//   serpentEndurancePot    an Endurance Mode round's pot, won, in P-PP (the
//                    winning run in `serpent`)
//   serpentRefund    a run's bet or Endurance entry handed back, in the coins
//                    it was paid in: the game was updated during the run
// Lord Gang Orca (utils/orca/player.js):
//   orcaBeg          a beg: PP (never past the PP cap), plus P-PP for a
//                    question answered right
//   orcaForgive      a debt job done: P-PP added towards 0, never past it
//                    (utils/orca/debt.js)
//   quizPrize        the Daily Quiz's weekly draw, won, in P-PP (utils/quiz.js)
//   quizStreak       the Daily Quiz's 7 day streak bonus, in P-PP
//   adminGrant       P-PP sent by an admin from the admin panel (`other`: which
//                    admin, `note`: what they wrote with it), newly made
//                    (utils/admin.js)
//   eventAward       P-PP for attending an event, with a Black & Gold pack,
//                    from an event page's Reward Mode (`other`: which admin,
//                    `note`: the event; utils/catflix/awards.js)
//   loanCollector    Kaveri took it for King Loan Shark, out of the
//                    wallet: only ever an admin's development button (at 12:00
//                    he takes it from the payout before it reaches the wallet)
// Catflix No Chill (utils/catflix/), with the run or race in `catflix`:
//   catflixShop      a booster pack, aura crystal, pet food or room style
//   ruinRunEntry     a Ruin Run's bet (PP first, then P-PP; ruinRun.js)
//   ruinRunCashOut   a Ruin Run cashed out: the bet back in its own coins,
//                    the rest in P-PP (less than the bet: split like it)
//   kittyRaceBet     a Kitty Race bet (PP first, then P-PP; kittyRace.js)
//   kittyRaceWin     their cat won: 10 to 25 times the bet (more racing), the bet back in its
//                    own coins and the rest in P-PP
//   kittyRaceRefund  a bet back: they left before the start, or the host did
//   catflixGift      a gift from a friend's cat that loves them, in P-PP:
//                    new points, its owner (`other`) loses nothing (gifts.js)
//   catflixStolen    (no longer made) their cat took this PP from them for a
//                    friend (`other`), when gifts came out of the owner's PP
//   catflixTrade     points put into a Trade Spell trade with `other`, or
//                    `other`'s points from one that was taken (trades.js)
//   catflixTradeBack points held in a trade that didn't happen, back
//   catflixCoin      a coin picked up in Explore: half their daily PP (coins.js)
//   catflixGoal      their cat's team scored in Football Mode: 1% of their
//                    daily PP, in P-PP (`catflix`: the match; football.js)
const walletTxSchema = new Schema({
    user: {type: Schema.Types.ObjectId, ref: "User", required: true},
    reason: {
        type: String,
        enum: [
            "dailyPayout", "bet", "win", "refund", "shop", "admin", "giftSent", "giftReceived",
            "scratchTicket", "scratchWin", "scratchRefund", "jackpot",
            "doubleBet", "doubleWin", "doubleBonus",
            "slotCredits", "slotCashOut",
            "stealWin", "stealLoss", "stealWilson", "stealFine", "stealFineWon",
            "stealBuy", "stealSell", "stealTrade", "stealTakeback",
            "pokerBuyIn", "pokerCashOut",
            "loanSharkBorrow", "loanSharkRepay", "loanOffer", "loanOfferBack", "loanBorrow", "loanRepay", "loanRepaid", "loanCollector", "blackMarket",
            "gomokuBet", "gomokuWin", "gomokuRefund", "gomokuShop",
            "catflixShop", "ruinRunEntry", "ruinRunCashOut", "kittyRaceBet", "kittyRaceWin", "kittyRaceRefund", "catflixGift", "catflixStolen", "catflixTrade", "catflixTradeBack", "catflixCoin", "catflixGoal",
            "poolBet", "poolWin", "poolRefund", "poolSideBet", "poolSideWin", "poolSideRefund", "poolShop",
            "crashBet", "crashWin", "crashRefund", "crashProtect", "forrestEntry", "forrestCashOut", "serpentBet", "serpentCashOut", "serpentEnduranceEntry", "serpentEndurancePot", "serpentRefund", "orcaBeg", "orcaForgive",
            "quizPrize", "quizStreak", "adminGrant", "eventAward",
        ],
        required: true,
    },
    pp: {type: Number, default: 0},
    ppp: {type: Number, default: 0},
    balance: {
        pp: {type: Number, required: true},
        ppp: {type: Number, required: true},
    },
    // The Farkle game a bet, win or refund belongs to.
    match: {type: Schema.Types.ObjectId, ref: "FarkleMatch", default: null},
    // The Box Office Scratch card a ticket, win, refund or jackpot belongs to.
    card: {type: Schema.Types.ObjectId, ref: "ScratchCard", default: null},
    // The Double or Nothing game a bet, win or bonus belongs to.
    game: {type: Schema.Types.ObjectId, ref: "DoubleGame", default: null},
    // The other member in a gift: who it went to, or came from.
    other: {type: Schema.Types.ObjectId, ref: "User", default: null},
    // Steal and Defend: the attack, shop listing, market listing or trade.
    steal: {type: Schema.Types.ObjectId, default: null},
    // The Infinite Gomoku game a bet, win or refund belongs to.
    gomoku: {type: Schema.Types.ObjectId, ref: "GomokuMatch", default: null},
    // The 8 Ball Pool game a bet, win or refund belongs to, and for a bet on
    // someone else's game, the bet.
    pool: {type: Schema.Types.ObjectId, ref: "PoolMatch", default: null},
    poolBet: {type: Schema.Types.ObjectId, ref: "PoolBet", default: null},
    crash: {type: Schema.Types.ObjectId, ref: "CrashRound", default: null},
    forrest: {type: Schema.Types.ObjectId, ref: "ForrestRun", default: null},
    serpent: {type: Schema.Types.ObjectId, ref: "SerpentRun", default: null},
    // The Catflix No Chill Ruin Run or Kitty Race a bet or win belongs to.
    catflix: {type: Schema.Types.ObjectId, default: null},
    // An admin's note with P-PP they sent (adminGrant), if they wrote one,
    // or the event P-PP was awarded for attending (eventAward).
    note: {type: String},
    at: {type: Date, default: Date.now},
});

walletTxSchema.index({user: 1, at: -1});

module.exports = mongoose.model("WalletTx", walletTxSchema);