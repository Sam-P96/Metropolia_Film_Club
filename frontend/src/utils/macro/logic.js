// Macro Log Kaverit's counting (pages/MacroLogKaverit.jsx): days, nutrition,
// the foods a member can find, the amount calculator and the goal
// suggestion. A port of shared/prototype/Macro Log Kaverit prototype.html.
import { BASIC, BASIC_BY_KEY } from './foods'
import { rank } from './search'

// ---------- Numbers ----------

export const uid = () => 'i' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7)

// What's typed in a number box, with a comma or a full stop: 0 for
// nothing, never below 0.
export function num(value) {
  const x = parseFloat(
    String(value ?? '')
      .replace(',', '.')
      .replace(/\s/g, '')
  )
  return Number.isFinite(x) ? Math.max(0, x) : 0
}

export const r1 = (x) => String(Math.round(x * 10) / 10)
export const r2 = (x) => String(Math.round(x * 100) / 100)
export const r3 = (x) => String(Math.round(x * 1e3) / 1e3)
// Calories: whole, with thousands spaced.
export const K = (x) => Math.round(x).toLocaleString('en-GB')
export const filled = (value) => String(value ?? '').trim() !== ''

// ---------- Days, the member's own (YYYY-MM-DD) ----------

export const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
export const dat = (s) => {
  const [y, m, d] = s.split('-').map(Number)
  return new Date(y, m - 1, d)
}
export const plus = (s, n) => {
  const d = dat(s)
  d.setDate(d.getDate() + n)
  return iso(d)
}
export const today = () => iso(new Date())
export const dayName = (s) =>
  s === today()
    ? 'Today'
    : s === plus(today(), -1)
      ? 'Yesterday'
      : s === plus(today(), 1)
        ? 'Tomorrow'
        : dat(s).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })
export const shortDay = (s) => dat(s).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })

// The meal it probably is now: breakfast before 10, lunch before 3, dinner
// before 9, then snacks.
export const nowMeal = () => {
  const h = new Date().getHours()
  return h < 10 ? 0 : h < 15 ? 1 : h < 21 ? 2 : 3
}

// ---------- Nutrition ----------

const ZERO = { k: 0, c: 0, f: 0, p: 0 }

// What an entry has: { k, c, f, p }.
export const nut = (e) => (e.per ? { k: (e.per.k * e.g) / 100, c: (e.per.c * e.g) / 100, f: (e.per.f * e.g) / 100, p: (e.per.p * e.g) / 100 } : (e.n ?? ZERO))
export const sum = (list) =>
  list.reduce(
    (a, e) => {
      const n = nut(e)
      return { k: a.k + n.k, c: a.c + n.c, f: a.f + n.f, p: a.p + n.p }
    },
    { ...ZERO }
  )

// A portion's name for `n` of them: 1 slice, 2 slices, 2 dl.
export const plural = (n, w) => (n === 1 || ['dl', 'tbsp', 'tsp'].includes(w) ? w : /(s|ch|sh|x)$/.test(w) ? w + (/[^s]s$/.test(w) ? '' : 'es') : w + 's')
// How much an entry is: "2 slices (70 g)", "150 g", or Quick add.
export const amount = (e) => (e.per ? (e.pn ? `${r2(e.q)} ${plural(e.q, e.pn)} (${r1(e.g)} ${e.unit})` : `${r1(e.g)} ${e.unit}`) : 'Quick add')
export const foodCount = (n) => `${n} ${n === 1 ? 'food' : 'foods'}`

export const MACROS = [
  ['c', 'Carbs'],
  ['f', 'Fat'],
  ['p', 'Protein'],
]

// Calories filled in from the grams, until they type their own.
export const AUTO_NOTE = 'Worked out from the grams. You can type over it.'

const MINE = { food: 'My food', meal: 'My meal', recipe: 'My recipe' }

// Whose something to log is: a basic food, theirs, or who shared it.
export const whose = (s, isOwn) => (s.basic ? 'Basic food' : isOwn(s) ? MINE[s.kind] : `Shared by ${s.by?.username ?? 'a member'}`)

// A diary entry of `g` grams of `s` (counted as `q` of portion `pn`). It
// keeps its own copy of the numbers, so changing or deleting a food never
// changes a day already logged.
export const entry = (s, g, pn = null, q = g) => ({
  id: uid(),
  key: s.key,
  name: s.name,
  unit: s.unit || 'g',
  per: structuredClone(s.per),
  portions: structuredClone(s.portions || []),
  g,
  pn,
  q,
})

// A recipe as a food: per 100 g of what it makes, and a serving's weight.
export function recipeFood(r) {
  const t = sum(r.items)
  const w = r.weight || r.items.reduce((a, i) => a + (i.g || 0), 0) || 100
  const m = (x) => (x / w) * 100
  return { per: { k: m(t.k), c: m(t.c), f: m(t.f), p: m(t.p) }, portions: [['serving', w / (r.servings || 1)]], unit: 'g', w }
}

// ---------- Goals ----------

// The goal day `d` had: each day keeps the one it had then.
export function goalOf(goals, d) {
  const sorted = [...(goals ?? [])].sort((a, b) => (a.from < b.from ? -1 : 1))
  return sorted.filter((g) => g.from <= d).at(-1) || sorted[0] || null
}
// A goal's grams: carbs and protein have 4 kcal a gram, fat 9.
export const goalGrams = (g) => ({ c: (g.k * g.c) / 400, f: (g.k * g.f) / 900, p: (g.k * g.p) / 400 })

// The goal suggestion: Mifflin-St Jeor, adults only, no fast weight loss.
export const ACT = [
  ['Mostly sitting', 1.2],
  ['On my feet some of the day', 1.375],
  ['On my feet most of the day', 1.55],
  ['Physical job', 1.725],
]
export const AIM = [
  ['Stay the same', 0],
  ['Lose slowly, 0.25 kg a week', -275],
  ['Lose, 0.5 kg a week', -550],
  ['Gain slowly, 0.25 kg a week', 275],
]
export const LOWEST = 1200

// { k, note } or { msg }: why there's no suggestion yet.
export function suggestGoal(d) {
  const a = num(d.age)
  const h = num(d.h)
  const w = num(d.w)
  if (!a || !h || !w || !d.sex) return { msg: 'Fill these in to see a suggestion.' }
  if (a < 18) return { msg: 'This is only for adults.' }
  if (a > 100 || h < 120 || h > 230 || w < 30 || w > 300) return { msg: 'Check the numbers: age in years, height in cm, weight in kg.' }
  const rest = 10 * w + 6.25 * h - 5 * a + (d.sex === 'm' ? 5 : -161)
  const low = w / (h / 100) ** 2 < 18.5 && AIM[d.aim][1] < 0
  const raw = rest * ACT[d.act][1] + (low ? 0 : AIM[d.aim][1])
  const min = Math.max(rest, LOWEST)
  const k = Math.round(Math.max(raw, min) / 10) * 10
  return {
    k,
    note: low
      ? "Your weight is already low for your height, so it doesn't suggest losing any."
      : raw < min
        ? "This is the lowest it suggests for you. Eating less than this isn't a good idea without a doctor or dietitian."
        : '',
  }
}

// The extra numbers a label can have, beyond energy, carbs, fat and protein.
export const EXTRAS = [
  ['b', 'Fibre'],
  ['s', 'Sugars'],
  ['a', 'Saturated fat'],
  ['l', 'Salt'],
]

// A food's energy from its grams, as EU labels count it: carbs 4 kcal a
// gram, fat 9, protein 4, fibre 2.
export const energy = (d) => 4 * num(d.c) + 9 * num(d.f) + 4 * num(d.p) + 2 * num(d.b)

// ---------- What they can find ----------

const KIND = { f: 'food', m: 'meal', r: 'recipe' }
export const LISTS = { f: 'foods', m: 'meals', r: 'recipes' }
export const KIND_LETTER = { food: 'f', meal: 'm', recipe: 'r' }

// One of their own foods, meals or recipes, or one someone shared (`by`,
// the member), as the lists and the diary use it.
export function look(t, owner, o, by = null) {
  const s = { key: `${t}:${owner}:${o.id}`, kind: KIND[t], owner, by, name: o.name, brand: o.brand, pub: o.pub, o }
  if (t === 'f') return { ...s, unit: o.unit, per: o.per, portions: o.portions }
  if (t === 'r') return { ...s, ...recipeFood(o) }
  return { ...s, items: o.items }
}

// Shared things come from other members' logs: only what has the shape the
// page counts on.
const isNumber = (x) => typeof x === 'number' && Number.isFinite(x) && x >= 0
const isPer = (per) => per && typeof per === 'object' && ['k', 'c', 'f', 'p'].every((k) => isNumber(per[k]))
const isPortions = (list) => Array.isArray(list) && list.every((p) => Array.isArray(p) && typeof p[0] === 'string' && isNumber(p[1]) && p[1] > 0)
const isEntry = (e) =>
  e && typeof e.name === 'string' && (e.per ? isPer(e.per) && isNumber(e.g) && isPortions(e.portions ?? []) && (e.unit === 'g' || e.unit === 'ml') : e.n && isPer(e.n))
export function usable(kind, o) {
  if (!o || typeof o.id !== 'string' || typeof o.name !== 'string' || !o.name) return false
  if (kind === 'food') return isPer(o.per) && isPortions(o.portions) && (o.unit === 'g' || o.unit === 'ml')
  return Array.isArray(o.items) && o.items.length > 0 && o.items.every(isEntry) && (kind === 'meal' || isNumber(o.servings))
}

// The last entry of each food they've logged, newest day first: for
// Recent, and how much they usually have.
function lastEntries(days) {
  const last = new Map()
  const recent = []
  for (const d of Object.keys(days).sort().reverse()) {
    for (const e of [...days[d]].reverse()) {
      if (!e.per || !e.key || last.has(e.key)) continue
      last.set(e.key, e)
      recent.push(e)
    }
  }
  return { last, recent: recent.slice(0, 10) }
}

// Everything `me` can find, from their log, the days loaded and what
// others shared ({ owner, kind, item }).
export function library(log, me, days, shared) {
  const mine = (t) => log[LISTS[t]].filter((o) => o && typeof o.id === 'string').map((o) => look(t, me, o))
  const others = shared
    .filter(({ owner, kind, item }) => owner?._id && KIND_LETTER[kind] && usable(kind, item))
    .map(({ owner, kind, item }) => look(KIND_LETTER[kind], owner._id, item, owner))
  const own = { f: mine('f'), m: mine('m'), r: mine('r') }
  const { last, recent } = lastEntries(days)
  const isOwn = (s) => s.owner === me

  const get = (key) => {
    if (!key) return null
    const [t, owner, id] = key.split(':')
    if (t === 'b') return BASIC_BY_KEY.get(key) ?? null
    if (owner === me) return own[t]?.find((s) => s.o.id === id) ?? null
    return others.find((s) => s.key === key) ?? null
  }

  // [grams, portion, how many]: what they had last time, if it still fits
  // the food's portions, or one portion, or 100 g.
  const usual = (s) => {
    const l = last.get(s.key)
    if (l && (!l.pn || s.portions.some((p) => p[0] === l.pn && Math.abs(p[1] * l.q - l.g) < 0.01))) return [l.g, l.pn, l.q]
    return s.portions[0] ? [s.portions[0][1], s.portions[0][0], 1] : [100, null, 100]
  }

  return {
    mine: (t) => own[t],
    shared: () => others,
    pool: () => [...own.f, ...own.m, ...own.r, ...others, ...BASIC],
    get,
    isOwn,
    usual,
    recent,
    rank: (list, query) => rank(list, query, isOwn),
  }
}

// ---------- The amount calculator ----------

export const OPS = '+−×÷'
export const KEYS = [
  ['C', 'fn', 'Clear'],
  ['(', 'fn', 'Open bracket'],
  [')', 'fn', 'Close bracket'],
  ['÷', 'op', 'Divide'],
  ['7'],
  ['8'],
  ['9'],
  ['×', 'op', 'Times'],
  ['4'],
  ['5'],
  ['6'],
  ['−', 'op', 'Minus'],
  ['1'],
  ['2'],
  ['3'],
  ['+', 'op', 'Plus'],
  ['.', '', 'Decimal point'],
  ['0'],
  ['⌫', 'fn', 'Delete last'],
  ['=', 'eq', 'Equals'],
]

// What's typed, worked out: null when it can't be (dividing by 0). An
// unfinished end ("540 ÷") is left out.
export function solve(text) {
  let e = String(text).replace(/,/g, '.')
  while (/[+−×÷(.]$/.test(e)) e = e.slice(0, -1)
  if (!e) return 0
  const t = e.match(/\d*\.?\d+|\d+|[+−×÷()]/g) || []
  let i = 0
  const one = () => {
    if (t[i] === '(') {
      i++
      const v = add()
      if (t[i] === ')') i++
      return v
    }
    return parseFloat(t[i++])
  }
  const mul = () => {
    let v = one()
    while (t[i] === '×' || t[i] === '÷') {
      const o = t[i++]
      const b = one()
      v = o === '×' ? v * b : v / b
    }
    return v
  }
  const add = () => {
    let v = mul()
    while (t[i] === '+' || t[i] === '−') {
      const o = t[i++]
      const b = mul()
      v = o === '+' ? v + b : v - b
    }
    return v
  }
  const v = add()
  return Number.isFinite(v) ? Math.round(v * 1e4) / 1e4 : null
}

export const busy = (q) => /[+−×÷(]/.test(q)
export const valueOf = (q) => Math.max(0, solve(q) ?? 0)
// The grams (or ml) an amount sheet has: what's typed, in grams or in the
// portion picked (`p`, -1 for grams).
export const gramsOf = (d) => (d.p < 0 ? valueOf(d.q) : valueOf(d.q) * d.s.portions[d.p][1])

// Key `k` pressed on what's typed (`q`). `fresh`: it was filled in for them
// (the usual amount, or an answer), so typing a number replaces it, but
// + − × ÷ carry on from it. Resolves to the new { q, fresh }.
export function press({ q, fresh }, k) {
  const e = String(q)
  const z = e.at(-1) || ''
  const cur = e.match(/[\d.]*$/)[0]
  const open = (e.match(/\(/g) || []).length - (e.match(/\)/g) || []).length
  const keep = { q: e, fresh: false }
  if (k === 'C') return { q: '', fresh: false }
  if (k === '⌫') return { q: e.slice(0, -1), fresh: false }
  if (k === '=') {
    const v = solve(e)
    if (v == null || !busy(e)) return { q: e, fresh }
    return { q: r3(Math.max(0, v)), fresh: true }
  }
  if (e.length >= 40) return keep
  if (OPS.includes(k)) {
    if (!e || z === '(') return keep
    const base = z === '.' ? e.slice(0, -1) : e
    return { q: (OPS.includes(base.at(-1)) ? base.slice(0, -1) : base) + k, fresh: false }
  }
  if (k === '(') return { q: fresh ? '(' : /[\d.)]/.test(z) ? e + '×(' : e + '(', fresh: false }
  if (k === ')') return { q: open > 0 && /[\d)]/.test(z) ? e + ')' : e, fresh: false }
  if (fresh) return { q: k === '.' ? '0.' : k, fresh: false }
  if (k === '.') return { q: cur.includes('.') ? e : z === ')' ? e + '×0.' : cur ? e + '.' : e + '0.', fresh: false }
  if (z === ')') return { q: e + '×' + k, fresh: false }
  if (cur === '0') return { q: e.slice(0, -1) + k, fresh: false }
  if (cur.replace('.', '').length < 7) return { q: e + k, fresh: false }
  return keep
}
