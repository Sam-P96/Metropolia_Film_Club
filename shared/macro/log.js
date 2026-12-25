// Macro Log Kaverit, the Kino Kaverit Extra food diary: what the page
// (frontend/src/pages/MacroLogKaverit.jsx) and the server (backend/utils/macro.js)
// both need. Only admins and the members they invite can use it.
//
// Each member's log is two parts. The log itself (emptyLog below) is small
// and saved whole: their settings, goals, weights and the foods, meals and
// recipes they've made. Their diary is saved a day at a time, so it can
// grow for years without every save getting bigger: { [YYYY-MM-DD]: entries }.
//
// The log:
//   agreed    when they agreed to what's saved (ms), or null before then
//   profile   what they gave to have a goal worked out: { age, h, w, sex,
//             act, aim }, or null
//   goals     { from (a day), k (kcal), c, f, p (% of kcal) }: each day uses
//             the goal it had then
//   weights   { d (a day), kg }
//   foods     { id, name, brand, unit (g or ml), per: { k, c, f, p, and
//             optionally b fibre, s sugars, a saturated fat, l salt } per
//             100, portions: [[name, grams]], pub }
//   meals     { id, name, pub, items: [entry] }
//   recipes   { id, name, pub, servings, weight (cooked, 0 for the sum),
//             note, items: [entry] }
//   theme     the look: a key of THEMES
//   haptics   whether taps buzz
// `pub` shares it with everyone else who can use Macro Log Kaverit.
//
// A diary entry keeps its own copy of the numbers, so changing or deleting
// a food never changes a day already logged: { id, key (where it came
// from), name, unit, per, portions, g (grams or ml), pn (the portion it was
// counted in, or null), q (how many of them), m (meal: 0 to 3) }, or for a
// quick add { id, m, name, per: null, n: { k, c, f, p } }.

export const MEALS = ['Breakfast', 'Lunch', 'Dinner', 'Snacks']

// The looks a member can pick (Settings). Kino Kaverit's own colours come
// first and are what everyone starts with.
export const THEMES = [
  ['kino', 'Kino Kaverit'],
  ['ocean', 'Ocean'],
  ['ember', 'Ember'],
  ['forest', 'Forest'],
  ['earth', 'Earth'],
  ['lagoon', 'Lagoon'],
  ['rose', 'Rose'],
  ['slate', 'Slate'],
]

export const themeOf = (log) => (THEMES.some(([key]) => key === log?.theme) ? log.theme : 'kino')

export function emptyLog() {
  return { v: 1, agreed: null, profile: null, goals: [], weights: [], foods: [], meals: [], recipes: [], theme: 'kino', haptics: true }
}

// The lists every log has, and how long each can get.
export const LOG_LISTS = { goals: 1000, weights: 5000, foods: 2000, meals: 500, recipes: 500 }
// How many things one day can have.
export const MAX_ENTRIES = 300

// A day: YYYY-MM-DD, one that's on the calendar.
export function isDay(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const [y, m, d] = value.split('-').map(Number)
  const date = new Date(Date.UTC(y, m - 1, d))
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d
}
