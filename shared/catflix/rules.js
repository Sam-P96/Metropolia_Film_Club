// Catflix No Chill's rules: pets, their meters, the shop, the Room Room and
// its weather. The server enforces them (backend/utils/catflix/); the pages
// show them (frontend/src/components/catflix/). The pets themselves (their
// looks: registered forms and base forms) are made by admins in Pet Forge.
//
// Every pet is a magical egg cat: gender neutral, and they don't breed.

export const CATFLIX = {
  name: 'Catflix No Chill',

  // An event page's Reward Mode award, for attending the event
  // (backend/utils/catflix/awards.js): a pack, P-PP, and a FREE PLAY ticket
  // for Box Office Scratch (`freePlay`, a ticket type in
  // shared/scratch/config.js). FREE PLAY tickets don't stack: a member
  // holding one already doesn't get a second.
  eventAward: { pack: 'blackGold', ppp: 10000, freePlay: 'gamma' },

  // The rarities of registered forms, and so of cards, from the commonest.
  rarities: ['common', 'uncommon', 'rare', 'epic', 'legendary'],

  // Booster packs: each card is rolled on its own (odds below) from the
  // registered forms. A rarity with no forms yet gives a common instead.
  packs: {
    single: { name: 'Single Pack', cards: 1, price: 75000 },
    triple: { name: 'Triple Pack', cards: 3, price: 150000 },
    blackGold: { name: 'Black & Gold Pack', cards: 7, price: 300000 },
    rainbow: { name: 'Rainbow Pack', cards: 15, price: 600000 },
    whiteGold: { name: 'White & Gold Pack', cards: 30, price: 1000000 },
    glitch: { name: 'Glitch Pack', cards: 100, price: 3000000 },
  },
  // % a card, by rarity.
  odds: [
    ['common', 50],
    ['uncommon', 20],
    ['rare', 15],
    ['epic', 10],
    ['legendary', 5],
  ],
  // The Spell Forge: this many cards of one rarity make one of the next.
  forgeCards: 3,
  // Trade Spell: a card (and points, if you like) offered to a friend, who
  // has `answerDays` to say what they'll give for it (a card, a card and
  // points, or just points); then you have `answerDays` to take it. Each
  // side's card and points are held while the trade's open. At most
  // `openMax` open trades a member has started, and `maxPoints` points a
  // side.
  trades: { answerDays: 3, openMax: 10, maxPoints: 1000000 },

  // Aura crystals: each unlocks an aura for your pet. Half price in the
  // Black Friday Sale (shared/events.js).
  auras: {
    ember: { name: 'Ember', price: 500000 },
    frost: { name: 'Frost', price: 500000 },
    verdant: { name: 'Verdant', price: 500000 },
    void: { name: 'Void', price: 500000 },
    storm: { name: 'Storm', price: 500000 },
    celestial: { name: 'Celestial', price: 500000 },
    sakura: { name: 'Sakura Storm', price: 500000 },
    rain: { name: 'Rain Cloud', price: 800000 },
  },

  // Pet food: a bag is 3 servings, and nobody holds more than 100.
  food: { price: 3, servings: 3, max: 100 },
  // Toys: balls to drop in a pet room (your own pet's, or the one you're
  // visiting on a Play Date) or on an Explore map. Any cat there knocks them
  // about: each knock is +`happiness` happiness for the cat that knocked it,
  // with no daily cap, and uses up 1 of the ball's `durability` (the knocks
  // it lasts); a worn-out ball is gone. One of each kind at a time: another
  // can be bought once it's worn out. The server counts at most one knock a
  // player every `knockEveryMs` (backend/utils/catflix/toys.js).
  toys: {
    happiness: 5,
    // A knock by someone else's pet (on a Play Date, a visitor's in your room, or in Explore): its love for you goes up this much.
    loveForVisitor: 1,
    knockEveryMs: 1000,
    balls: {
      beach: { name: 'Beach ball', price: 1000, durability: 100 },
      soccer: { name: 'Soccer ball', price: 2000, durability: 200 },
      basketball: { name: 'Basketball', price: 3000, durability: 300 },
      yarn: { name: 'Yarn ball', price: 10000, durability: 1000 },
    },
  },

  // Pet room styles: Cozy is everyone's; the rest are bought once each.
  roomStyles: {
    cozy: { name: 'Cozy', price: 0 },
    cute: { name: 'Cute', price: 500 },
    gothic: { name: 'Gothic', price: 500 },
    punk: { name: 'Punk', price: 500 },
    scifi: { name: 'Sci-fi', price: 500 },
  },

  // The free egg: tap it this many times to hatch it.
  eggTaps: 100,

  // A pet's meters, 0 to 100. A new pet's start between these.
  meterMax: 100,
  startMeters: [35, 75],

  // Hunger: 100 is full. A feed adds `perFeed`; three feeds, or reaching
  // 100, keeps them full for `fullHours`, and after that hunger drops
  // `perHour`. Below `hungryBelow`, they lose 1 happiness an hour.
  hunger: { perFeed: 34, feedsToFill: 3, fullHours: 24, perHour: 4, hungryBelow: 15 },

  // Poop: one every `everyHours` (at most `max` in the room). Each one not
  // scooped up costs 1 happiness every `costEveryHours`.
  poop: { everyHours: 8, max: 5, costEveryHours: 2 },

  // Love: one meter for the owner, and one for each other player who has
  // cared for them. Below `ownerBelow` happiness, love for the owner drops
  // 1 an hour; below `othersBelow`, love for everyone else does. Others
  // only earn love while happiness is below `othersEarnBelow`.
  love: { ownerBelow: 50, othersBelow: 25, othersEarnBelow: 50 },

  // Care, by the owner or on a Play Date. A praise within `comboMinutes` of
  // a scold by the same player is a scold-then-praise. A plain praise is +1
  // happiness, for up to `praisePerDay` happiness a day from each player
  // (whichever pets they praise), from 00:00 Helsinki. A praise that can't
  // make the pet any happier (it's at 100) doesn't count.
  care: {
    feed: { hunger: 34, love: 1 },
    brush: { happiness: 1, love: 1 },
    scoop: { love: 1 },
    praise: { happiness: 1 },
    praisePerDay: 50,
    scoldThenPraise: { love: 2, happiness: 2, confidence: -1 },
    scold: { confidence: 2, happiness: -1 },
    comboMinutes: 10,
  },

  // A friend's cat that loves you: once a day (from 12:00 Helsinki), a cat
  // whose love for you is `loveAtLeast` or more, whose owner is your friend
  // (you follow each other), has a `chance` of bringing you a gift: `share`
  // of its owner's PP, as P-PP. The gift is new points, not taken from the
  // owner. You're told (backend/utils/catflix/gifts.js).
  friendGift: { loveAtLeast: 80, chance: 0.05, share: 0.05 },

  // The Room Room: what pets do to each other there.
  //   play   both pets +1 happiness
  //   pet    the other pet +2 happiness and +1 confidence
  //   bully  if yours is the more confident: yours +1 confidence, both -1
  //          happiness; if not (or as confident): both -1 confidence and
  //          -1 happiness
  // Bullying (and scolding on a Play Date) once an hour for each pet; every
  // other action and kind of care isn't limited, and neither is your own
  // pet's care at home.
  actionEveryMs: 60 * 60 * 1000,
  limitedActions: ['bully', 'scold'],

  // The Room Room: 7 pets a room (yours included), each other one a
  // friend's half the time when there are friends' pets to choose from.
  // A cat with happiness below `sadBelow` idles in its sad animation (Explore
  // and the pet room). One with none at all (0) only turns up on
  // `gloomMap` in Explore.
  mood: { sadBelow: 20, gloomMap: 'graveyard' },

  room: { pets: 7, friendShare: 0.5, defaultMap: 'school' },
  // Explore (the Room Room): the map it opens on. Half the time
  // `startMap`, otherwise one of the other maps at random. A sad cat
  // (happiness below mood.sadBelow) opens on the graveyard
  // (mood.gloomMap) `sadGraveyard` of the time, and on `startMap` the rest
  // (exploreStartMap).
  explore: { startMap: 'school', startShare: 0.5, sadGraveyard: 0.9 },
  // Explore's coins: every play day (from 12:00 Helsinki) there's a coin on
  // `count` maps picked at random, never on those in `notOn`, the same
  // maps and spots for everyone (coinMapsFor, coinSpotFor). Tapping one
  // gives `share` of your daily PP (one a review you've written), rounded
  // up, in PP: each coin once a play day for each member
  // (backend/utils/catflix/coins.js).
  coins: { count: 3, share: 0.5, notOn: ['christmas'] },
  // Football Mode: one match at a time, five members' cats a side, played
  // by the server only while someone has the tab open (backend/utils/
  // catflix/football.js, the match itself: public/pet-forge/
  // football-engine.js). Every goal pays each member on the team that
  // scored `goalShare` of their daily PP (one a review, doubled with
  // Favourite Film Picker's bonus) for every member watching the match
  // when it goes in (at least one: it only plays while someone is), rounded
  // up, in P-PP, watching or not. Someone who starts watching invites
  // everyone else to come and watch too (one notification each, back to
  // the top at most once every `noticeEveryMs`).
  // Each member has one Football Mode notification, which grows with every
  // goal and comes back to the top (and to their phone) at most once every
  // `noticeEveryMs`. The match stops when nobody's looked for `pauseMs`;
  // after it ends, the score shows for `resultMs`, then a new one starts
  // on a stadium picked at random, with new cats. One left unwatched for
  // `staleMs` is called off for a new one. Playing does a cat good: each
  // member's cat on the pitch gets `happinessPerSecond` happiness for every
  // second of the match it plays, and `confidencePerMinute` confidence for
  // every minute (up to meterMax). And a watch streak: `watchStreak.minutes`
  // with the tab open in a day (Helsinki time), `days` days in a row, gets a
  // free `pack`, once a week (Monday to Sunday): a streak is the week's it
  // starts in, so one from a Saturday to a Monday is that week's, and the
  // next week's is still to be had.
  football: {
    goalShare: 0.01,
    noticeEveryMs: 60 * 60 * 1000,
    pauseMs: 8000,
    resultMs: 12000,
    staleMs: 60 * 60 * 1000,
    happinessPerSecond: 1,
    confidencePerMinute: 2,
    watchStreak: { minutes: 5, days: 3, pack: 'single' },
  },
  // Soccer Spells: spell cards for Football Mode, bought in the shop (each
  // `price`, PP first, then P-PP) and kept for good. A pet wears one at a
  // time (the Pet tab's Soccer Spells box), in place of the spell its room
  // gives it; house cats always have one of these instead of a room's.
  // How each one works: backend/public/pet-forge/football-engine.js SPELLS.
  soccerSpells: {
    shadowClone: { name: 'Shadow Clone', price: 1000 },
    kiWave: { name: 'Ki Wave', price: 1000 },
    impactCharge: { name: 'Impact Charge', price: 1000 },
    waterPrison: { name: 'Water Prison', price: 1000 },
  },
  maps: {
    theatre: { name: 'Theatre', indoor: true },
    graveyard: { name: 'Graveyard' },
    catpark: { name: 'Cat park' },
    school: { name: 'School' },
    cafeteria: { name: 'Cafeteria', indoor: true },
    christmas: { name: 'Christmas', snowy: true },
  },

  // Ruin Run: your pet runs through the ruined city, faster and faster.
  // You bet first (PP first, then P-PP): one of `bets`, nothing in
  // between. When the run ends, every 1% of speed above 100%
  // pays back `backPerPercent`% of the bet, with no cap: 150% speed gives
  // the bet back, 200% twice it, 300% four times it. Like Forrest Bounce,
  // `cashOutsPerDay` runs a play day (12:00 to 12:00 Helsinki) can be
  // cashed out; a run can be thrown away to keep the cash-out, and once
  // they're used it's free play (no bet, nothing paid) until 12:00. Every
  // run your pet finishes gives it +`confidence` confidence. The server
  // plays every run again to check it (backend/public/pet-forge/ruin-engine.js).
  // Like Forrest Bounce's, a cash-out goes out to the player's followers,
  // and to every member if it paid `bigWinTimes` the bet or more (350%
  // speed); a new best speed goes out to every member.
  ruinRun: { bets: [1, 10, 30, 50, 100, 500, 1000], backPerPercent: 2, cashOutsPerDay: 3, confidence: 1, bigWinTimes: 5 },

  // Nekomusume: Kitty Race: `racers` cats race, yours among them, and you
  // bet up to `maxBet` on it (PP first, then P-PP). Every cat has the same
  // chance; if yours wins you get `pays` times your bet (the bet back in
  // the coins it was paid in, the rest in P-PP), by how many members race:
  // alone 10x, two 15x, three or four 20x, five or more 25x (kittyRacePays). Race alone, against 9
  // house cats, or open a race any member can join (they're all invited),
  // up to `racers` of you; house cats fill the rest. It
  // starts when the host says, or by itself `lobbyMinutes` after it opened.
  // Every race is on one of the `maps`, picked at random.
  // A share of every bet lost goes to the Box Office Scratch jackpots
  // (backend/config/jackpotFeed.js).
  kittyRace: {
    racers: 10,
    maxBet: 5000,
    bets: [10, 100, 500, 1000, 5000],
    // Times the bet a win pays, by members racing (1, 2, 3, 4, 5 or more).
    pays: [10, 15, 20, 20, 25],
    lobbyMinutes: 5,
    // From the start: a moment for everyone's page to catch up, the 3 s
    // countdown, then the race (the winner finishes at 60 s, the last cat
    // by about 75 s).
    leadMs: 2000,
    countdownMs: 3000,
    raceMs: 78000,
    // The winner crosses the line this far into the race (after the
    // countdown); backend/public/pet-forge/forge.js RACE.winnerMs plays it so.
    winnerMs: 60000,
    // Cheat items, from the pet shop (`price` PP each, PP first, then P-PP):
    // a stick of TNT or a Banana Peel (`a`: what it is, with its article),
    // thrown at a cat in a lane while the race runs, up
    // to the winner's finish. One a race for each member: racing, at any cat
    // but their own; watching, only at members' cats whose owners have PvP
    // on. It reaches its cat `flightMs` after it's thrown (so every page sees
    // it coming). Thrown before the last `lateMs` before the winner's finish,
    // it knocks that cat out of the race in `hit` of throws: it stops there,
    // sad, and loses; if it was going to win, the next cat in line wins, even
    // the thrower's. Thrown later than that, it always misses: the cat jumps
    // it. Each house cat throws one in `houseCat` of races, at any other cat,
    // any time from `houseFrom` ms in to the winner's finish. (One that would
    // leave no cat to cross the line misses instead.)
    cheats: {
      items: { tnt: { name: 'TNT', a: 'TNT', price: 200 }, banana: { name: 'Banana Peel', a: 'a Banana Peel', price: 200 } },
      hit: 0.8,
      lateMs: 15000,
      flightMs: 2500,
      houseCat: 0.3,
      houseFrom: 4000,
    },
    maps: {
      stadium: { name: 'Stadium' },
      river: { name: 'Riverside' },
      ruins: { name: 'Ruins' },
      theatre: { name: 'Theatre', indoor: true },
    },
    // Mishaps, each in that share of races, never to the winner (so every
    // cat still has the same chance), any of them in the same race: a
    // brawl, a cat attacking the cat in the next lane (any time from
    // `brawlFrom` to `brawlTo` ms in, so anywhere along the track), both
    // stopping there and losing, last; in `secondBrawl` of those, another
    // two cats brawl too (four in all), somewhere else. Celebrating too
    // soon: a cat leading into the finish stops just short of the line to
    // celebrate while the rest go past, and comes in behind them. And when
    // it's raining on the track (rain or a thunderstorm), in `lightning` of
    // races a cat is struck by lightning (any time from `lightningFrom` to
    // `lightningTo` ms in): pitch black and sad, it stops there and loses.
    // And in `quit` of races a cat takes the lead (some time from `quitFrom`
    // to `quitTo` ms in), two cats overtake it, and it gives up: it stops
    // running, sad, and loses.
    mishaps: { brawl: 0.5, secondBrawl: 0.5, celebrate: 0.2, brawlFrom: 8000, brawlTo: 52000, lightning: 0.5, lightningFrom: 8000, lightningTo: 55000, rainy: ['rain', 'thunder'], quit: 0.1, quitFrom: 15000, quitTo: 45000 },
    // The house cats' names.
    houseCats: ['Mochi', 'Tofu', 'Nori', 'Miso', 'Yuzu', 'Taro', 'Kiki', 'Momo', 'Sushi', 'Boba', 'Udon', 'Kuro', 'Shiro', 'Sora', 'Hana', 'Kinako'],
  },
}

// What a Kitty Race win pays, times the bet, with `members` members racing.
export function kittyRacePays(members) {
  const pays = CATFLIX.kittyRace.pays
  return pays[Math.min(Math.max(members, 1), pays.length) - 1]
}

// What a Ruin Run pays at `speed`% for a bet of `bet`: 2% of the bet for
// every 1% above 100, rounded down. 10 at 154%: 10 × 2 × 54 / 100 = 10.8 → 10.
export function ruinPayout(bet, speed) {
  const above = Math.max(0, Math.floor(speed) - 100)
  return Math.floor((bet * CATFLIX.ruinRun.backPerPercent * above) / 100)
}

export const RARITY_COLORS = { common: '#e8e8e8', uncommon: '#5fd35a', rare: '#3fa8ff', epic: '#b45cff', legendary: '#ff9f2e' }

// The rarity after `rarity` (the Spell Forge's), or null after legendary.
export function nextRarity(rarity) {
  const index = CATFLIX.rarities.indexOf(rarity)
  return index < 0 || index === CATFLIX.rarities.length - 1 ? null : CATFLIX.rarities[index + 1]
}

// A card's rarity, rolled from the odds. `random` gives 0 to 1.
export function rollRarity(random = Math.random) {
  let roll = random() * 100
  for (const [rarity, weight] of CATFLIX.odds) {
    if (roll < weight) return rarity
    roll -= weight
  }
  return 'common'
}

// ---- Explore ----

// The map Explore opens on for a cat with `happiness` (null: no pet yet).
// `random` gives 0 to 1.
export function exploreStartMap(happiness, random = Math.random) {
  const { startMap, startShare, sadGraveyard } = CATFLIX.explore
  if (typeof happiness === 'number' && happiness < CATFLIX.mood.sadBelow) return random() < sadGraveyard ? CATFLIX.mood.gloomMap : startMap
  if (random() < startShare) return startMap
  const others = Object.keys(CATFLIX.maps).filter((map) => map !== startMap)
  return others[Math.min(others.length - 1, Math.floor(random() * others.length))]
}

// The maps with a coin on the play day `day` ("2026-11-24": the day its
// 12:00 starts it).
export function coinMapsFor(day) {
  const { count, notOn } = CATFLIX.coins
  return Object.keys(CATFLIX.maps)
    .filter((map) => !notOn.includes(map))
    .map((map) => [hashUnit(`${day}|coin|${map}`), map])
    .sort((a, b) => a[0] - b[0])
    .slice(0, count)
    .map(([, map]) => map)
}

// Where the coin on `map` is on `day`: { x, y }, each 0 to 1 across the
// floor (left to right, back to front).
export function coinSpotFor(day, map) {
  return { x: hashUnit(`${day}|coin-x|${map}`), y: hashUnit(`${day}|coin-y|${map}`) }
}

// ---- Weather ----
// The same for everyone, changing 6 times a day (every 4 hours, Helsinki
// time). Indoor maps have none; the Christmas map is only ever clear or
// snowy.
export const WEATHER_SLOT_HOURS = 4

// A number from 0 to 1, the same every time for `text`.
function hashUnit(text) {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return ((h >>> 0) % 100000) / 100000
}

// The weather on `map` in the 4 hours `slot` names ("2026-11-24#3": the
// Helsinki day and which 4 hours of it), or null indoors. The Christmas
// map: clear or snow, half and half. The rest: clear half the time, rain
// 30% and thunder 20% (they're drawn with no snow). `maps`: the Room
// Room's, or Kitty Race's tracks.
export function weatherFor(map, slot, maps = CATFLIX.maps) {
  const info = maps[map]
  if (!info || info.indoor) return null
  const roll = hashUnit(`${slot}|${map}`)
  if (info.snowy) return roll < 0.5 ? 'sunny' : 'snow'
  return roll < 0.5 ? 'sunny' : roll < 0.8 ? 'rain' : 'thunder'
}

// Which 4 hours `date` is in, in Helsinki: "2026-11-24#3".
export function weatherSlot(date = new Date()) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Helsinki', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' })
      .formatToParts(date)
      .map((part) => [part.type, part.value])
  )
  return `${parts.year}-${parts.month}-${parts.day}#${Math.floor(Number(parts.hour) / WEATHER_SLOT_HOURS)}`
}
