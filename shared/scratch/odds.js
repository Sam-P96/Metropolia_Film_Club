import { SCRATCH } from './config.js'
import { DEFAULT_TICKET_TYPE, POOL_TYPES, cardRules, hasPool, priceOf, ticketTiers, ticketType } from './tickets.js'

// The real odds of Box Office Scratch, worked out from config.js, for checking
// the simulation (backend/scripts/simulate-scratch.js).

// n choose k.
function choose(n, k) {
  if (k < 0 || k > n) return 0
  let result = 1
  for (let i = 1; i <= k; i++) result = (result * (n - k + i)) / i
  return result
}

// The chance your last needed star turns up on scratch `k`, scratching tiles
// in any order: the other needed stars somewhere in the first k - 1 tiles, a
// star on tile k, and the stars left over somewhere after it. The same on
// every ticket type: only what the tiers pay differs.
export function tierChance(k, s = SCRATCH) {
  const tiles = s.rows * s.cols
  return (choose(k - 1, s.starsToWin - 1) * choose(tiles - k, s.stars - s.starsToWin)) / choose(tiles, s.stars)
}

// What turns up among a `key` card's scratches, when all of them are used
// (or the card ends sooner): { golden, radioactive }, the chance of finding
// its Golden Ticket and of hitting a radioactive tile. The scratching stops
// at whichever special tile comes first, so with both on the card, each is
// found only if it comes before the other. Without a radioactive tile, the
// Golden Ticket is found when it's among the tiles scratched.
export function specialChances(key = DEFAULT_TICKET_TYPE, s = SCRATCH) {
  const { goldenOneIn, radioactive: r } = cardRules(key, s)
  const tiles = s.rows * s.cols
  const k = s.scratches

  // With a Golden Ticket on the card: r + 1 special tiles, the first of them
  // scratched on scratch j (any j up to k), one of them golden.
  let firstSpecial = 0
  for (let j = 1; j <= k; j++) firstSpecial += choose(tiles - j, r) / choose(tiles, r + 1)
  const withGolden = { golden: firstSpecial / (r + 1), radioactive: (firstSpecial * r) / (r + 1) }
  // Without one: any radioactive tile among those scratched.
  const radioactiveAlone = r ? 1 - choose(tiles - r, k) / choose(tiles, k) : 0

  const g = 1 / goldenOneIn
  return { golden: g * withGolden.golden, radioactive: g * withGolden.radioactive + (1 - g) * radioactiveAlone }
}

// For a ticket type (its key in config.js ticketTypes): each tier's chance,
// the chance of a loss, the chance of finding a Golden Ticket (when you use
// all your scratches) and of a radioactive tile, and the share of what's
// spent on that type's tickets that comes back to players over time
// ("return to player"). A star ticket's jackpot share counts each ticket's
// contribution to its type's pool, which all gets won in the end, plus the
// seed it starts from. Gamma costs a share of the biggest pool and wins
// that pool, so its `price` and `rtp` are with the pools at `amounts`
// (every pool at its seed unless told), the pool not moving in between.
// What a Gamma ticket feeds back into the pools isn't counted: it goes to
// whoever wins them later.
export function scratchOdds(key = DEFAULT_TICKET_TYPE, s = SCRATCH, amounts = null) {
  const type = ticketType(key, s)
  const seeds = Object.fromEntries(POOL_TYPES.map((pool) => [pool, ticketType(pool, s).jackpotSeed]))
  const pools = amounts ?? seeds
  const price = priceOf(type.key, pools, s)
  const tiers = ticketTiers(type.key, s).map((tier) => ({ ...tier, chance: tierChance(tier.scratch, s) }))
  const win = tiers.reduce((sum, tier) => sum + tier.chance, 0)
  const { golden, radioactive } = specialChances(type.key, s)

  const fromTiers = tiers.reduce((sum, tier) => sum + tier.chance * (tier.refund ? price : tier.ppp), 0)
  const fromJackpot = hasPool(type.key, s)
    ? type.jackpotContribution + golden * type.jackpotSeed
    : golden * Math.max(...POOL_TYPES.map((pool) => pools[pool]))

  return {
    type: type.key,
    price,
    tiers,
    loss: 1 - win - (tiers.length ? 0 : golden),
    golden,
    goldenOneIn: 1 / golden,
    radioactive,
    rtp: (fromTiers + fromJackpot) / price,
  }
}
