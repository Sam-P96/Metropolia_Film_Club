// Favourite Film Picker: the rules both the server (backend/utils/picker.js)
// and the pages share.

export const PICKER = {
  // The modes, in the order the landing page shows them. Only Rank All
  // counts for the bonus; Rank All and Rank MCU open Compare.
  modes: ['all', 'top', 'mcu'],
  // Rank Top Movies: films rated at least this many stars (0.5 to 5, in
  // half steps). Films reviewed without stars are left out.
  defaultMinStars: 4,
  // The top this many go on a member's profile (MAX_FAVOURITES in
  // backend/controllers/userControllers.js).
  topN: 4,
  // How many picks Undo can take back.
  maxUndo: 10,
  // Finishing Rank All with at least this many films in it doubles a
  // member's daily PP and their PP cap (backend/utils/wallet.js).
  bonusMinFilms: 100,
  bonusTimes: 2,
}

export const MODE_NAMES = { all: 'Rank All', top: 'Rank Top Movies', mcu: 'Rank MCU' }

export const isMode = (mode) => PICKER.modes.includes(mode)

// A minimum star rating from a page: 0.5 to 5 in half steps, else the
// default.
export function minStarsOf(value) {
  const n = Number(value)
  return Number.isFinite(n) && n >= 0.5 && n <= 5 && Number.isInteger(n * 2) ? n : PICKER.defaultMinStars
}

// The Marvel Cinematic Universe's films the MCU list starts with, as
// [TMDB id, phase, title, year]. The list itself is kept in the database
// (backend/utils/pickerMcu.js), and admins add to it or take from it on
// the admin panel's MCU films page (/admin/mcu).
export const MCU_DEFAULTS = [
  [1726, 1, 'Iron Man', 2008], [1724, 1, 'The Incredible Hulk', 2008], [10138, 1, 'Iron Man 2', 2010],
  [10195, 1, 'Thor', 2011], [1771, 1, 'Captain America: The First Avenger', 2011], [24428, 1, 'The Avengers', 2012],
  [68721, 2, 'Iron Man 3', 2013], [76338, 2, 'Thor: The Dark World', 2013], [100402, 2, 'Captain America: The Winter Soldier', 2014],
  [118340, 2, 'Guardians of the Galaxy', 2014], [99861, 2, 'Avengers: Age of Ultron', 2015], [102899, 2, 'Ant-Man', 2015],
  [271110, 3, 'Captain America: Civil War', 2016], [284052, 3, 'Doctor Strange', 2016], [283995, 3, 'Guardians of the Galaxy Vol. 2', 2017],
  [315635, 3, 'Spider-Man: Homecoming', 2017], [284053, 3, 'Thor: Ragnarok', 2017], [284054, 3, 'Black Panther', 2018],
  [299536, 3, 'Avengers: Infinity War', 2018], [363088, 3, 'Ant-Man and the Wasp', 2018], [299537, 3, 'Captain Marvel', 2019],
  [299534, 3, 'Avengers: Endgame', 2019], [429617, 3, 'Spider-Man: Far From Home', 2019],
  [497698, 4, 'Black Widow', 2021], [566525, 4, 'Shang-Chi and the Legend of the Ten Rings', 2021], [524434, 4, 'Eternals', 2021],
  [634649, 4, 'Spider-Man: No Way Home', 2021], [453395, 4, 'Doctor Strange in the Multiverse of Madness', 2022],
  [616037, 4, 'Thor: Love and Thunder', 2022], [505642, 4, 'Black Panther: Wakanda Forever', 2022],
  [640146, 5, 'Ant-Man and the Wasp: Quantumania', 2023], [447365, 5, 'Guardians of the Galaxy Vol. 3', 2023], [609681, 5, 'The Marvels', 2023],
  [533535, 5, 'Deadpool & Wolverine', 2024], [822119, 5, 'Captain America: Brave New World', 2025], [986056, 5, 'Thunderbolts*', 2025],
  [617126, 6, 'The Fantastic Four: First Steps', 2025],
].map(([tmdbId, phase, title, year]) => ({ tmdbId, phase, title, year, posterPath: null }))

// The MCU's phases an admin can give a film (null: none given).
export const MCU_PHASES = [1, 2, 3, 4, 5, 6, 7]

// The films a mode ranks, from a member's films ({ tmdbId, rating }), which
// are only ever films they've rated or reviewed: Rank All every one, Rank
// Top Movies those rated `minStars` or more, Rank MCU those on the MCU list
// (`mcu`: a Map or Set of its TMDB ids).
export function filmsInMode(films, mode, minStars = PICKER.defaultMinStars, mcu = new Set()) {
  if (mode === 'top') return films.filter((film) => film.rating != null && film.rating >= minStars)
  if (mode === 'mcu') return films.filter((film) => mcu.has(film.tmdbId))
  return films
}

// How many pairs of `values` are in rising order (i before j, values[i] <
// values[j]), counted while merge sorting them: fast enough to compare
// every two members' long rankings.
function risingPairs(values) {
  let count = 0
  const sort = (list) => {
    if (list.length < 2) return list
    const mid = list.length >> 1
    const left = sort(list.slice(0, mid))
    const right = sort(list.slice(mid))
    const out = []
    let i = 0
    for (const value of right) {
      while (i < left.length && left[i] < value) out.push(left[i++])
      // Every left value placed so far is below this one.
      count += i
      out.push(value)
    }
    while (i < left.length) out.push(left[i++])
    return out
  }
  sort(values)
  return count
}

// How alike two rankings of the same films are, as a whole percent: the
// share of pairs of films both put in the same order (0 to 100). null with
// fewer than 2 films. (A film of `mine` that `theirs` hasn't got counts in
// no pair's favour.)
export function agreement(mine, theirs) {
  const at = new Map(theirs.map((id, i) => [id, i]))
  const pairs = (mine.length * (mine.length - 1)) / 2
  if (!pairs) return null
  const places = mine.map((id) => at.get(id)).filter((place) => place !== undefined)
  return Math.round((risingPairs(places) / pairs) * 100)
}

// Two orders cut down to the films both have, each keeping its own order:
// [mine, theirs]. `keep` (optional) leaves out any other film too.
export function sharedOrders(mine, theirs, keep = () => true) {
  const inTheirs = new Set(theirs)
  const a = mine.filter((id) => inTheirs.has(id) && keep(id))
  const inA = new Set(a)
  return [a, theirs.filter((id) => inA.has(id))]
}

// Most alike first. A pair with fewer than 2 films in common (no
// agreement) goes last; on a tie, the one with more films in common first.
export const byAgreement = (x, y) => (y.agreement ?? -1) - (x.agreement ?? -1) || y.shared - x.shared

// Every pair of `rankings` ([{ id, order }]): { a, b, agreement, shared },
// how alike their orders are over the films both ranked and how many films
// that is, most alike first (byAgreement).
export function rankedPairs(rankings) {
  const pairs = []
  for (let i = 0; i < rankings.length; i++) {
    for (let j = i + 1; j < rankings.length; j++) {
      const [mine, theirs] = sharedOrders(rankings[i].order, rankings[j].order)
      pairs.push({ a: rankings[i].id, b: rankings[j].id, agreement: agreement(mine, theirs), shared: mine.length })
    }
  }
  return pairs.sort(byAgreement)
}

// Rank With Friends (backend/utils/pickerFriends.js): a member picks up to
// `maxFilms` films and a title, and invites other members to rank them.
// Each player ranks only the films they've rated or reviewed, and once
// they've finished, sees how alike every two players' rankings are. A
// ranking is deleted `keepDays` after it was made.
export const FRIENDS = {
  name: 'Rank With Friends',
  minFilms: 2,
  maxFilms: 20,
  maxTitle: 60,
  // Players invited, besides the member who made it.
  maxPlayers: 100,
  keepDays: 730,
}
