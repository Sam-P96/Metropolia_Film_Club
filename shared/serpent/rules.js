// Wormhole Serpent's rules: the bets, what a run pays and the daily
// cash-outs. The engine (engine.js) plays a run, in the page and again on
// the server, which pays from its own replay (backend/utils/serpent.js);
// the page draws it (frontend/src/components/serpent/).

export const SERPENT = {
  name: 'Wormhole Serpent',
  // What a run can be played for, in points (PP first, then P-PP): one of
  // these, nothing in between, and never more than `maxBet`.
  bets: [10, 25, 50, 100, 250, 500, 1000],
  maxBet: 1000,
  // A run pays its top speed × its longest length × this share of the bet:
  // top speed 1.8× and a longest length of 12 on a 100 PP bet is
  // 1.8 × 12 × 0.1 × 100 = 216 PP, to the nearest 1 PP. Kept as a whole
  // percent so the sum comes out exact (payoutFor).
  backPercent: 10,
  // Cash-outs a member gets a play day (12:00 to 12:00 Helsinki). A run
  // can be cashed out or thrown away; throwing it away keeps the cash-out.
  // Once they're used, free play (no bet, nothing paid) until 12:00.
  cashOutsPerDay: 3,
  // A cash-out paying this many times the bet or more is big news: every
  // member hears it. Anything less, the player's followers do. A new best
  // (theirs, or the site's) goes to every member.
  bigWinTimes: 5,
}

// 0.1, for showing the sum.
export const BACK_SHARE = SERPENT.backPercent / 100

// A top speed in tenths (18) as the HUD shows it: "1.8".
export const speedText = (tenths) => (tenths / 10).toFixed(1)

// What a run is worth, in points: its top speed × its longest length ×
// 0.1 × the bet, to the nearest 1 PP (a half rounds up: 3.5 is 4). The top
// speed comes in tenths (engine.js topSpeed: 1.8× is 18), so
// tenths × length × bet × 10 is a whole number, and a half over 1000 is
// exact and rounds the same everywhere.
export const payoutFor = (bet, length, speedTenths) => Math.round((speedTenths * length * bet * SERPENT.backPercent) / 1000)
