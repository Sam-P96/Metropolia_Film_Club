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

// The Marvel Cinematic Universe's films by TMDB id, with their phase. The
// club adds new ones here as they come out.
export const MCU_FILMS = [
  [1726, 1], [1724, 1], [10138, 1], [10195, 1], [1771, 1], [24428, 1],
  [68721, 2], [76338, 2], [100402, 2], [118340, 2], [99861, 2], [102899, 2],
  [271110, 3], [284052, 3], [283995, 3], [315635, 3], [284053, 3], [284054, 3],
  [299536, 3], [363088, 3], [299537, 3], [299534, 3], [429617, 3],
  [497698, 4], [566525, 4], [524434, 4], [634649, 4], [453395, 4], [616037, 4], [505642, 4],
  [640146, 5], [447365, 5], [609681, 5], [533535, 5], [822119, 5], [986056, 5],
  [617126, 6],
]
export const MCU_PHASE = new Map(MCU_FILMS)
export const isMcu = (tmdbId) => MCU_PHASE.has(Number(tmdbId))

// The films a mode ranks, from a member's films ({ tmdbId, rating }):
// Rank All every one, Rank Top Movies those rated `minStars` or more,
// Rank MCU the MCU's.
export function filmsInMode(films, mode, minStars = PICKER.defaultMinStars) {
  if (mode === 'top') return films.filter((film) => film.rating != null && film.rating >= minStars)
  if (mode === 'mcu') return films.filter((film) => isMcu(film.tmdbId))
  return films
}

// How alike two rankings of the same films are, as a whole percent: the
// share of pairs of films both put in the same order (0 to 100). null with
// fewer than 2 films.
export function agreement(mine, theirs) {
  const at = new Map(theirs.map((id, i) => [id, i]))
  const order = mine.map((id) => at.get(id))
  let same = 0
  let pairs = 0
  for (let i = 0; i < order.length; i++) {
    for (let j = i + 1; j < order.length; j++) {
      pairs++
      if (order[i] < order[j]) same++
    }
  }
  return pairs ? Math.round((same / pairs) * 100) : null
}
