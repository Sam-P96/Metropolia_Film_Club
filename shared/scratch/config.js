// Box Office Scratch: every number the game runs on, in this one file, so it
// can be rebalanced without touching the game itself. The server
// (backend/games/scratch/engine.js, backend/utils/scratch.js) and the page
// (pages/ScratchGame.jsx) both read it, so they always agree. The real odds
// are worked out from these numbers (odds.js), so they stay true after a
// change. tickets.js looks things up in it for both.
export const SCRATCH = {
  // ---- The rules, the same on every ticket ----

  // The card: a grid of tiles, this many of them stars, the rest blank (a
  // star ticket's; Gamma deals its own, below).
  rows: 4,
  cols: 4,
  stars: 5,

  // How many stars make a win, and how many tiles one ticket lets you scratch.
  starsToWin: 3,
  scratches: 7,

  // One card in this many hides a Golden Ticket on one of its blank tiles.
  goldenTicketOneIn: 200,

  // Past `every` tickets in a day (all tiers counted together, by the
  // Helsinki date), the Golden Ticket's chance halves for each `every` more
  // bought: tickets 51-100 are 1 in 400, 101-150 1 in 800, and so on. Never
  // in a Golden Rush window, when the rush's odds go for everyone.
  bulkGolden: { every: 50, factor: 2 },

  // The tiers, by the scratch your last needed star turns up on. Every
  // `scratch` from starsToWin to scratches needs a row here, and a prize in
  // every ticket type below.
  tiers: [
    { scratch: 3, key: 'smash', name: 'Box Office Smash' },
    { scratch: 4, key: 'darling', name: 'Critical Darling' },
    { scratch: 5, key: 'cult', name: 'Cult Classic' },
    { scratch: 6, key: 'sleeper', name: 'Sleeper Hit' },
    { scratch: 7, key: 'dvd', name: 'Straight to DVD' },
  ],

  // Not enough stars by the last scratch.
  loss: { key: 'bomb', name: 'Box Office Bomb' },

  // How much of what every star ticket costs goes into its own type's
  // jackpot: 90%, so a 10 point ticket adds 9 (tickets.js ticketType, as
  // `jackpotContribution`).
  jackpotShare: 0.9,

  // Every jackpot pool also grows by `jackpotGrowth` of itself a day (1%,
  // rounded down to a whole point), from 00:00 Helsinki, and none grows past
  // `jackpotMax` P-PP: tickets, feeds and growth that would take a pool
  // further only take it to the cap, so all three can be at it at once
  // (backend/utils/scratch.js growJackpots, addToPool).
  jackpotGrowth: 0.01,
  jackpotMax: 3000000,

  // How points shared between the three jackpot pools are split: what's fed
  // in from elsewhere on the site (backend/config/jackpotFeed.js), and what
  // a Gamma ticket feeds in. Adds up to 1.
  jackpotSplit: { standard: 0.15, premium: 0.35, vip: 0.5 },

  // ---- The tickets on sale ----
  // The page lists them in this order: the star tickets cheapest first,
  // then Gamma. A star ticket has:
  //   price                what it costs, in points: PP first, then P-PP
  //                        for the rest, like every other bet on the site
  //   prizes               what a win pays, by the scratch the last needed
  //                        star turns up on. `ppp` is paid in P-PP; `refund`
  //                        hands back exactly what the ticket cost (PP as
  //                        PP, P-PP as P-PP)
  //   jackpotSeed          its own jackpot, in P-PP: what the pool starts at,
  //                        and goes back to after someone wins it
  //   hours                null if it's always on sale. Otherwise it's on
  //                        sale from `opens` up to (not including) `closes`
  //                        by the clocks in `timeZone`, daylight saving time
  //                        and all; '24:00' is the midnight that ends the
  //                        day. The server checks it, never the member's
  //                        own clock. A card bought in time can be finished
  //                        after closing.
  ticketTypes: {
    standard: {
      name: 'Standard',
      price: 10,
      prizes: { 3: { ppp: 80 }, 4: { ppp: 40 }, 5: { ppp: 20 }, 6: { ppp: 15 }, 7: { refund: true } },
      jackpotSeed: 150,
      hours: null,
    },
    premium: {
      name: 'Premium',
      price: 20,
      prizes: { 3: { ppp: 165 }, 4: { ppp: 85 }, 5: { ppp: 40 }, 6: { ppp: 35 }, 7: { refund: true } },
      jackpotSeed: 315,
      hours: null,
    },
    vip: {
      name: 'VIP',
      price: 30,
      prizes: { 3: { ppp: 265 }, 4: { ppp: 130 }, 5: { ppp: 65 }, 6: { ppp: 50 }, 7: { refund: true } },
      jackpotSeed: 485,
      hours: { timeZone: 'Europe/Helsinki', opens: '16:00', closes: '24:00' },
    },

    // No stars and no jackpot of its own: its jackpot is whichever of the
    // three pools is the biggest. Every card hides one Golden Ticket and one
    // radioactive tile among blanks, and gets the same scratches as the
    // others. Finding the Golden Ticket wins the biggest pool at that moment,
    // all of it (it goes back to its seed, like any jackpot win). Either
    // special tile ends the card: the radioactive one with nothing won, its
    // scratches left lost.
    //   price: null  it has no fixed price: it costs `priceShare` of the
    //                biggest pool at the moment it's bought, rounded up to
    //                a whole point (a 180,000 pool: 59,400)
    //   card         what's dealt: `stars`, one card in `goldenOneIn` with a
    //                Golden Ticket (1: every card), and `radioactive` tiles
    //   poolFeed     this share of what it cost, rounded up, goes back into
    //                the three pools, split by jackpotSplit. The rest is
    //                gone for good
    //   limits       how many one member can buy: `perDay` a day and
    //                `perWeek` a week (Monday to Sunday), by the Helsinki
    //                date it was bought on
    gamma: {
      name: 'Gamma',
      price: null,
      priceShare: 0.33,
      card: { stars: 0, goldenOneIn: 1, radioactive: 1 },
      poolFeed: 0.5,
      limits: { perDay: 1, perWeek: 3 },
      hours: null,
    },
  },
}
