// Favourite Film Picker's ranking, as plain data the server keeps
// (backend/utils/picker.js). The member is always shown 2 films and picks
// the one they like more. Winners meet winners until one is left: their
// #1. Then it carries on for #2, #3 and down to last place. Only films that
// lost to a film already placed come back, so each place after #1 takes
// just a few picks. A film that comes into play later (rated later, or a
// mode with more films) is placed into the ranking with the same question,
// by binary search.
//
// There's one ranking per member. A mode only picks which films are in
// play (`pool`, their TMDB ids). The state:
//   placed   ids in ranked order, #1 first (films of every mode)
//   members  films that have entered the ranking (any other is new, and is
//            placed by binary search)
//   beat     beat[a][b] = 1: a was picked over b
//   duel     [a, b], the two films being shown, or null
//   ins      placing a new film: { id, gallop, lo, hi, vs }, or null
//   answered how many picks they've made
//   undo     the last few picks (and moves by hand), to take back
// Every function changes the state it's given.

import { PICKER } from './rules.js'

export function fresh() {
  return { placed: [], members: [], beat: {}, duel: null, ins: null, answered: 0, undo: [] }
}

export const beats = (S, a, b) => Boolean(S.beat[a]?.[b])

// a was picked over b. A newer pick replaces an older opposite one.
function addBeat(S, a, b) {
  if (S.beat[b]) delete S.beat[b][a]
  ;(S.beat[a] ??= {})[b] = 1
}

// The pool's films in ranked order, and the ones not placed yet.
export function placedIn(S, pool) {
  const P = new Set(pool)
  return S.placed.filter((id) => P.has(id))
}
export function unplacedIn(S, pool) {
  const placed = new Set(S.placed)
  return pool.filter((id) => !placed.has(id))
}

// In the running for the next place: films still to place that no other
// one still to place has beaten. If contradictory picks made a loop, the
// least beaten come back in.
export function inTheRunning(S, pool) {
  const M = new Set(S.members)
  const un = unplacedIn(S, pool).filter((id) => M.has(id))
  let c = un.filter((x) => !un.some((y) => y !== x && beats(S, y, x)))
  if (!c.length && un.length) {
    const losses = (x) => un.filter((y) => y !== x && beats(S, y, x)).length
    const fewest = Math.min(...un.map(losses))
    c = un.filter((x) => losses(x) === fewest)
  }
  return c
}

// Puts `id` in the next place: just below the pool's last placed film.
function place(S, pool, id) {
  const pl = placedIn(S, pool)
  const at = pl.length ? S.placed.indexOf(pl[pl.length - 1]) + 1 : 0
  S.placed.splice(at, 0, id)
  if (!S.members.includes(id)) S.members.push(id)
}

// Pairs the two films in the running that have beaten the fewest films
// still to place, like a bracket's early rounds. That keeps it balanced, so
// places after #1 take only a few picks each.
function choosePair(S, pool, c, rng) {
  const un = new Set(unplacedIn(S, pool))
  const wins = (id) => Object.keys(S.beat[id] ?? {}).filter((x) => un.has(Number(x))).length
  const order = c.map((id) => ({ id, w: wins(id), r: rng() })).sort((a, b) => a.w - b.w || a.r - b.r)
  const pair = [order[0].id, order[1].id]
  return rng() < 0.5 ? pair : pair.reverse()
}

function startInsert(S, pool, id) {
  const pl = placedIn(S, pool)
  S.ins = { id, gallop: true, lo: 0, hi: pl.length - 1, vs: pl[pl.length - 1] }
}

// Works out the next question when none is being asked. Films with only
// one left in the running are placed on the spot. Returns the films placed.
export function advance(S, pool, rng = Math.random) {
  const placedNow = []
  if (!placedIn(S, pool).length) for (const id of pool) if (!S.members.includes(id)) S.members.push(id)
  let guard = 0
  while (!S.duel && !S.ins && guard++ < 100000) {
    const M = new Set(S.members)
    const newcomers = unplacedIn(S, pool).filter((id) => !M.has(id))
    if (newcomers.length) {
      if (placedIn(S, pool).length) {
        startInsert(S, pool, newcomers[0])
        break
      }
      S.members.push(...newcomers)
      continue
    }
    const c = inTheRunning(S, pool)
    if (!c.length) break
    if (c.length === 1) {
      place(S, pool, c[0])
      placedNow.push(c[0])
      continue
    }
    S.duel = choosePair(S, pool, c, rng)
  }
  return placedNow
}

export const currentPair = (S) => (S.ins ? [S.ins.id, S.ins.vs] : S.duel ?? [])

// Drops a question that no longer fits the pool (a film's rating was
// taken away, or the mode changed), so advance asks a new one.
export function settle(S, pool) {
  const P = new Set(pool)
  const pl = placedIn(S, pool)
  const unplaced = new Set(unplacedIn(S, pool))
  if (S.duel && !S.duel.every((id) => unplaced.has(id))) S.duel = null
  if (S.ins) {
    const { id, vs, lo, hi } = S.ins
    if (!P.has(id) || !unplaced.has(id) || !pl.includes(vs) || hi >= pl.length || lo > hi) S.ins = null
  }
}

function pushUndo(S) {
  const { placed, members, duel, ins, answered } = S
  S.undo.push(JSON.parse(JSON.stringify({ placed, members, duel, ins, answered })))
  if (S.undo.length > PICKER.maxUndo) S.undo.shift()
}

// The member picked `winner` from the pair shown. Returns what happened:
// { placed: films placed on the spot, joined: a new film that lost to last
// place and joins the films still to place, inserted: { id, at } a new film
// put in at place `at` (1 is #1) }. Throws if `winner` isn't being shown.
export function answer(S, pool, winner, rng = Math.random) {
  const pair = currentPair(S)
  if (!pair.includes(winner)) throw new Error('That film is not being shown.')
  pushUndo(S)
  const loser = pair[0] === winner ? pair[1] : pair[0]
  // Undo takes back the beat too, as it was.
  S.undo[S.undo.length - 1].edge = [winner, loser, beats(S, winner, loser), beats(S, loser, winner)]
  addBeat(S, winner, loser)
  S.answered++
  const result = { placed: [], joined: null, inserted: null }

  if (S.duel) {
    S.duel = null
  } else {
    const s = S.ins
    const pl = placedIn(S, pool)
    const newWins = winner === s.id
    if (s.gallop) {
      if (!newWins) {
        // Below their last place: it joins the films still to place.
        S.members.push(s.id)
        S.ins = null
        result.joined = s.id
      } else {
        s.gallop = false
        s.lo = 0
        s.hi = pl.length - 1
      }
    } else {
      const mid = pl.indexOf(s.vs)
      if (newWins) s.hi = mid
      else s.lo = mid + 1
    }
    if (S.ins && !s.gallop) {
      if (s.lo >= s.hi) {
        // Found its spot: just above pl[lo].
        S.placed.splice(S.placed.indexOf(pl[s.lo]), 0, s.id)
        S.members.push(s.id)
        result.inserted = { id: s.id, at: s.lo + 1 }
        S.ins = null
      } else {
        s.vs = pl[Math.floor((s.lo + s.hi) / 2)]
      }
    }
  }
  if (!S.duel && !S.ins) result.placed = advance(S, pool, rng)
  return result
}

// The member moved `id` by hand to place `to` (0 is #1) among the pool's
// placed films, to fix a slip. Only the pool's films swap places in
// `placed`, so films of other pools keep theirs. A new film being placed
// by binary search starts over, since the places it was searching moved.
// Undo takes it back like a pick. false if nothing moved.
export function move(S, pool, id, to) {
  const pl = placedIn(S, pool)
  const from = pl.indexOf(id)
  if (from < 0) throw new Error('That film is not in the ranking.')
  const at = Math.max(0, Math.min(pl.length - 1, Math.trunc(Number(to))))
  if (!Number.isFinite(at) || at === from) return false
  pushUndo(S)
  const order = pl.filter((x) => x !== id)
  order.splice(at, 0, id)
  const P = new Set(pool)
  let next = 0
  S.placed = S.placed.map((x) => (P.has(x) ? order[next++] : x))
  if (S.ins) S.ins = null
  return true
}

// Takes back the last pick. false if there's none.
export function undo(S) {
  const last = S.undo.pop()
  if (!last) return false
  const { edge, ...rest } = last
  Object.assign(S, rest)
  if (edge) {
    const [w, l, hadWL, hadLW] = edge
    if (!hadWL && S.beat[w]) {
      delete S.beat[w][l]
      if (!Object.keys(S.beat[w]).length) delete S.beat[w]
    }
    if (hadLW) (S.beat[l] ??= {})[w] = 1
  }
  return true
}

// Whether every film in the pool is placed (and there are at least 2).
export const isDone = (S, pool) => pool.length >= 2 && !S.duel && !S.ins && unplacedIn(S, pool).length === 0

// Picks left to decide the next place, while a duel is on.
export const picksToGo = (S, pool) => (S.duel ? Math.max(1, inTheRunning(S, pool).length - 1) : 0)
