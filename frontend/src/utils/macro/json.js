// Add One By Json (Foods, pages/MacroLogKaverit.jsx): foods and recipes
// pasted in as JSON, one at a time or several in a list, as the templates
// below have them. Fill a template in by hand, or have an AI fill it in
// from a label. Everything is checked as the Create a food and Create a
// recipe sheets check it, and turned into the log's own shape
// (shared/macro/log.js), ready to save.
import { LOG_LISTS } from '../../../../shared/macro/log.js'
import { energy, entry } from './logic'

export const FOOD_TEMPLATE = {
  name: 'Rye bread',
  brand: 'Example Bakery',
  values_are_per: '100 g',
  energy_kcal: 250,
  fat_g: 1.8,
  saturated_fat_g: 0.3,
  carbohydrates_g: 42,
  sugars_g: 2,
  fibre_g: 11,
  protein_g: 9,
  salt_g: 1.1,
  portions: [{ name: 'slice', weight_g: 35 }],
}

export const RECIPE_TEMPLATE = {
  name: 'Cheese on rye',
  servings: 2,
  cooked_weight_g: null,
  instructions: 'Lay the cheese on the bread and grill until it bubbles.',
  ingredients: [
    {
      name: 'Rye bread',
      brand: 'Example Bakery',
      amount_g: 140,
      values_are_per: '100 g',
      energy_kcal: 250,
      fat_g: 1.8,
      saturated_fat_g: 0.3,
      carbohydrates_g: 42,
      sugars_g: 2,
      fibre_g: 11,
      protein_g: 9,
      salt_g: 1.1,
    },
    {
      name: 'Cheddar',
      amount_g: 60,
      values_are_per: '100 g',
      energy_kcal: 410,
      fat_g: 34,
      saturated_fat_g: 21,
      carbohydrates_g: 0.1,
      sugars_g: 0.1,
      fibre_g: 0,
      protein_g: 25,
      salt_g: 1.8,
    },
  ],
}

export const templateText = (kind) => JSON.stringify(kind === 'recipe' ? RECIPE_TEMPLATE : FOOD_TEMPLATE, null, 2)

// The most one paste can add, and the most ingredients a recipe can have.
export const MOST_AT_ONCE = 200
const MOST_INGREDIENTS = 100
// How long what's pasted can be.
export const MOST_CHARACTERS = 200000

// The JSON in what they pasted: as it is, or out of the words and ```json
// fences an AI tends to put round it.
function readJson(text) {
  const raw = String(text ?? '').trim()
  if (!raw) return { error: 'Paste the JSON here first.' }
  const tries = [raw, raw.replace(/^[\s\S]*?```(?:json)?\s*/i, '').replace(/```[\s\S]*$/, '')]
  const first = raw.search(/[[{]/)
  const last = Math.max(raw.lastIndexOf(']'), raw.lastIndexOf('}'))
  if (first >= 0 && last > first) tries.push(raw.slice(first, last + 1))
  for (const attempt of tries) {
    try {
      return { value: JSON.parse(attempt) }
    } catch {
      // the next way
    }
  }
  return { error: "That isn't JSON the app can read. Check for a missing comma, quote or bracket, or copy the template and start from that." }
}

class Bad extends Error {}

// The first of `keys` that `x` has (not null), as a number: undefined if none.
function numberOf(x, keys, what) {
  for (const key of keys) {
    const value = x[key]
    if (value === null || value === undefined || value === '') continue
    const n = typeof value === 'number' ? value : parseFloat(String(value).replace(',', '.'))
    if (!Number.isFinite(n)) throw new Bad(`${what} has to be a number.`)
    if (n < 0) throw new Bad(`${what} can't be below 0.`)
    return n
  }
  return undefined
}

const text = (value, most) => (typeof value === 'string' ? value.trim().slice(0, most) : typeof value === 'number' ? String(value).slice(0, most) : '')
const round = (x) => Math.round(x * 1000) / 1000

// "100 g", "100g", "per 100 ml", "35 g": how much the numbers are for.
function perOf(value) {
  if (value === undefined || value === null || value === '') return { unit: 'g', amount: 100 }
  const found = /(\d+(?:[.,]\d+)?)\s*(g|ml)\b/i.exec(String(value))
  if (!found) throw new Bad('values_are_per has to say how much, like "100 g" or "100 ml".')
  const amount = parseFloat(found[1].replace(',', '.'))
  if (!(amount > 0)) throw new Bad('values_are_per has to be more than 0.')
  return { unit: found[2].toLowerCase(), amount }
}

// The nutrition of one food from the JSON, per 100 g or ml: { unit, per }.
function nutritionOf(x) {
  const { unit, amount } = perOf(x.values_are_per)
  const scale = 100 / amount
  const grams = {
    c: numberOf(x, ['carbohydrates_g', 'carbohydrate_g', 'carbs_g'], 'carbohydrates_g'),
    f: numberOf(x, ['fat_g'], 'fat_g'),
    p: numberOf(x, ['protein_g'], 'protein_g'),
    b: numberOf(x, ['fibre_g', 'fiber_g'], 'fibre_g'),
    s: numberOf(x, ['sugars_g', 'sugar_g'], 'sugars_g'),
    a: numberOf(x, ['saturated_fat_g', 'saturates_g'], 'saturated_fat_g'),
    l: numberOf(x, ['salt_g'], 'salt_g'),
  }
  const kcal = numberOf(x, ['energy_kcal', 'kcal', 'calories'], 'energy_kcal')
  const kj = numberOf(x, ['energy_kj', 'kj'], 'energy_kj')
  let k = kcal ?? (kj !== undefined ? kj / 4.184 : undefined)
  if (k === undefined) {
    if (['c', 'f', 'p'].every((key) => grams[key] === undefined)) throw new Bad('It needs energy_kcal (or the carbs, fat and protein to work it out from).')
    k = energy(grams)
  }
  const per = { k: round(k * scale), c: round((grams.c ?? 0) * scale), f: round((grams.f ?? 0) * scale), p: round((grams.p ?? 0) * scale) }
  for (const key of ['b', 's', 'a', 'l']) if (grams[key] !== undefined) per[key] = round(grams[key] * scale)
  if (unit === 'g' && per.c + per.f + per.p > 100.5) throw new Bad('Its carbs, fat and protein come to more than 100 g in 100 g. Check the numbers are per 100 g.')
  if (per.k > 900) throw new Bad("That's more than 900 kcal per 100, which isn't possible. Is it kJ given as kcal?")
  return { unit, per }
}

// Its portions: [[name, grams]].
function portionsOf(x, unit) {
  if (x.portions === undefined || x.portions === null) return []
  if (!Array.isArray(x.portions)) throw new Bad('portions has to be a list, like [{ "name": "slice", "weight_g": 35 }].')
  return x.portions.map((p) => {
    const name = text(p?.name, 16)
    const weight = p && typeof p === 'object' ? numberOf(p, [`weight_${unit}`, 'weight_g', 'weight_ml', 'weight'], "A portion's weight") : undefined
    if (!name || !weight) throw new Bad('Each portion needs a name and a weight, like { "name": "slice", "weight_g": 35 }.')
    if (weight > 10000) throw new Bad(`The ${name} portion is over 10 kg. Check its weight.`)
    return [name, round(weight)]
  })
}

// One food from the JSON, as the log keeps it (without its id and pub).
function foodOf(x) {
  if (!x || typeof x !== 'object' || Array.isArray(x)) throw new Bad('Each food has to be an object, in { }.')
  const name = text(x.name, 60)
  if (!name) throw new Bad('It needs a name.')
  const { unit, per } = nutritionOf(x)
  return { name, brand: text(x.brand, 40), unit, per, portions: portionsOf(x, unit) }
}

// One recipe from the JSON, as the log keeps it (without its id and pub):
// each ingredient an entry of its own, with its numbers in it.
function recipeOf(x) {
  if (!x || typeof x !== 'object' || Array.isArray(x)) throw new Bad('Each recipe has to be an object, in { }.')
  const name = text(x.name, 60)
  if (!name) throw new Bad('It needs a name.')
  const servings = numberOf(x, ['servings'], 'servings')
  if (!servings) throw new Bad('It needs servings: how many servings it makes.')
  if (!Array.isArray(x.ingredients) || !x.ingredients.length) throw new Bad('It needs ingredients: a list of foods, each with its amount_g.')
  if (x.ingredients.length > MOST_INGREDIENTS) throw new Bad(`That's more than ${MOST_INGREDIENTS} ingredients.`)
  const items = x.ingredients.map((ingredient, i) => {
    try {
      const food = foodOf(ingredient)
      const g = numberOf(ingredient, [`amount_${food.unit}`, 'amount_g', 'amount_ml', 'amount'], 'amount_g')
      if (!g) throw new Bad(`It needs amount_${food.unit}: how much of it goes in.`)
      if (g > 10000) throw new Bad("That's over 10 kg of it. Check the amount.")
      return entry({ key: null, ...food }, round(g))
    } catch (error) {
      if (error instanceof Bad) throw new Bad(`Ingredient ${i + 1}${text(ingredient?.name, 60) ? ` (${text(ingredient.name, 60)})` : ''}: ${error.message}`)
      throw error
    }
  })
  return {
    name,
    items,
    servings: round(servings),
    weight: round(numberOf(x, ['cooked_weight_g', 'cooked_weight'], 'cooked_weight_g') ?? 0),
    note: text(x.instructions ?? x.note, 2000),
  }
}

// What they pasted, read: { items } (foods or recipes as the log keeps them,
// without ids or pub), or { error }. `kind`: 'food' or 'recipe'. `have`:
// how many they have already, for the log's limit.
export function readPasted(kind, pasted, { have = 0 } = {}) {
  const { value, error } = readJson(pasted)
  if (error) return { error }
  const plural = `${kind}s`
  const list = Array.isArray(value) ? value : Array.isArray(value?.[plural]) ? value[plural] : [value]
  if (!list.length) return { error: `There's no ${kind} in it.` }
  if (list.length > MOST_AT_ONCE) return { error: `That's ${list.length} ${plural}. Add at most ${MOST_AT_ONCE} at a time.` }
  const room = LOG_LISTS[plural] - have
  if (list.length > room)
    return {
      error:
        room > 0
          ? `You can keep ${LOG_LISTS[plural].toLocaleString('en-GB')} ${plural}, so there's only room for ${room} more.`
          : `You have ${LOG_LISTS[plural].toLocaleString('en-GB')} ${plural}, the most you can keep.`,
    }
  const items = []
  for (const [i, x] of list.entries()) {
    try {
      items.push(kind === 'recipe' ? recipeOf(x) : foodOf(x))
    } catch (problem) {
      if (!(problem instanceof Bad)) throw problem
      const name = text(x?.name, 60)
      return { error: list.length > 1 ? `${kind === 'recipe' ? 'Recipe' : 'Food'} ${i + 1}${name ? ` (${name})` : ''}: ${problem.message}` : problem.message }
    }
  }
  return { items }
}
