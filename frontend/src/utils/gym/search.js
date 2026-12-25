// Gym Kaverit's exercise search (components/gym/WorkoutSheet.jsx): their
// saved exercises first, then common ones they haven't saved, then making
// their own. Forgiving: "bnch", "ohp" and "squats" all find something.
import { words } from '../../../../shared/gym/plans.js'

const COMMON = {
  barbell:
    'Bench Press|Incline Bench Press|Decline Bench Press|Close-Grip Bench Press|Overhead Press:ohp shoulder military|Push Press|Squat:back|Front Squat|Deadlift|Sumo Deadlift|Romanian Deadlift:rdl|Barbell Row:bent over|Pendlay Row|T-Bar Row|Hip Thrust:glute|Good Morning|Barbell Curl:bicep|Preacher Curl:bicep|Skull Crusher:tricep|Barbell Shrug:traps|Barbell Lunge|Power Clean',
  dumbbell:
    'Dumbbell Bench Press:db chest|Incline Dumbbell Press:db chest|Dumbbell Overhead Press:db ohp shoulder|Arnold Press:shoulder|Lateral Raise:side shoulder|Front Raise:shoulder|Rear Delt Fly:reverse shoulder|Dumbbell Fly:db chest|Dumbbell Row:db one arm|Dumbbell Curl:db bicep|Hammer Curl:bicep|Incline Curl:bicep|Dumbbell Pullover:db|Goblet Squat|Bulgarian Split Squat|Dumbbell Lunge:db walking|Dumbbell Romanian Deadlift:db rdl|Step-up|Dumbbell Shrug:db traps',
  machine:
    'Lat Pulldown:back|Seated Cable Row:back|Chest Press|Pec Deck:chest fly|Cable Fly:chest crossover|Shoulder Press Machine|Face Pull:rear delt|Tricep Pushdown:triceps cable rope|Overhead Tricep Extension:triceps cable|Cable Curl:bicep|Cable Lateral Raise|Leg Press|Hack Squat|Leg Extension:quad|Leg Curl:hamstring|Calf Raise|Seated Calf Raise|Hip Abduction|Hip Adduction|Glute Kickback|Cable Crunch:abs|Assisted Pull-up:pullup',
  bodyweight:
    'Pull-up:pullup|Chin-up:chinup|Push-up:pushup|Dip:tricep chest|Inverted Row|Hanging Leg Raise:abs|Sit-up:situp abs|Crunch:abs|Back Extension:hyperextension|Nordic Curl:hamstring|Ab Wheel Rollout:abs|Pistol Squat',
  timed: 'Plank:abs core|Side Plank:abs core|Dead Hang:grip|Wall Sit|Hollow Hold:abs core|L-Sit:abs|Farmer’s Walk:carry grip',
}

// { name, type, also (other words it's known by) }.
export const LIBRARY = Object.entries(COMMON).flatMap(([type, list]) =>
  list.split('|').map((entry) => {
    const [name, also = ''] = entry.split(':')
    return { name, type, also }
  })
)

// What a new member sees before they've typed anything.
export const POPULAR = ['Bench Press', 'Squat', 'Deadlift', 'Overhead Press', 'Barbell Row', 'Lat Pulldown', 'Leg Press']

export const sameWords = (a, b) => words(a).join(' ') === words(b).join(' ')

// One typo apart: a letter missing, extra, wrong or two swapped. Macro Log
// Kaverit's food search uses it too (utils/macro/search.js).
export function oneOff(a, b) {
  if (Math.abs(a.length - b.length) > 1) return false
  let i = 0
  while (i < a.length && a[i] === b[i]) i++
  return (
    a.slice(i + 1) === b.slice(i + 1) ||
    a.slice(i) === b.slice(i + 1) ||
    a.slice(i + 1) === b.slice(i) ||
    (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2))
  )
}

// How well `query` matches `name`: lower is better, null is no match.
export function score(query, name, also = '') {
  const n = words(name)
  const x = words(also)
  const nq = words(query).join('')
  const flat = n.join('')
  let sum = flat === nq ? -20 : flat.startsWith(nq) ? -10 : 0
  for (const w of words(query)) {
    let best = 99
    n.forEach((t, i) => {
      if (t.startsWith(w)) best = Math.min(best, i / 10)
      else if (w.length > 2 && t.includes(w)) best = Math.min(best, 3)
    })
    if (best > 4 && x.some((t) => t.startsWith(w))) best = 4
    if (best > 6 && w.length > 3 && n.some((t) => [-1, 0, 1].some((k) => oneOff(w, t.slice(0, w.length + k))))) best = 6
    if (best === 99) {
      if (nq.length > 3 && flat.includes(nq)) best = 2
      else return null
    }
    sum += best
  }
  return sum + n.length / 100
}

// `list` matching `query`, best first. `alsoOf` gives an item's other words.
export function rank(query, list, nameOf, alsoOf = () => '') {
  return list
    .map((item) => ({ item, s: score(query, nameOf(item), alsoOf(item)) }))
    .filter((x) => x.s != null)
    .sort((a, b) => a.s - b.s)
    .map((x) => x.item)
}
