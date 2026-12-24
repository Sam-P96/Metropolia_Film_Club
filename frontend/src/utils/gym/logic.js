// Gym Kaverit's workout logic (pages/GymKaverit.jsx), on a member's log as
// shared/gym/plans.js describes it. Functions that change the log change the
// copy they're given: the page hands them a fresh copy each time
// (hooks/useGymLog.js).
import { newId } from '../../../../shared/gym/plans.js'

export { EXERCISE_TYPES as TYPES } from '../../../../shared/gym/plans.js'

// The weight buttons: + and − each of these.
export const INC = [0.25, 0.5, 1, 2.5, 5, 10]

// ---------- Numbers, times and dates ----------

export const n2 = (x) => String(Math.round(x * 100) / 100)
export const parseKg = (value) => {
  const x = parseFloat(String(value).replace(',', '.'))
  return Number.isFinite(x) ? Math.max(0, Math.round(x * 100) / 100) : 0
}
export const mmss = (seconds) => {
  const s = Math.max(0, Math.floor(seconds))
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0')
}
export const dateLong = (t) => new Date(t).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })
export const dateShort = (t) => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
export const daysAgo = (t) => {
  const a = new Date(t)
  const b = new Date()
  a.setHours(0, 0, 0, 0)
  b.setHours(0, 0, 0, 0)
  const d = Math.round((b - a) / 864e5)
  return d <= 0 ? 'today' : d === 1 ? 'yesterday' : d + ' days ago'
}
export const dateInput = (t) => {
  const d = new Date(t)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

// ---------- Exercises ----------

// Weighted: anything but a timed hold, or bodyweight with nothing added.
export const isW = (e) => e.type !== 'timed' && !(e.type === 'bodyweight' && !e.w)
export const unitOf = (e) => (e.type === 'dumbbell' ? 'kg each' : 'kg')
export const loadText = (e, w = e.w) => (e.type === 'timed' ? '' : e.type === 'bodyweight' ? (w ? `+${n2(w)}kg` : '') : `${n2(w)}kg`)
// "5×5 65kg", "3×45s".
export const planText = (e, n = e.sets, r = e.reps, w = e.w) => `${n}×${r}${e.type === 'timed' ? 's' : ''} ${loadText(e, w)}`.trim()

export const exerciseOf = (log, id) => log.exercises.find((e) => e.id === id)
export const workoutOf = (log, id) => log.workouts.find((w) => w.id === id)
export const liveExercises = (log) => log.exercises.filter((e) => !e.gone)
export const nextWorkout = (log) => workoutOf(log, log.next) || log.workouts[0]
export const usedIn = (log, id) => log.workouts.filter((w) => w.ex.includes(id))
// Every time they did exercise `id`, oldest first: [{ t, it }].
export const pastOf = (log, id) =>
  log.history
    .filter((h) => h.items.some((i) => i.ex === id))
    .sort((a, b) => a.start - b.start)
    .map((h) => ({ t: h.start, it: h.items.find((i) => i.ex === id) }))
export const hitAll = (it) => it.sets.every((s) => (s.done ?? 0) >= s.r)

export function newExercise() {
  return { name: '', type: 'barbell', sets: 3, reps: 10, w: 20, step: 2.5, rest: 180, restFail: 300, bar: 20, note: '' }
}

// ---------- The workout they're doing ----------

// Worked out from today's weight. Barbells: the bar twice, then 50%, 70%
// and 85%. Dumbbells and machines: 50% and 75%.
export function warmups(e) {
  if (!isW(e) || e.type === 'bodyweight') return []
  const out = []
  const add = (w, r) => {
    if (w < e.w && !out.some((s) => s.w === w)) out.push({ w, r, done: null })
  }
  if (e.type === 'barbell') {
    if (e.w > e.bar) out.push({ w: e.bar, r: 5, done: null }, { w: e.bar, r: 5, done: null })
    for (const [p, r] of [
      [0.5, 5],
      [0.7, 3],
      [0.85, 2],
    ]) {
      const w = Math.round((e.w * p) / 2.5) * 2.5
      if (w > e.bar) add(w, r)
    }
  } else {
    const q = e.type === 'dumbbell' ? 2 : 2.5
    for (const [p, r] of [
      [0.5, 8],
      [0.75, 4],
    ]) {
      const w = Math.round((e.w * p) / q) * q
      if (w > 0) add(w, r)
    }
  }
  return out
}

export const newItem = (e) => ({
  ex: e.id,
  name: e.name,
  type: e.type,
  bar: e.bar,
  w: e.w,
  r: e.reps,
  skip: false,
  sets: Array.from({ length: e.sets }, () => ({ w: e.w, r: e.reps, done: null })),
  warm: warmups(e),
})

export function startWorkout(log, id) {
  const w = workoutOf(log, id)
  const now = Date.now()
  log.active = {
    wid: id,
    name: w.name,
    start: now,
    items: w.ex
      .map((x) => exerciseOf(log, x))
      .filter((e) => e && !e.gone)
      .map(newItem),
    rest: null,
    last: now,
  }
}

export const setsLeft = (a) => a.items.flatMap((i) => (i.skip ? [] : i.sets)).filter((s) => s.done == null).length
export const anyLogged = (a) => a.items.some((i) => i.sets.some((s) => s.done != null))

// The set they're on: the next one not logged in the exercise they last
// touched (`focus`), then the first one anywhere. { i, j, it, s, n }.
export function currentSet(log, { warm, focus }) {
  const a = log.active
  if (!a) return null
  const k = warm ? 'warm' : 'sets'
  const find = (i) => {
    const it = a.items[i]
    if (!it || it.skip) return null
    const j = it[k].findIndex((s) => s.done == null)
    return j < 0 ? null : { i, j, it, s: it[k][j], n: it[k].length }
  }
  const f = find(focus)
  if (f) return f
  for (let i = 0; i < a.items.length; i++) {
    const c = find(i)
    if (c) return c
  }
  return null
}

// Set j of exercise i is logged: its rest starts, longer after missed
// reps. The rest it interrupted is kept, in case the set's cleared again.
export function startRest(log, i, j) {
  const a = log.active
  const e = exerciseOf(log, a.items[i].ex)
  const s = a.items[i].sets[j]
  const prev = a.rest && { ...a.rest, prev: null }
  a.rest = setsLeft(a) ? { start: Date.now(), dur: s.done < s.r ? e.restFail : e.rest, i, j, rang: false, prev } : null
}

// Back to not done. If this set started the timer, the rest it
// interrupted carries on.
export function clearSet(log, i, j) {
  const a = log.active
  const r = a.rest
  a.items[i].sets[j].done = null
  if (r && r.i === i && r.j === j) a.rest = r.prev && Date.now() - r.prev.start < r.prev.dur * 1e3 ? r.prev : null
}

// Tapping a set: not done, it's done in full and rest starts. Done, one
// rep comes off (5 seconds for a timed hold), and its rest is the longer
// one. At 0, the tap clears it.
export function tapSet(log, i, j) {
  const a = log.active
  a.did = Date.now()
  const it = a.items[i]
  const s = it.sets[j]
  const e = exerciseOf(log, it.ex)
  const by = it.type === 'timed' ? 5 : 1
  const mine = a.rest && a.rest.i === i && a.rest.j === j
  if (s.done == null) {
    s.done = s.r
    startRest(log, i, j)
  } else if (s.done > 0) {
    s.done = Math.max(0, s.done - by)
    if (mine && e) {
      a.rest.dur = e.restFail
      if (Date.now() - a.rest.start < a.rest.dur * 1e3) a.rest.rang = false
    }
  } else clearSet(log, i, j)
}

// Exercise `e` changed: the open workout's sets not logged yet follow.
export function pushChanges(log, e) {
  const a = log.active
  if (!a) return
  for (const it of a.items) {
    if (it.ex !== e.id) continue
    Object.assign(it, { name: e.name, type: e.type, bar: e.bar, w: e.w, r: e.reps })
    while (it.sets.length > e.sets && it.sets.at(-1).done == null) it.sets.pop()
    while (it.sets.length < e.sets) it.sets.push({ w: e.w, r: e.reps, done: null })
    for (const s of it.sets) {
      if (s.done == null) {
        s.w = e.w
        s.r = e.reps
      }
    }
    if (it.warm.every((s) => s.done == null)) it.warm = warmups(e)
  }
}

// Moves item `from` of a list to `to`.
export const shift = (list, from, to) => list.splice(to, 0, list.splice(from, 1)[0])

// Reordering the open workout: the running rest stays with its exercise.
// Resolves to the new focus.
export function moveItem(log, from, to, focus) {
  const a = log.active
  const rests = [a.rest, a.rest?.prev].filter(Boolean).map((q) => [q, a.items[q.i]])
  const focused = a.items[focus]
  shift(a.items, from, to)
  for (const [q, it] of rests) q.i = a.items.indexOf(it)
  return anyLogged(a) ? Math.max(0, a.items.indexOf(focused)) : 0
}

// Swapping exercise `i` for `exercise` today. Sets already logged stay, and
// the new one goes after it. Resolves to the new focus.
export function swapItem(log, i, exercise) {
  const a = log.active
  const old = a.items[i]
  const fresh = newItem(exercise)
  const kept = old.sets.filter((s) => s.done != null)
  if (!kept.length) {
    a.items[i] = fresh
    return i
  }
  old.sets = kept
  a.items.splice(i + 1, 0, fresh)
  for (const q of [a.rest, a.rest?.prev]) if (q?.i > i) q.i++
  return i + 1
}

// ---------- Finishing ----------

// What to offer next time: up by its step if every rep was hit, the same
// otherwise, and after 3 misses in a row at the same weight, a lighter one.
export function suggest(e, it, hist) {
  const f = isW(e) ? 'w' : 'reps'
  const st = f === 'w' ? e.step : e.type === 'timed' ? 5 : 1
  const from = e[f]
  const full = it.sets.length >= e.sets && it.sets.every((s) => (s.done ?? 0) >= e.reps && s.w >= e.w)
  if (full) return st ? { ex: e.id, f, from, to: from + st, dir: 'up', on: true } : null
  if (it.sets.every((s) => (s.done ?? 0) >= s.r)) return { ex: e.id, f, from, to: from, dir: 'same', miss: 0 }
  let miss = 1
  for (const p of hist.slice().reverse()) {
    const same = p.it.sets.some((s) => s.w === e.w && s.r === e.reps)
    if (same && !hitAll(p.it)) miss++
    else break
  }
  if (miss >= 3) {
    const q = f === 'w' ? e.step || 2.5 : 1
    const to = Math.max(e.type === 'barbell' ? e.bar : f === 'w' ? 0 : 1, Math.min(from - q, Math.floor((from * 0.9) / q) * q))
    if (to < from) return { ex: e.id, f, from, to, dir: 'down', on: false, miss }
  }
  return { ex: e.id, f, from, to: from, dir: 'same', miss }
}

// A workout nobody touched for 8 hours ends by itself.
export const IDLE_MS = 8 * 36e5
export const idleSince = (a) => a.last ?? a.rest?.start ?? a.start

// The open workout goes into History, with next time's suggestions and
// any new personal records, and the next workout in the order comes up.
export function finishWorkout(log, end = Date.now()) {
  const a = log.active
  const items = a.items
    .map((it) => ({ ex: it.ex, name: it.name, type: it.type, bar: it.bar, note: exerciseOf(log, it.ex)?.note || '', sets: it.sets.filter((s) => s.done != null) }))
    .filter((i) => i.sets.length)
  const sugs = []
  const prs = []
  for (const it of a.items) {
    const e = exerciseOf(log, it.ex)
    const done = items.find((x) => x.ex === it.ex)
    if (!e || !done || it.skip) continue
    const h = pastOf(log, e.id)
    sugs.push(suggest(e, { sets: it.sets }, h))
    if (isW(e) && h.length) {
      const best = Math.max(
        ...h
          .flatMap((p) => p.it.sets)
          .filter((s) => s.done > 0)
          .map((s) => s.w)
      )
      const now = Math.max(0, ...done.sets.filter((s) => s.done > 0).map((s) => s.w))
      if (now > best) prs.push(`${e.name} ${n2(now)}kg`)
    }
  }
  const id = newId()
  log.history.push({ id, wid: a.wid, name: a.name, start: a.start, end, items })
  const k = log.workouts.findIndex((w) => w.id === a.wid)
  if (k >= 0) log.next = log.workouts[(k + 1) % log.workouts.length].id
  log.sum = { id, prs, sugs: sugs.filter(Boolean) }
  log.active = null
}

// Ends the open workout if it's been left for 8 hours: what was logged is
// kept, timed to the last set. Resolves to 'finished', 'closed' (nothing
// was logged) or null (still going).
export function autoEnd(log, now = Date.now()) {
  const a = log.active
  if (!a || now - idleSince(a) < IDLE_MS) return null
  if (anyLogged(a)) {
    finishWorkout(log, a.did ?? idleSince(a))
    log.sum.auto = true
    return 'finished'
  }
  log.active = null
  return 'closed'
}

// ---------- The rest timer ----------

// What the next set is, for the rest alert: "Squat, set 2 of 5. 5 reps at 80kg".
export function nextSetText(cur) {
  if (!cur) return 'Next set'
  const load = loadText(cur.it, cur.s.w)
  return `${cur.it.name}, set ${cur.j + 1} of ${cur.n}. ${cur.s.r}${cur.it.type === 'timed' ? ' seconds' : ' reps'}${load ? ' at ' + load : ''}`
}

// The rest timer while it runs, or how long the workout's been going:
// { r (the rest), seconds, state ('run', 'done' once it's rung, or '') }.
export function timerOf(a, now) {
  const r = a.rest
  const seconds = (now - (r?.start ?? a.start)) / 1e3
  return { r, seconds, state: r ? (r.rang ? 'done' : 'run') : '' }
}

// ---------- Plates ----------

// Plates per side, heaviest first: [kg, colour, height, width].
export const PLATES = [
  [25, '#C7253E', 74, 18],
  [20, '#2F62C9', 74, 18],
  [15, '#b7801a', 66, 18],
  [10, '#2C7A4B', 56, 18],
  [5, '#6e657a', 42, 16],
  [2.5, '#821131', 34, 14],
  [1.25, '#7f8894', 28, 12],
  [0.5, '#5b5366', 22, 10],
  [0.25, '#5b5366', 18, 8],
]

// What to load for set `cur`: { main, sub, plates } (plates only for a barbell).
export function loadFor(cur, warm) {
  const { it, s } = cur
  let sub = `${warm ? 'Warmup' : 'Workset'} ${cur.j + 1}/${cur.n}`
  if (it.type !== 'barbell') {
    const main = it.type === 'timed' ? `Hold ${s.r}s` : it.type === 'bodyweight' && !s.w ? 'Bodyweight' : it.type === 'dumbbell' ? `${n2(s.w)}kg in each hand` : `${n2(s.w)}kg`
    return { main, sub: [sub], plates: null }
  }
  let x = Math.round((s.w - it.bar) * 50)
  const total = x
  const use = []
  for (const p of PLATES) {
    while (x >= p[0] * 100) {
      use.push(p)
      x -= p[0] * 100
    }
  }
  const main = s.w < it.bar ? 'Lighter than the bar' : total ? `${n2(total / 100)}/side` : 'Just the bar'
  if (x > 0) sub += `. Nearest you can load: ${n2(s.w - x / 50)}kg`
  return { main, sub: use.length ? [sub, use.map((p) => p[0]).join(' + ')] : [sub], plates: use }
}

// ---------- Progress ----------

// What Progress can show for exercise `e`: [key, label, unit].
export function metricsOf(log, e) {
  if (e.type === 'timed') return [['r', 'Longest hold', 's']]
  if (!pastOf(log, e.id).some((p) => p.it.sets.some((s) => s.w))) return [['r', 'Best set', 'reps']]
  return [
    ['w', 'Weight', 'kg'],
    ['m', 'Est. max', 'kg'],
    ['v', 'Volume', 'kg'],
  ]
}

// One session's number: best reps, heaviest weight, an estimated one-rep
// max (Epley) or the volume (weight times reps, both dumbbells).
export function valueOf(it, m) {
  const d = it.sets.filter((s) => s.done > 0)
  if (!d.length) return 0
  if (m === 'r') return Math.max(...d.map((s) => s.done))
  if (m === 'w') return Math.max(...d.map((s) => s.w))
  if (m === 'm') return Math.round(Math.max(...d.map((s) => (s.done === 1 ? s.w : s.w * (1 + s.done / 30)))) * 2) / 2
  return d.reduce((sum, s) => sum + s.w * s.done * (it.type === 'dumbbell' ? 2 : 1), 0)
}

// A finished workout's totals: { minutes, sets, volume }.
export function totalsOf(h) {
  const sets = h.items.flatMap((i) => i.sets)
  const volume = h.items
    .filter((i) => i.type !== 'timed')
    .flatMap((i) => i.sets.map((s) => s.w * s.done * (i.type === 'dumbbell' ? 2 : 1)))
    .reduce((a, b) => a + b, 0)
  return { minutes: Math.max(1, Math.round((h.end - h.start) / 6e4)), sets: sets.length, volume }
}
