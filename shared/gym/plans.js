// Gym Kaverit, the first Kino Kaverit Extra app: what the page
// (frontend/src/pages/GymKaverit.jsx) and the server (backend/utils/gym.js)
// both need. Each member's log is one object (emptyLog below) that the page
// changes and saves whole. Sharing a workout plan sends only the plan
// (planOf): no weights, notes or history.

export const EXERCISE_TYPES = {
  barbell: 'Barbell',
  dumbbell: 'Dumbbells',
  machine: 'Machine or cable',
  bodyweight: 'Bodyweight',
  timed: 'Timed hold',
}

// What a member's log holds before they've saved anything.
//   sound      what the rest timer rings with: bell, beep or off
//   restBuzz   whether the phone buzzes too when it rings
//   haptics    whether taps buzz (frontend/src/utils/gym/haptics.js)
//   next       the workout that's up next (an id in `workouts`)
//   active     the workout they're doing now, or null
//   sum        the summary of the one they just finished, until they close it
//   exercises  { id, name, type, sets, reps, w, step, rest, restFail, bar,
//              note, gone }: `gone` ones are deleted, kept for History and
//              Progress
//   workouts   { id, name, ex: [exercise id] }, in the order they take turns
//   history    finished workouts: { id, wid, name, start, end, items: [{ ex,
//              name, type, bar, note, sets: [{ w, r, done }] }] }
export function emptyLog() {
  return { v: 1, sound: 'bell', restBuzz: true, haptics: true, next: null, active: null, sum: null, exercises: [], workouts: [], history: [] }
}

// Ids for exercises, workouts and finished workouts. The count keeps ones
// made in the same millisecond apart.
let made = 0
export function newId() {
  made = (made + 1) % 1296
  return 'i' + Date.now().toString(36) + made.toString(36).padStart(2, '0') + Math.random().toString(36).slice(2, 5)
}

// The words of a name, lower case, so names match however they're typed:
// "Bench press" is "Bench Press", "Farmer's walk" is "Farmers Walk".
export function words(text) {
  return String(text ?? '')
    .toLowerCase()
    .replace(/[’']/g, '')
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
}

export const nameKey = (name) => words(name).join(' ')

// Weights count for barbells, dumbbells and machines. Bodyweight ones can
// have weight added, timed holds never have any.
export const weighted = (exercise) => exercise.type !== 'timed' && exercise.type !== 'bodyweight'

const within = (value, low, high, fallback) => {
  const number = Number(value)
  return Number.isFinite(number) ? Math.min(high, Math.max(low, Math.round(number))) : fallback
}

// A barbell's own weight: the usual 20, 15 and 10kg bars, or any other from
// 1 to 100kg (an EZ bar, a trap bar, a 45lb bar), to two decimals.
export const BARS = [20, 15, 10]
export const BAR_MIN = 1
export const BAR_MAX = 100
export const barWeight = (value, fallback = 20) => {
  const bar = Number(value)
  return Number.isFinite(bar) && bar >= BAR_MIN && bar <= BAR_MAX ? Math.round(bar * 100) / 100 : fallback
}

// One exercise as a shared plan has it: what it is, its sets, reps and rest
// times. Anything odd in it is put right, so a plan always opens.
export function planExercise(exercise) {
  const type = Object.hasOwn(EXERCISE_TYPES, exercise?.type) ? exercise.type : 'machine'
  const timed = type === 'timed'
  const step = Number(exercise?.step)
  return {
    name: String(exercise?.name ?? '').trim().slice(0, 40) || 'Exercise',
    type,
    sets: within(exercise?.sets, 1, 10, 3),
    reps: within(exercise?.reps, 1, timed ? 600 : 50, timed ? 30 : 10),
    step: !timed && [0, 1, 2, 2.5, 5].includes(step) ? step : 0,
    rest: within(exercise?.rest, 15, 900, 180),
    restFail: within(exercise?.restFail, 15, 900, 300),
    bar: type === 'barbell' ? barWeight(exercise?.bar) : 0,
  }
}

// What sharing the workouts `workoutIds` of `log` sends: [{ name, ex:
// [planExercise] }], in the member's own order. Deleted exercises are left out.
export function planOf(log, workoutIds) {
  const byId = new Map((log.exercises ?? []).map((exercise) => [exercise.id, exercise]))
  return (log.workouts ?? [])
    .filter((workout) => workoutIds.includes(workout.id))
    .map((workout) => ({
      name: String(workout.name ?? '').trim().slice(0, 30) || 'Workout',
      ex: (workout.ex ?? [])
        .map((id) => byId.get(id))
        .filter((exercise) => exercise && !exercise.gone)
        .map(planExercise),
    }))
}

// The member's own exercise called `name`, if they have one. A plan's
// exercise with the same name uses theirs, weights and all.
export function ownExercise(log, name) {
  const key = nameKey(name)
  return (log.exercises ?? []).find((exercise) => !exercise.gone && nameKey(exercise.name) === key)
}

// The exercises in plan `workouts` that the member doesn't have yet: a Map
// of name key to the exercise (the first, if two workouts have it).
export function newExercises(log, workouts) {
  const found = new Map()
  for (const workout of workouts) {
    for (const exercise of workout.ex) {
      const key = nameKey(exercise.name)
      if (!ownExercise(log, exercise.name) && !found.has(key)) found.set(key, exercise)
    }
  }
  return found
}

// What a new exercise from someone's plan starts at, before the member sets
// their own: the bar, light dumbbells, a light machine.
export function startingWeight(exercise) {
  if (exercise.type === 'barbell') return exercise.bar
  if (exercise.type === 'dumbbell') return 4
  if (exercise.type === 'machine') return 10
  return 0
}

// `log` with plan `workouts` from `fromName` added: a copy, `log` isn't
// changed. Exercises they don't have yet are made, at `weights[name key]`
// (or startingWeight). Workouts get their own names: "Legs 1 (Sam)" when
// they already have a Legs 1, then "Legs 1 (Sam 2)".
export function addPlan(log, workouts, fromName, weights = {}) {
  const next = JSON.parse(JSON.stringify(log))
  next.exercises ??= []
  next.workouts ??= []

  for (const [key, exercise] of newExercises(log, workouts)) {
    const weight = Number(weights?.[key])
    const w = weighted(exercise) ? (Number.isFinite(weight) && weight >= 0 ? Math.min(1000, Math.round(weight * 100) / 100) : startingWeight(exercise)) : 0
    next.exercises.push({ ...planExercise(exercise), id: newId(), w, note: '' })
  }

  const taken = (name) => next.workouts.some((workout) => workout.name.toLowerCase() === name.toLowerCase())
  for (const workout of workouts) {
    let name = workout.name
    if (taken(name)) {
      name = `${workout.name} (${fromName})`
      for (let i = 2; taken(name); i++) name = `${workout.name} (${fromName} ${i})`
    }
    const id = newId()
    next.workouts.push({ id, name, ex: [...new Set(workout.ex.map((exercise) => ownExercise(next, exercise.name).id))] })
    next.next ??= id
  }
  return next
}
