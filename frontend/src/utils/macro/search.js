// Macro Log Kaverit's search, for food to add and the Foods lists: as they
// type, with small typos allowed, like Gym Kaverit's exercise search. A
// food's Finnish name and brand count too, a little less than its name.
import { words } from '../../../../shared/gym/plans.js'
import { oneOff } from '../gym/search'

export { words }

// How well `query` matches `name` (and `also`, its other words): lower is
// better, null is no match.
export function score(query, name, also = '') {
  const n = words(name)
  const x = words(also)
  const qs = words(query)
  const nq = qs.join('')
  const flat = n.join('')
  let sum = flat === nq ? -20 : flat.startsWith(nq) ? -10 : 0
  for (const w of qs) {
    let best = 99
    n.forEach((t, i) => {
      if (t.startsWith(w)) best = Math.min(best, i / 10)
      else if (w.length > 2 && t.includes(w)) best = Math.min(best, 3)
    })
    if (best > 0.5 && x.includes(w)) best = 0.5
    if (best > 1 && x.some((t) => t.startsWith(w))) best = 1
    if (best > 4 && w.length > 4 && x.some((t) => t.includes(w))) best = 4
    if (best > 6 && w.length > 3 && [...n, ...x].some((t) => [-1, 0, 1].some((k) => oneOff(w, t.slice(0, w.length + k))))) best = 6
    if (best === 99) return null
    sum += best
  }
  return sum + n.length / 100
}

// The foods, meals and recipes in `list` matching `query`, best first:
// their own ahead of shared ones, and shared ones ahead of basic foods.
export function rank(list, query, isOwn) {
  return list
    .map((item) => ({ item, s: score(query, item.name, `${item.fi || ''} ${item.brand || ''}`) }))
    .filter((x) => x.s != null)
    .map((x) => ({ item: x.item, s: x.s - (isOwn(x.item) ? 2 : x.item.owner ? 0.5 : 0) }))
    .sort((a, b) => a.s - b.s)
    .map((x) => x.item)
}

export const sameWords = (a, b) => words(a).join(' ') === words(b).join(' ')
