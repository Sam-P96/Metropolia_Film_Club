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

// Endurance Mode: no red orbs (and so no blue ones), and a run lasts until
// you bite your own tail, or 10 minutes (engine.js ENDURANCE_MAX_TICKS).
// Every run costs `entry` (PP first, then P-PP) and the house puts in
// `houseMatch` too: it all goes in the round's pot. The round's longest
// serpent takes the whole pot, in P-PP; of two as long, the one that got
// there sooner (then the one played first). Rounds end every `roundDays`
// days on a Monday at 12:00 Helsinki, the first on `firstPayout`; a run
// belongs to the round it started in. `playsPerDay` runs a play day
// (12:00 to 12:00), whatever the round.
export const ENDURANCE = {
  entry: 1000,
  houseMatch: 1000,
  playsPerDay: 3,
  minutes: 10,
  roundDays: 14,
  firstPayout: '2026-12-14',
}

// What each run puts in the pot.
export const ENDURANCE_PER_RUN = ENDURANCE.entry + ENDURANCE.houseMatch

const DAY_MS = 24 * 60 * 60 * 1000
const dayNumber = (day) => Date.parse(`${day}T00:00:00Z`) / DAY_MS
const dayString = (n) => new Date(n * DAY_MS).toISOString().slice(0, 10)

// The round a play day (like "2026-12-20": from 12:00 that day to 12:00 the
// next) is in, by the Monday it pays out on ("2026-12-28"): every play day
// before the first payout's is in the first round.
export function enduranceRound(day) {
  const since = dayNumber(day) - dayNumber(ENDURANCE.firstPayout)
  const k = since < 0 ? 0 : Math.floor(since / ENDURANCE.roundDays) + 1
  return dayString(dayNumber(ENDURANCE.firstPayout) + k * ENDURANCE.roundDays)
}

// The round before `round` (null before the first).
export function roundBefore(round) {
  return round <= ENDURANCE.firstPayout ? null : dayString(dayNumber(round) - ENDURANCE.roundDays)
}

// The Monday a round pays out on ("2026-12-14"), as "Mon 14 Dec, 12:00".
export function payoutText(round) {
  const day = new Date(`${round}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })
  return `${day}, 12:00`
}

// A time from a run's start in steps (engine.js TICK_HZ, 120 a second), as
// "1:23.4".
export function clockText(ticks) {
  const tenths = Math.floor(ticks / 12)
  const minutes = Math.floor(tenths / 600)
  const seconds = ((tenths % 600) / 10).toFixed(1).padStart(4, '0')
  return `${minutes}:${seconds}`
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
