// Kino Kasino, the slot machine: everything about it that players may see,
// in this one file, read by the server (backend/utils/slots.js) and the page
// (pages/SlotMachine.jsx) alike. How often each symbol lands is NOT here:
// that's kept on the server (backend/games/slots/luck.js), and never sent
// to the page.
export const SLOTS = {
  // What the game is called, everywhere it's shown.
  name: 'Kino Kasino',

  reels: 5,
  rows: 3,

  // The bet covers all eleven lines. A line pays when it starts on the
  // leftmost reel, or the rightmost, with 3, 4 or 5 of the same symbol in a
  // row, or with a Gauntlet link (below): both ways are paid, but five in a
  // row only once (backend/games/slots/engine.js readBothWays). Every line
  // is paid separately and the wins added together. Each line is the row it passes through on each reel, left to
  // right (0 is the top row).
  paylines: [
    { key: 'top', name: 'Top row', rows: [0, 0, 0, 0, 0] },
    { key: 'middle', name: 'Middle row', rows: [1, 1, 1, 1, 1] },
    { key: 'bottom', name: 'Bottom row', rows: [2, 2, 2, 2, 2] },
    { key: 'v', name: 'V', rows: [0, 1, 2, 1, 0] },
    { key: 'invertedV', name: 'Inverted V', rows: [2, 1, 0, 1, 2] },
    { key: 'slideDown', name: 'Slide down', rows: [0, 0, 1, 2, 2] },
    { key: 'slideUp', name: 'Slide up', rows: [2, 2, 1, 0, 0] },
    { key: 'peak', name: 'Peak', rows: [1, 1, 0, 1, 1] },
    { key: 'dip', name: 'Dip', rows: [1, 1, 2, 1, 1] },
    { key: 'valley', name: 'Valley', rows: [0, 1, 1, 1, 0] },
    { key: 'hill', name: 'Hill', rows: [2, 1, 1, 1, 2] },
  ],

  // The symbols. `pays` is what 3, 4 and 5 in a row pay, as multiples of
  // the whole bet. Lines pay both ways, so wins come often: every pay is
  // scaled down from the old paytable (by about 0.56) to keep the base table
  // at about 90.7% (backend/games/slots/weights.js); 3 Tickets, Popcorns,
  // Maps and Rings pay back less than the bet, softening a losing spin, and
  // 5 logos are still the jackpot. `art` is what the reels show: an emoji, or an
  // image (a file in frontend/src/assets/Slot_Machine_Icons/reel/, or a
  // path from the site's root like /favicon.svg), to swap freely.
  symbols: [
    { key: 'ticket', name: 'Movie Ticket', rarity: 'Common', art: { emoji: '🎟️' }, pays: [0.33, 0.5, 0.67] },
    { key: 'popcorn', name: 'Popcorn', rarity: 'Common', art: { emoji: '🍿' }, pays: [0.39, 0.61, 1] },
    { key: 'map', name: "The Marauder's Map", rarity: 'Rare', art: { image: 'map.webp' }, pays: [0.5, 0.84, 1.67] },
    { key: 'ring', name: 'The One Ring', rarity: 'Rare', art: { image: 'ring.webp' }, pays: [0.56, 1, 2.01] },
    { key: 'gauntlet', name: 'Infinity Gauntlet', rarity: 'Epic', art: { image: 'gauntlet.webp' }, pays: [0.67, 1.34, 4.02] },
    // 5 in a row on any line is the jackpot instead of a 5-in-a-row pay.
    { key: 'logo', name: 'Kino Kaveri', rarity: 'Legendary', art: { image: '/favicon.svg' }, pays: [0.84, 1.67, null], jackpot: true },
  ],

  // The Infinity Gauntlet links Maps and Rings (backend/games/slots/engine.js):
  // a line starting with a run of only these, 3 or more long, with at least
  // one Gauntlet and at least one Map or Ring, pays as Maps or Rings of that
  // length. Only Maps (and Gauntlets) pay as Maps, only Rings as Rings, and
  // both together as one or the other, by a coin flip on the server.
  link: { by: 'gauntlet', links: ['map', 'ring'] },

  // 5 Kino Kaveri logos on a line pay this many times the bet.
  jackpotMultiplier: 2000,

  // A win of this many times the bet or more is a big win.
  bigWinMultiple: 20,

  // Bets go up and down in whole PP, from this many; MAX bets everything.
  minBet: 1,

  // Add credits: the quick buttons, which add to the amount picked.
  quickCredits: [10, 50],

  // Cash out: P-PP winnings taken back to the wallet are capped each day
  // (12:00 to 12:00 Helsinki time) at this many times what the richest
  // member held at 12:00.
  cashOutCapMultiple: 3,

  // A machine nobody has touched (no credits added, spin or cash out) for
  // this many minutes cashes itself out: what the cap allows goes back to
  // the wallet, and whatever's left (P-PP over the cap, fractions) is gone.
  idleCashOutMinutes: 15,
}

// Every symbol by its key.
export const SYMBOL_BY_KEY = Object.fromEntries(SLOTS.symbols.map((symbol) => [symbol.key, symbol]))
