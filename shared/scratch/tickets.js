import { SCRATCH } from './config.js'

// Box Office Scratch's ticket types (config.js ticketTypes): looking one up,
// what its tiers pay, and when it's on sale. Shared by the server and the
// page, like config.js. `s` is only ever passed by odds.js and the tests, to
// try other numbers.

// The type keys, in the order the page lists them, and the type of anything
// that doesn't say: cards, jackpot wins and notifications from before there
// were ticket types were all Standard.
export const TICKET_TYPES = Object.keys(SCRATCH.ticketTypes)
export const DEFAULT_TICKET_TYPE = 'standard'

export const isTicketType = (key, s = SCRATCH) => typeof key === 'string' && Object.hasOwn(s.ticketTypes, key)

// The ticket type of a card, a jackpot win or a notification.
export const ticketTypeOf = (item) => (isTicketType(item?.ticketType) ? item.ticketType : DEFAULT_TICKET_TYPE)

// A type's settings, with its `key`, and:
//   jackpotContribution  what each ticket sold adds to its own jackpot,
//                        config.js's jackpotShare of the price, rounded to a
//                        whole point (a type can set its own instead). 0 for
//                        a type with no jackpot of its own (Gamma)
// An unknown key gets the default type, so callers that take a key from
// outside check it with isTicketType first.
export function ticketType(key, s = SCRATCH) {
  const found = isTicketType(key, s) ? key : DEFAULT_TICKET_TYPE
  const settings = s.ticketTypes[found]
  const ownPool = settings.jackpotSeed != null
  return {
    key: found,
    jackpotContribution: ownPool ? Math.round(settings.price * (s.jackpotShare ?? 0)) : 0,
    ...settings,
  }
}

// What a `key` card is dealt: { stars, goldenOneIn, radioactive }. A star
// ticket's are config.js's own (5 stars, a Golden Ticket on one card in
// 200, nothing radioactive); Gamma sets its own.
export function cardRules(key, s = SCRATCH) {
  const { card = {} } = ticketType(key, s)
  return { stars: s.stars, goldenOneIn: s.goldenTicketOneIn, radioactive: 0, ...card }
}

// Whether `key`'s cards hide stars to win tiers with (every type but Gamma).
export const hasStars = (key, s = SCRATCH) => cardRules(key, s).stars > 0

// Whether `key` has a jackpot pool of its own (every type but Gamma).
export const hasPool = (key, s = SCRATCH) => isTicketType(key, s) && s.ticketTypes[key].jackpotSeed != null

// The star tickets, and the types with a pool of their own, in the page's
// order. Today they're the same three: Standard, Premium and VIP.
export const STAR_TICKET_TYPES = TICKET_TYPES.filter((key) => hasStars(key))
export const POOL_TYPES = TICKET_TYPES.filter((key) => hasPool(key))

// Whether `key` has no fixed price: it costs a share of the biggest pool
// (Gamma).
export const pricedByJackpot = (key, s = SCRATCH) => isTicketType(key, s) && s.ticketTypes[key].price == null

// The biggest of the pools (`amounts`, { standard, premium, vip }): { type,
// amount }, the pricier ticket's on a tie. Gamma's jackpot, and what its
// price is a share of. null without any amounts.
export function biggestPool(amounts, s = SCRATCH) {
  let biggest = null
  for (const type of POOL_TYPES) {
    const amount = amounts?.[type]
    if (Number.isFinite(amount) && (!biggest || amount >= biggest.amount)) biggest = { type, amount }
  }
  return biggest
}

// What a `key` ticket costs with the pools at `amounts`: its fixed price, or
// for Gamma, its priceShare of the biggest pool, rounded up (null while the
// pools aren't known). The server charges this with the pools as they are
// the moment it's bought (utils/scratch.js buyCard).
export function priceOf(key, amounts, s = SCRATCH) {
  const type = ticketType(key, s)
  if (!pricedByJackpot(type.key, s)) return type.price
  const biggest = biggestPool(amounts, s)
  return biggest ? Math.ceil(biggest.amount * type.priceShare) : null
}

// "33%": the share of the biggest pool a `key` ticket priced by the
// jackpot costs (Gamma), for the page and its blurb.
export const priceShareText = (key, s = SCRATCH) => `${Math.round((ticketType(key, s).priceShare ?? 0) * 100)}%`

// How many `key` tickets one member can buy (config.js limits): { perDay,
// perWeek }, or null for a type anyone can buy as many of as they like.
export const buyLimits = (key, s = SCRATCH) => ticketType(key, s).limits ?? null

// "1 a day and 3 a week", for the page; null for a type without limits.
export function describeLimits(key, s = SCRATCH) {
  const limits = buyLimits(key, s)
  return limits && `${limits.perDay} a day and ${limits.perWeek} a week`
}

// What a `key` ticket that cost `price` spreads back between the pools: its
// poolFeed share, rounded up (Gamma's half); 0 for the rest.
export const poolFeedOf = (key, price, s = SCRATCH) => Math.ceil(price * (ticketType(key, s).poolFeed ?? 0))

// The tiers as `key`'s tickets pay them: config.js's tiers, each with `ppp`
// (null for the refund) and `refund`, or none for a ticket without stars
// (Gamma). A star ticket missing a prize throws, so a slip in config.js
// shows up at once, not in the middle of someone's card.
const tierCache = new Map()
export function ticketTiers(key, s = SCRATCH) {
  const type = ticketType(key, s)
  if (s === SCRATCH && tierCache.has(type.key)) return tierCache.get(type.key)

  const tiers = !hasStars(type.key, s) ? [] : s.tiers.map((tier) => {
    const prize = type.prizes?.[tier.scratch]
    if (!prize || (!prize.refund && !Number.isFinite(prize.ppp))) {
      throw new Error(`Box Office Scratch: the ${type.name} ticket has no prize for scratch ${tier.scratch} (shared/scratch/config.js)`)
    }
    return Object.freeze({ ...tier, ppp: prize.refund ? null : prize.ppp, refund: Boolean(prize.refund) })
  })

  if (s === SCRATCH) tierCache.set(type.key, tiers)
  return tiers
}

// ---- Opening hours ----

// "16:00" -> minutes since midnight (960). "24:00" is 1440.
function minutesOf(time) {
  const [hours, minutes] = time.split(':').map(Number)
  return hours * 60 + minutes
}

// What the clocks in `timeZone` show at `date`: { year, month, day, hour,
// minute, second }, month 1 to 12. One formatter per time zone: making them
// is slow, using them isn't.
const formatters = new Map()
function wallClock(date, timeZone) {
  let format = formatters.get(timeZone)
  if (!format) {
    format = new Intl.DateTimeFormat('en-GB', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      second: 'numeric',
    })
    formatters.set(timeZone, format)
  }
  const clock = {}
  for (const { type, value } of format.formatToParts(date)) {
    if (type !== 'literal') clock[type] = Number(value)
  }
  return clock
}

// How far ahead of UTC the clocks in `timeZone` are at `date`, in ms
// (three hours on a Helsinki summer's day, two in winter).
function zoneOffset(date, timeZone) {
  const c = wallClock(date, timeZone)
  return Date.UTC(c.year, c.month - 1, c.day, c.hour, c.minute, c.second) - Math.floor(date.getTime() / 1000) * 1000
}

// The moment the clocks in `timeZone` show `minutes` past midnight on `day`
// ({ year, month, day }). The day can run past the end of the month and the
// minutes past 1440: Date.UTC rolls them over. Measured twice, so a change
// of daylight saving time between the guess and the answer can't throw it.
function zonedMoment(day, minutes, timeZone) {
  const asUtc = Date.UTC(day.year, day.month - 1, day.day, 0, minutes)
  const first = asUtc - zoneOffset(new Date(asUtc), timeZone)
  return new Date(asUtc - zoneOffset(new Date(first), timeZone))
}

const ALWAYS_OPEN = Object.freeze({ open: true, opensAt: null, closesAt: null })

// Whether `key`'s tickets are on sale at `now`, and when that next changes:
// { open, opensAt, closesAt } (Dates). Shut, `opensAt` is when it opens next;
// open, `closesAt` is when it closes. Both null for a type that's always on
// sale. Worked out on the clocks of the type's own time zone, so the hours
// move with daylight saving time like everyone's clocks do.
export function ticketHours(key, now = new Date(), s = SCRATCH) {
  const { hours } = ticketType(key, s)
  if (!hours) return ALWAYS_OPEN

  const opens = minutesOf(hours.opens)
  const closes = minutesOf(hours.closes)
  if (opens === closes) return ALWAYS_OPEN

  const clock = wallClock(now, hours.timeZone)
  const minute = clock.hour * 60 + clock.minute + (clock.second + now.getUTCMilliseconds() / 1000) / 60
  const today = { year: clock.year, month: clock.month, day: clock.day }
  const tomorrow = { ...today, day: today.day + 1 }

  // Hours like 22:00 to 02:00 run past midnight.
  const overnight = opens > closes
  const open = overnight ? minute >= opens || minute < closes : minute >= opens && minute < closes

  if (open) {
    const day = overnight && minute >= opens ? tomorrow : today
    return { open, opensAt: null, closesAt: zonedMoment(day, closes, hours.timeZone) }
  }
  const day = !overnight && minute >= closes ? tomorrow : today
  return { open, opensAt: zonedMoment(day, opens, hours.timeZone), closesAt: null }
}

// "from 16:00 to midnight, Helsinki time", for the page and for the
// server's answer to someone buying out of hours.
export function describeHours(hours) {
  if (!hours) return 'all day'
  const clock = (time) => (time === '24:00' || time === '00:00' ? 'midnight' : time)
  const place = hours.timeZone.split('/').pop().replaceAll('_', ' ')
  return `from ${clock(hours.opens)} to ${clock(hours.closes)}, ${place} time`
}
