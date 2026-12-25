import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import '../components/gym/gym.css'
import { newId } from '../../../shared/gym/plans.js'
import { pushSettings } from '../../../shared/push/kinds.js'
import useCurrentUser from '../hooks/useCurrentUser'
import useGymLog from '../hooks/useGymLog'
import { updateMe } from '../services/users'
import { acceptPlan, declinePlan, getWaitingPlans, setRestAlert, sharePlan } from '../services/gym'
import { updateCurrentUser } from '../utils/currentUser'
import { pushHere, pushSupport, turnOnPushHere } from '../utils/push'
import {
  IDLE_MS,
  anyLogged,
  autoEnd,
  clearSet,
  currentSet,
  dateInput,
  exerciseOf,
  finishWorkout,
  idleSince,
  liveExercises,
  mmss,
  moveItem,
  newExercise,
  nextSetText,
  planText,
  pushChanges,
  setsLeft,
  shift,
  startWorkout,
  swapItem,
  tapSet,
  timerOf,
  usedIn,
  workoutOf,
} from '../utils/gym/logic'
import { LIBRARY } from '../utils/gym/search'
import { clearRestBell, onRestBell, ring, setRestBell, wakeAudio } from '../utils/gym/sound'
import { buzz, buzzTap, setHaptics } from '../utils/extra/haptics'
import { Icon, Logo } from '../components/gym/GymParts'
import TodayView from '../components/gym/TodayView'
import { ActiveWorkout, Dock } from '../components/gym/ActiveWorkout'
import CreateView from '../components/gym/CreateView'
import ProgressView from '../components/gym/ProgressView'
import HistoryView from '../components/gym/HistoryView'
import { ExerciseSheet, HistorySheet, WorkoutSheet } from '../components/gym/EditSheets'
import { FinishSheet, LoadSheet, MenuSheet, NoteSheet, SwapSheet, TimerSheet } from '../components/gym/WorkoutSheets'
import { PlanSheet, ShareSheet } from '../components/gym/ShareSheets'
import PocketLock from '../components/gym/PocketLock'
import SettingsSheet from '../components/gym/SettingsSheet'
import { enterFullScreen, leaveFullScreen } from '../utils/gym/screen'

// Gym Kaverit, the first Kino Kaverit Extra app: a workout log. Workouts
// take turns; tap a circle as each set's done and the rest timer starts,
// ringing when rest is over (with a push notification when the page isn't
// open, for members who turned that on). Weights go up when every rep's
// hit. Progress charts each exercise, History keeps every workout, and
// friends can share their plans. A React port of
// shared/prototype/Kino Kaverit workout prototype.html.

const TABS = [
  ['today', 'Workout', 'gym'],
  ['create', 'Create', 'plus'],
  ['progress', 'Progress', 'line'],
  ['history', 'History', 'clock'],
]

const START_VIEW = { tab: 'today', inWorkout: false, warm: false, focus: 0, px: null, metric: 'w', range: 90, more: false }

// A common exercise from the search, set up as its kind usually is.
const PRESETS = { dumbbell: { w: 10, step: 2 }, bodyweight: { w: 0 }, timed: { w: 0, reps: 30, rest: 60, restFail: 90 } }
const EXERCISE_FIELDS = ['id', 'name', 'type', 'sets', 'reps', 'w', 'step', 'rest', 'restFail', 'bar', 'note']

// This browser, for the rest timer's bell: it rings only on the device the
// workout was last touched on (`rest.by`), the one in their hand, not on a
// laptop left open on the page with an older copy of the log.
function thisDevice() {
  try {
    let id = localStorage.getItem('gym-kaverit-device')
    if (!id) localStorage.setItem('gym-kaverit-device', (id = newId()))
    return id
  } catch {
    return 'here'
  }
}
const DEVICE = thisDevice()

function ExtraGate({ onTurnOn, busy, error }) {
  return (
    <div className="gk">
      <div className="wrap stack" style={{ paddingTop: 32 }}>
        <h1>Gym Kaverit</h1>
        <p className="dim">
          Gym Kaverit is part of Kino Kaverit Extra, the extras for members that aren&apos;t about the films or the games. Turn Extra on to use it. You can turn it off again in
          Edit profile.
        </p>
        {error && <p className="err sm">{error}</p>}
        <button type="button" className="btn red" onClick={onTurnOn} disabled={busy}>
          Turn on Kino Kaverit Extra
        </button>
        <Link to="/account" className="btn">
          Edit profile
        </Link>
      </div>
    </div>
  )
}

export default function GymKaverit() {
  const user = useCurrentUser()
  const [params, setParams] = useSearchParams()
  const [toast, setToast] = useState(null)
  const toastTimer = useRef(null)
  const showToast = useCallback((text, undo = null) => {
    clearTimeout(toastTimer.current)
    setToast({ text, undo })
    toastTimer.current = setTimeout(() => setToast(null), undo ? 7000 : 3000)
  }, [])
  const gym = useGymLog(user?._id, showToast)
  const log = gym.log
  const [view, setViewState] = useState(START_VIEW)
  const setView = (changes) => setViewState((current) => ({ ...current, ...changes }))
  const [sheet, setSheet] = useState(null)
  const sheets = useRef(0)
  const [banner, setBanner] = useState(null)
  const bannerTimer = useRef(null)
  const [now, setNow] = useState(() => Date.now())
  const [waiting, setWaiting] = useState([])
  const [gate, setGate] = useState({ busy: false, error: null })
  // The pocket lock (components/gym/PocketLock.jsx), during a workout.
  const [locked, setLocked] = useState(false)
  const pushOn = Boolean(user?.push?.enabled && user.push.kinds?.gymRest)
  // Whether this device gets push notifications: undefined until known.
  const [pushHereNow, setPushHereNow] = useState(undefined)
  const [pushAsk, setPushAsk] = useState({ busy: false, error: null })
  useEffect(() => {
    pushHere()
      .then((subscription) => setPushHereNow(Boolean(subscription)))
      .catch(() => setPushHereNow(false))
  }, [])
  const restPush = { on: pushOn, here: pushHereNow, support: pushSupport(), ...pushAsk }

  // What the timer reads between renders.
  const live = useRef({ gym, view })
  useEffect(() => {
    live.current = { gym, view }
  })

  const open = (next) => setSheet({ ...next, seq: ++sheets.current })
  const patch = (changes) => setSheet((current) => current && { ...current, ...changes })
  const close = () => setSheet((current) => current?.back ?? null)

  // Changes to the open workout count as touching it, for the 8 hour end.
  const work = (fn) =>
    gym.change((l) => {
      if (!l.active) return false
      const result = fn(l)
      if (result === false) return false
      l.active.last = Date.now()
      if (l.active.rest) l.active.rest.by = DEVICE
    })

  // Plans friends shared, waiting for an answer.
  const refreshWaiting = useCallback(() => {
    getWaitingPlans()
      .then((answer) => setWaiting(answer.shares))
      .catch(() => {})
  }, [])
  const ready = gym.status === 'ready'
  useEffect(() => {
    if (!ready) return
    refreshWaiting()
    const onPush = (event) => {
      if (event.detail?.kind === 'gymPlans') refreshWaiting()
    }
    const onVisible = () => !document.hidden && refreshWaiting()
    window.addEventListener('kk-push', onPush)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.removeEventListener('kk-push', onPush)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [ready, refreshWaiting])

  // ?plan=: a notification's View plan.
  const planParam = params.get('plan')
  useEffect(() => {
    if (!ready || !planParam) return
    setSheet({ k: 'plan', id: planParam, w: {}, seq: ++sheets.current })
    setParams({}, { replace: true })
  }, [ready, planParam, setParams])

  // The clock, while a workout's open: the timer, and ending a workout left
  // for 8 hours.
  const working = Boolean(log?.active)
  useEffect(() => {
    if (!working) return
    const tick = () => {
      const store = live.current.gym
      const a = store.log?.active
      const t = Date.now()
      setNow(t)
      if (!a) return
      if (t - idleSince(a) >= IDLE_MS) {
        let ended = null
        store.change((l) => {
          ended = autoEnd(l, t)
          return ended ? undefined : false
        })
        if (!ended) return
        if (ended === 'closed') showToast(`${a.name} closed after 8 hours. Nothing was logged.`)
        setViewState((v) => ({ ...v, inWorkout: false, tab: 'today' }))
        setSheet(null)
        setLocked(false)
        leaveFullScreen()
      }
    }
    tick()
    const timer = setInterval(tick, 250)
    document.addEventListener('visibilitychange', tick)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [working, showToast])

  // When the rest timer runs out: the bell (utils/gym/sound.js), set again
  // whenever the timer starts, changes or stops. A rest that's already run
  // out has nothing to ring for. It isn't cleared as the page closes, so it
  // still rings on the rest of the site.
  const rest = log?.active?.rest
  const restAt = rest ? rest.start + rest.dur * 1e3 : null
  const bellHere = Boolean(restAt) && (rest.by ?? DEVICE) === DEVICE
  const sound = log?.sound ?? 'bell'
  const restBuzz = log?.restBuzz !== false
  useEffect(() => {
    if (!ready) return
    if (bellHere) setRestBell(restAt, sound, restBuzz)
    else clearRestBell()
  }, [ready, bellHere, restAt, sound, restBuzz])

  // Taps' buzz (utils/gym/haptics.js), unless they turned it off.
  const haptics = log?.haptics !== false
  useEffect(() => {
    setHaptics(haptics)
  }, [haptics])

  // The bell rang: what's next, on the page, if it's in view.
  useEffect(
    () =>
      onRestBell(() => {
        if (document.hidden) return
        const { gym: store, view: shown } = live.current
        if (!store.log?.active) return
        clearTimeout(bannerTimer.current)
        setBanner(nextSetText(currentSet(store.log, shown)))
        bannerTimer.current = setTimeout(() => setBanner(null), 6000)
      }),
    []
  )

  // Rest is over, with the page closed: a push notification from the
  // server, set whenever the rest timer starts or changes, while it's
  // still running (one already run out isn't sent again).
  const restBody = restAt ? nextSetText(currentSet(log, view)) : ''
  const sentRest = useRef('')
  useEffect(() => {
    if (!pushOn) return
    const running = restAt && restAt > Date.now() ? restAt : null
    const key = running ? `${running} ${restBody}` : ''
    if (key === sentRest.current) return
    const hadOne = sentRest.current
    sentRest.current = key
    if (running) setRestAlert(running, restBody).catch(() => {})
    else if (hadOne) setRestAlert(null).catch(() => {})
  }, [pushOn, restAt, restBody])

  // A new screen starts at the top.
  const inWorkout = Boolean(view.inWorkout && log?.active)
  const screen = inWorkout ? 'active' : `${view.tab} ${Boolean(log?.sum)}`
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [screen])

  // Waits for changes on their way to the server, before asking it to do
  // something with the log.
  const settle = async () => {
    for (let k = 0; k < 40 && gym.pending(); k++) {
      await gym.flush()
      if (gym.pending()) await new Promise((resolve) => setTimeout(resolve, 150))
    }
  }

  const exerciseDraft = (e) => ({ k: 'ex', ...structuredClone(e), wos: e.id ? usedIn(log, e.id).map((w) => w.id) : [], error: null })

  const act = {
    tab: (tab) => setView({ tab }),
    setView,
    closeSheet: close,

    // The Workout tab
    start: (id) => {
      wakeAudio()
      setLocked(false)
      gym.change((l) => startWorkout(l, id))
      setView({ inWorkout: true, warm: false, focus: 0 })
    },
    resume: () => setView({ inWorkout: true, warm: false }),
    leave: () => setView({ inWorkout: false, tab: 'today' }),
    pick: (id) => {
      gym.change((l) => {
        l.next = id
      })
      window.scrollTo({ top: 0, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
    },
    share: () => open({ k: 'share', wos: log.workouts.map((w) => w.id), to: [], q: '' }),
    openPlan: (id) => open({ k: 'plan', id, w: {} }),
    suggestion: (i, on) =>
      gym.change((l) => {
        l.sum.sugs[i].on = on
      }),
    summaryDone: () =>
      gym.change((l) => {
        for (const s of l.sum?.sugs ?? []) {
          if (!s.on || s.dir === 'same') continue
          const e = exerciseOf(l, s.ex)
          if (e) e[s.f] = s.to
        }
        l.sum = null
      }),

    // The open workout
    lock: () => {
      buzz('lock')
      wakeAudio()
      enterFullScreen()
      setSheet(null)
      setView({ inWorkout: true })
      setLocked(true)
    },
    unlock: () => {
      setLocked(false)
      leaveFullScreen()
    },
    warm: (on) => setView({ warm: on }),
    tapSet: (i, j) => {
      work((l) => tapSet(l, i, j))
      setView({ focus: i })
    },
    warmSet: (i, j) => {
      work((l) => {
        const s = l.active.items[i].warm[j]
        s.done = s.done == null ? s.r : null
      })
      setView({ focus: i })
    },
    clearSet: (i, j) => {
      work((l) => clearSet(l, i, j))
      setView({ focus: i })
    },
    moveItem: (from, to) => {
      let focus = 0
      work((l) => {
        focus = moveItem(l, from, to, view.focus)
      })
      setView({ focus })
    },
    load: (i) => {
      const it = log.active.items[i]
      setView({ focus: i })
      open({ k: 'load', i, j: it.sets.findIndex((s) => s.done == null), w: it.w, r: it.r, n: it.sets.length, scope: 'all' })
    },
    saveLoad: () => {
      const d = sheet
      if (d.scope === 'one') {
        work((l) => {
          Object.assign(l.active.items[d.i].sets[d.j], { w: d.w, r: d.r })
        })
      } else {
        let saved = null
        work((l) => {
          saved = exerciseOf(l, l.active.items[d.i].ex)
          Object.assign(saved, { w: d.w, reps: d.r, sets: d.n })
          pushChanges(l, saved)
        })
        if (saved) showToast(`${saved.name} is now ${planText(saved)} everywhere`)
      }
      setSheet(null)
    },
    menu: (i) => open({ k: 'menu', i }),
    swapList: (i) => open({ k: 'swap', i }),
    swap: (id) => {
      let focus = sheet.i
      work((l) => {
        focus = swapItem(l, sheet.i, exerciseOf(l, id))
      })
      setView({ focus })
      setSheet(null)
    },
    skip: (i) => {
      work((l) => {
        const it = l.active.items[i]
        it.skip = !it.skip
        if (it.skip && l.active.rest?.i === i) l.active.rest = null
      })
      setSheet(null)
    },
    note: (i) => {
      const it = log.active?.items[i]
      if (it) open({ k: 'note', id: it.ex, text: exerciseOf(log, it.ex)?.note || '' })
    },
    saveNote: () => {
      gym.change((l) => {
        const e = exerciseOf(l, sheet.id)
        if (e) e.note = sheet.text.trim()
      })
      setSheet(null)
    },
    timerSettings: () => open({ k: 'timer' }),
    settings: () => open({ k: 'settings' }),
    stopRest: () =>
      work((l) => {
        l.active.rest = null
      }),
    addRest: (by) =>
      work((l) => {
        const r = l.active.rest
        if (!r) return false
        r.dur = Math.max(15, r.dur + by)
      }),
    setRestTime: (id, key, value) =>
      gym.change((l) => {
        exerciseOf(l, id)[key] = value
      }),
    setSound: (sound) => {
      gym.change((l) => {
        l.sound = sound
      })
      wakeAudio()
      ring(sound, restBuzz)
    },
    setRestBuzz: (on) => {
      gym.change((l) => {
        l.restBuzz = on
      })
      if (on) buzz([300, 120, 300], { always: true })
    },
    setHaptics: (on) => {
      gym.change((l) => {
        l.haptics = on
      })
      setHaptics(on)
      if (on) buzz('set')
    },
    // Push notifications on, for this device and Gym Kaverit's rest timer
    // (the rest stay as they were in Edit profile).
    turnOnRestPush: async () => {
      setPushAsk({ busy: true, error: null })
      try {
        await turnOnPushHere()
        setPushHereNow(true)
        const settings = pushSettings(user?.push)
        const next = { ...settings, enabled: true, kinds: { ...settings.kinds, gymRest: true } }
        const saved = await updateMe({ push: next })
        updateCurrentUser({ push: saved.push ?? next })
        setPushAsk({ busy: false, error: null })
      } catch (error) {
        setPushAsk({ busy: false, error: error.message })
      }
    },
    done: () => {
      const a = log.active
      if (setsLeft(a) || !anyLogged(a)) open({ k: 'end' })
      else act.finish()
    },
    finish: () => {
      buzz('done')
      gym.change((l) => finishWorkout(l))
      setView({ inWorkout: false, tab: 'today' })
      setSheet(null)
    },
    discard: () => {
      const before = gym.change((l) => {
        l.active = null
      })
      setView({ inWorkout: false, tab: 'today' })
      setSheet(null)
      showToast('Workout discarded', before)
    },

    // Exercises
    newExercise: () => open(exerciseDraft(newExercise())),
    editExercise: (id) => open(exerciseDraft(exerciseOf(log, id))),
    copyExercise: () => patch({ id: undefined, name: `${sheet.name.slice(0, 32)} (light)`, wos: [] }),
    saveExercise: () => {
      const d = sheet
      const name = d.name.trim()
      if (!name) return patch({ error: 'Give the exercise a name.' })
      if (liveExercises(log).some((e) => e.id !== d.id && e.name.toLowerCase() === name.toLowerCase())) return patch({ error: 'You already have an exercise with that name.' })
      const saved = Object.fromEntries(EXERCISE_FIELDS.filter((key) => d[key] !== undefined).map((key) => [key, d[key]]))
      saved.name = name
      saved.note = (saved.note ?? '').trim()
      if (saved.type === 'timed') saved.w = 0
      const isNew = !saved.id
      saved.id ??= newId()
      gym.change((l) => {
        const i = l.exercises.findIndex((e) => e.id === saved.id)
        if (i < 0) l.exercises.push(saved)
        else l.exercises[i] = { ...l.exercises[i], ...saved }
        for (const w of l.workouts) {
          const has = w.ex.includes(saved.id)
          const want = d.wos.includes(w.id)
          if (want && !has) w.ex.push(saved.id)
          if (!want && has) w.ex = w.ex.filter((x) => x !== saved.id)
        }
        pushChanges(l, saved)
      })
      if (d.back && isNew) setSheet({ ...d.back, ex: [...d.back.ex, saved.id], q: '' })
      else {
        setSheet(d.back ?? null)
        showToast(isNew ? 'Exercise saved' : `${name} saved in all your workouts`)
      }
    },
    deleteExercise: () => {
      const id = sheet.id
      let name = ''
      const before = gym.change((l) => {
        const e = exerciseOf(l, id)
        e.gone = true
        name = e.name
        for (const w of l.workouts) w.ex = w.ex.filter((x) => x !== id)
      })
      setSheet(null)
      showToast(`${name} deleted, history kept`, before)
    },

    // Workouts
    newWorkout: () => open({ k: 'wo', name: '', ex: [], q: '', error: null }),
    editWorkout: (id) => open({ k: 'wo', ...structuredClone(workoutOf(log, id)), q: '', error: null }),
    moveWorkout: (from, to) => gym.change((l) => shift(l.workouts, from, to)),
    moveInWorkout: (from, to) =>
      setSheet((current) => {
        const ex = [...current.ex]
        shift(ex, from, to)
        return { ...current, ex }
      }),
    addToWorkout: (id) => setSheet((current) => ({ ...current, ex: [...current.ex, id], q: '' })),
    fromLibrary: (name) => {
      const found = LIBRARY.find((x) => x.name === name)
      open({ ...exerciseDraft({ ...newExercise(), name: found.name, type: found.type, bar: found.type === 'barbell' ? 20 : 0, ...PRESETS[found.type] }), back: sheet })
    },
    createExercise: (name) => open({ ...exerciseDraft({ ...newExercise(), name: name.slice(0, 40) }), back: sheet }),
    saveWorkout: () => {
      const d = sheet
      const name = d.name.trim()
      if (!name) return patch({ error: 'Give the workout a name.' })
      if (!d.ex.length) return patch({ error: 'Add at least one exercise.' })
      gym.change((l) => {
        const w = d.id && workoutOf(l, d.id)
        if (w) Object.assign(w, { name, ex: d.ex })
        else {
          const id = newId()
          l.workouts.push({ id, name, ex: d.ex })
          l.next ??= id
        }
      })
      setSheet(null)
      showToast('Workout saved')
    },
    deleteWorkout: () => {
      const id = sheet.id
      let name = ''
      const before = gym.change((l) => {
        const i = l.workouts.findIndex((w) => w.id === id)
        const [w] = l.workouts.splice(i, 1)
        name = w.name
        if (l.next === w.id) l.next = l.workouts[i % l.workouts.length || 0]?.id ?? null
      })
      setSheet(null)
      showToast(`${name} deleted`, before)
    },

    // Progress and History
    pickProgress: (id, toTop) => {
      setView({ px: id, more: false })
      if (toTop) window.scrollTo(0, 0)
    },
    editHistory: (id) => {
      const h = structuredClone(log.history.find((x) => x.id === id))
      open({ k: 'hist', h, date: dateInput(h.start) })
    },
    saveHistory: () => {
      const h = { ...sheet.h }
      const parts = sheet.date.split('-').map(Number)
      if (parts.length === 3 && parts.every(Boolean)) {
        const d = new Date(h.start)
        d.setFullYear(parts[0], parts[1] - 1, parts[2])
        const length = h.end - h.start
        h.start = +d
        h.end = h.start + length
      }
      gym.change((l) => {
        l.history[l.history.findIndex((x) => x.id === h.id)] = h
      })
      setSheet(null)
      showToast('Workout updated')
    },
    deleteHistory: () => {
      const id = sheet.h.id
      const before = gym.change((l) => {
        l.history = l.history.filter((x) => x.id !== id)
      })
      setSheet(null)
      showToast('Workout deleted', before)
    },

    // Sharing
    sendShare: async (names) => {
      const d = sheet
      patch({ busy: true, error: null })
      try {
        await settle()
        await sharePlan(d.wos, d.to)
        setSheet(null)
        showToast(`Sent to ${d.to.length > 2 ? `${d.to.length} friends` : names.join(' and ')}`)
      } catch (error) {
        patch({ busy: false, error: error.message })
      }
    },
    acceptShare: async (share, weights) => {
      patch({ busy: true, error: null })
      try {
        await settle()
        const answer = await acceptPlan(share._id, gym.rev(), weights)
        gym.replace(answer.rev, answer.data)
        setSheet(null)
        setView({ tab: 'create' })
        showToast(answer.added > 1 ? `${answer.added} workouts added to yours` : 'Workout added to yours')
        refreshWaiting()
      } catch (error) {
        if (error.data?.code === 'STALE') gym.replace(error.data.rev, error.data.data)
        patch({ busy: false, error: error.data?.code === 'STALE' ? 'Your log had just changed somewhere else. Try again.' : error.message })
      }
    },
    declineShare: async (share) => {
      patch({ busy: true, error: null })
      try {
        await declinePlan(share._id)
        setSheet(null)
        showToast('Plan declined')
        refreshWaiting()
      } catch (error) {
        patch({ busy: false, error: error.message })
      }
    },
  }

  const turnOnExtra = async () => {
    setGate({ busy: true, error: null })
    try {
      const saved = await updateMe({ extra: true })
      updateCurrentUser({ extra: saved.extra })
      setGate({ busy: false, error: null })
      gym.reload()
    } catch (error) {
      setGate({ busy: false, error: error.message })
    }
  }

  if (gym.status === 'extra-off') return <ExtraGate onTurnOn={turnOnExtra} busy={gate.busy} error={gate.error} />
  if (gym.status !== 'ready') {
    return (
      <div className="gk">
        <div className="wrap stack" style={{ paddingTop: 32 }}>
          <h1>Gym Kaverit</h1>
          {gym.status === 'failed' ? (
            <>
              <p className="err">{gym.error}</p>
              <button type="button" className="btn" onClick={gym.reload}>
                Try again
              </button>
            </>
          ) : (
            <p className="dim">Opening your log…</p>
          )}
        </div>
      </div>
    )
  }

  const sheetProps = { log, sheet, patch, act }
  const renderSheet = () => {
    if (!sheet) return null
    const key = sheet.seq
    if (sheet.k === 'ex') return <ExerciseSheet key={key} {...sheetProps} />
    if (sheet.k === 'wo') return <WorkoutSheet key={key} {...sheetProps} />
    if (sheet.k === 'hist') return <HistorySheet key={key} {...sheetProps} />
    if (sheet.k === 'share') return <ShareSheet key={key} {...sheetProps} />
    if (sheet.k === 'plan') return <PlanSheet key={key} {...sheetProps} />
    if (sheet.k === 'settings') return <SettingsSheet key={key} {...sheetProps} push={restPush} />
    if (!log.active) return null
    if (sheet.k === 'load') return <LoadSheet key={key} {...sheetProps} />
    if (sheet.k === 'menu') return <MenuSheet key={key} {...sheetProps} />
    if (sheet.k === 'swap') return <SwapSheet key={key} {...sheetProps} />
    if (sheet.k === 'note') return <NoteSheet key={key} {...sheetProps} />
    if (sheet.k === 'timer') return <TimerSheet key={key} {...sheetProps} view={view} push={restPush} />
    if (sheet.k === 'end') return <FinishSheet key={key} {...sheetProps} />
    return null
  }

  const mini = !inWorkout && log.active ? timerOf(log.active, now) : null
  const savingNote = gym.saving === 'failed' ? 'Not saved yet. Trying again…' : gym.saving === 'saving' || gym.saving === 'waiting' ? 'Saving…' : ''

  return (
    <div className={`gk ${mini ? 'mini' : ''}`} onPointerDownCapture={wakeAudio} onKeyDownCapture={wakeAudio} onClick={buzzTap}>
      <div className="wrap">
        {inWorkout ? (
          <ActiveWorkout log={log} view={view} act={act} />
        ) : (
          <>
            <header className="top">
              <Link to="/extra" className="back">
                <Icon name="back" />
                Extra
              </Link>
              <span className="mark">
                Gym <b>Kaverit</b>
              </span>
              <span className="row" style={{ gap: 2 }}>
                <span className={`saving ${gym.saving === 'failed' ? 'bad' : ''}`} role="status">
                  {savingNote}
                </span>
                <button type="button" className="ib" onClick={act.settings} aria-label="Gym Kaverit settings">
                  <Icon name="gear" />
                </button>
              </span>
            </header>
            {view.tab === 'today' && <TodayView log={log} now={now} waiting={waiting} act={act} />}
            {view.tab === 'create' && <CreateView log={log} act={act} />}
            {view.tab === 'progress' && <ProgressView log={log} view={view} now={now} act={act} />}
            {view.tab === 'history' && <HistoryView log={log} act={act} />}
          </>
        )}
      </div>

      {inWorkout ? (
        <Dock log={log} view={view} now={now} act={act} />
      ) : (
        <nav className="tabs" aria-label="Gym Kaverit">
          {mini && (
            <button type="button" className={`timer num ${mini.state}`} onClick={act.resume} aria-label={`Back to ${log.active.name}`}>
              <span className="nm">{log.active.name}</span>
              <span className="clock">
                {mini.r ? (
                  <>
                    {mini.state === 'done' ? 'Go! ' : ''}
                    {mmss(mini.seconds)}
                    <span>/{mmss(mini.r.dur)}</span>
                  </>
                ) : (
                  mmss(mini.seconds)
                )}
              </span>
            </button>
          )}
          <div>
            {TABS.map(([key, label, icon]) => (
              <button type="button" key={key} aria-current={view.tab === key ? 'page' : undefined} onClick={() => act.tab(key)}>
                <Icon name={icon} />
                {label}
              </button>
            ))}
          </div>
        </nav>
      )}

      {renderSheet()}

      {locked && log.active && <PocketLock log={log} view={view} now={now} onUnlock={act.unlock} />}

      {banner && (
        <button type="button" className="push" role="status" onClick={() => setBanner(null)}>
          <span className="row">
            <Logo />
            <span className="grow">
              <b>Rest is over</b>
              <br />
              <span className="sm">{banner}</span>
            </span>
          </span>
        </button>
      )}

      {toast && (
        <div className={`toast ${toast.undo ? '' : 'plain'}`} role="status">
          <span>{toast.text}</span>
          {toast.undo && (
            <button
              type="button"
              onClick={() => {
                gym.restore(toast.undo)
                setToast(null)
              }}
            >
              Undo
            </button>
          )}
        </div>
      )}
    </div>
  )
}
