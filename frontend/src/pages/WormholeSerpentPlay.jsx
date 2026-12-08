import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { motion } from 'motion/react'
import { useNavigate } from 'react-router-dom'
import { FrameBackdrop } from '../components/GameBackdrop'
import SoundToggle from '../components/SoundToggle'
import DirectionPad from '../components/serpent/DirectionPad'
import { OrbLegend } from '../components/serpent/HowTo'
import { CYAN, SERPENT_BACKDROP, WormholeGlow } from '../components/serpent/SerpentChrome'
import SerpentStage from '../components/serpent/SerpentStage'
import * as serpentSound from '../components/serpent/feedback'
import useGameFrame from '../hooks/useGameFrame'
import {
  cashOutSerpentRun,
  discardSerpentRun,
  finishSerpentRun,
  getSerpent,
  outdatedError,
  outdatedStatus,
  startEnduranceRun,
  startSerpentRun,
} from '../services/serpent'
import { CHEAT, CHEAT_WORD, RELEASE, newRun } from '../../../shared/serpent/engine.js'
import { BACK_SHARE, ENDURANCE, SERPENT, clockText, payoutText, speedText } from '../../../shared/serpent/rules.js'

// Everything over the stage is sized in cqw (1% of the stage's width), so
// the menu and the result fit it at any size without scrolling.
const OVERLAY = 'absolute inset-0 flex flex-col items-center justify-center gap-[2cqw] overflow-hidden bg-[#06041a]/85 p-[3cqw] text-center backdrop-blur-[2px]'
const ENTRY = 'flex cursor-pointer flex-col items-center gap-[0.3cqw] rounded-[2cqw] border px-[1cqw] py-[1.4cqw] transition disabled:cursor-not-allowed disabled:opacity-35'
const PRIMARY = 'min-h-[7cqw] flex-1 cursor-pointer rounded-[2cqw] bg-[#ffd166] px-[2cqw] text-[max(2.8cqw,12px)] font-bold text-[#1b1b1b] transition hover:brightness-110 disabled:opacity-50'
const SECONDARY = 'min-h-[7cqw] flex-1 cursor-pointer rounded-[2cqw] border border-white/15 bg-white/10 px-[2cqw] text-[max(2.8cqw,12px)] font-semibold text-white transition hover:bg-white/15 disabled:opacity-50'
const PILL = 'rounded-full border border-white/15 bg-white/5 px-3 py-1'
// The stage's shape (the field is 720 × 480), the widest it gets, and the
// arrows under it: at least PAD_MIN tall, growing into spare room up to
// PAD_MAX.
const RATIO = 480 / 720
const MAX_WIDTH = 900
const PAD_MIN = 110
const PAD_MAX = 190
const GAP = 12

// Steering keys: arrows and WASD, as 0 to 3 (up, right, down, left).
const KEYS = { ArrowUp: 0, KeyW: 0, ArrowRight: 1, KeyD: 1, ArrowDown: 2, KeyS: 2, ArrowLeft: 3, KeyA: 3 }
// Keys that never begin a run on their own (held with others, or for the
// browser and screen readers).
const NOT_A_PRESS = new Set(['Shift', 'Control', 'Alt', 'Meta', 'Tab', 'CapsLock', 'Fn', 'OS'])

// Whether the letters typed so far end partway through the cheat word (two
// letters or more of it): then its a, w and s don't steer and its p
// doesn't pause, so typing it doesn't swerve the serpent.
function partwayThrough(typed) {
  for (let k = Math.min(typed.length, CHEAT_WORD.length - 1); k >= 2; k--) {
    if (CHEAT_WORD.startsWith(typed.slice(-k))) return true
  }
  return false
}

const ENDED = {
  tail: 'You bit your own tail',
  red: 'You touched a red orb',
  chaser: 'A chaser caught you',
  time: "Time's up",
  stopped: 'Run over',
}

// A run to play, from the server's start ({ id, seed, bet, free, mode }):
// its state, the inputs taken, and the inputs waiting for the next step.
const liveRun = (run) => ({ run, s: newRun({ seed: run.seed, endurance: run.mode === 'endurance' }), inputs: [], pending: [], told: false })
const pp = (n) => `${n.toLocaleString('en-US')} PP`

// Endurance Mode's menu: the round's pot and when it pays, where they
// stand, and one button: play for the entry (three a play day).
function EnduranceMenu({ status, message, busy, onStart }) {
  const e = status.endurance
  const note =
    e.playsLeft <= 0
      ? `All ${e.playsPerDay} Endurance runs used today. More at 12:00.`
      : status.points < e.entry
        ? `You need ${pp(e.entry)} to play.`
        : `Runs left today: ${e.playsLeft}/${e.playsPerDay} · each puts ${pp(e.entry)} in the pot, and the house adds ${pp(ENDURANCE.houseMatch)}`
  return (
    <div className={OVERLAY}>
      {message && <p className="text-[max(2.6cqw,11px)] font-semibold text-[#ffd166]">{message}</p>}
      <h2 className="font-['Bebas_Neue'] text-[max(5cqw,20px)] leading-none tracking-wide text-white">Endurance Mode</h2>
      <p className="max-w-[80cqw] text-[max(2.4cqw,10px)] text-white/75">
        No red orbs. Grow the longest serpent you can before you bite your own tail or the {ENDURANCE.minutes} minutes run out.
      </p>
      <p className="rounded-[2cqw] border border-[#ffd166]/40 bg-[#ffd166]/10 px-[3cqw] py-[1.4cqw] text-[max(2.8cqw,12px)] text-[#ffe8b0]">
        Pot <b className="text-[max(4cqw,16px)] text-[#ffd166] tabular-nums">{pp(e.pot)}</b> · the longest serpent takes it {payoutText(e.round)}
      </p>
      {e.mine && (
        <p className="text-[max(2.4cqw,10px)] text-white/75 tabular-nums">
          You&apos;re #{e.mine.rank} of {e.players}: length {e.mine.length} in {clockText(e.mine.reachTicks)}
        </p>
      )}
      <button type="button" className={`${PRIMARY} w-full max-w-[50cqw] flex-none`} disabled={busy || e.playsLeft <= 0 || status.points < e.entry} onClick={() => onStart()}>
        Play for {pp(e.entry)}
      </button>
      <p className="text-[max(2.1cqw,10px)] text-white/60">{note}</p>
    </div>
  )
}

// After an Endurance run: its longest length and how soon it got there,
// their place in the round, and again or Menu (back to the start page, on
// the Endurance standings). Nothing to cash out: the round's longest
// serpent takes the pot.
function EnduranceResult({ result, status, busy, message, onAgain, onMenu }) {
  const { run } = result
  const e = status.endurance
  return (
    <div className={OVERLAY}>
      <h2 className="font-['Bebas_Neue'] text-[max(5.5cqw,22px)] leading-none tracking-wide text-white">{ENDED[run.endedBy] ?? 'Run over'}</h2>
      <p className="text-[max(3.6cqw,14px)] text-white">
        Length <b className="text-[max(5cqw,20px)] text-[#ffd166] tabular-nums">{run.length}</b>, reached in{' '}
        <b className="text-[max(5cqw,20px)] text-[#ffd166] tabular-nums">{clockText(run.reachTicks)}</b>.
      </p>
      {e.mine && (
        <p
          className="rounded-[2cqw] border px-[3cqw] py-[1.2cqw] text-[max(2.8cqw,12px)] font-semibold tabular-nums"
          style={{ color: CYAN, borderColor: `${CYAN}99`, background: `${CYAN}1a` }}
        >
          {e.mine.rank === 1 ? '🏆 ' : ''}Your best this round: #{e.mine.rank} of {e.players}, length {e.mine.length} in {clockText(e.mine.reachTicks)}
        </p>
      )}
      <p className="text-[max(2.6cqw,11px)] text-[#ffe8b0]">
        Pot {pp(e.pot)} · the longest serpent takes it {payoutText(e.round)}
      </p>
      <div className="flex w-full max-w-[70cqw] gap-[2cqw]">
        <button type="button" className={PRIMARY} disabled={busy || e.playsLeft <= 0 || status.points < e.entry} onClick={onAgain}>
          Play again ({pp(e.entry)})
        </button>
        <button type="button" className={SECONDARY} disabled={busy} onClick={onMenu}>
          Menu
        </button>
      </div>
      <p className="text-[max(2.1cqw,10px)] text-white/55">
        Runs left today: {e.playsLeft}/{e.playsPerDay}
      </p>
      {message && (
        <p role="alert" className="text-[max(2.4cqw,11px)] text-red-300">
          {message}
        </p>
      )}
    </div>
  )
}

// The menu over the stage: the bets (at most 1000 PP), and free play once
// the day's cash-outs are used.
function Menu({ status, message, busy, onStart }) {
  const locked = status.cashOutsLeft <= 0
  const note = locked
    ? `All ${SERPENT.cashOutsPerDay} cash-outs used today: free play until 12:00.`
    : status.points < SERPENT.bets[0]
      ? `You need at least ${SERPENT.bets[0]} PP to play.`
      : `Cash-outs left today: ${status.cashOutsLeft}/${SERPENT.cashOutsPerDay} · a run pays top speed × longest length × ${BACK_SHARE} × your bet`
  return (
    <div className={OVERLAY}>
      {message && <p className="text-[max(2.6cqw,11px)] font-semibold text-[#ffd166]">{message}</p>}
      <h2 className="font-['Bebas_Neue'] text-[max(5cqw,20px)] leading-none tracking-wide text-white">Pick your bet</h2>
      <OrbLegend className="gap-[2.4cqw] text-[max(2.3cqw,10px)]" />
      <div className="grid w-full grid-cols-4 gap-[1.4cqw]">
        {SERPENT.bets.map((bet) => (
          <button
            key={bet}
            type="button"
            disabled={busy || locked || status.points < bet}
            onClick={() => onStart(bet)}
            className={`${ENTRY} border-white/10 bg-[#1b1240] text-white hover:border-[#4cc9ff]/70`}
          >
            <b className="text-[max(3cqw,13px)]">{bet.toLocaleString('en-US')} PP</b>
            <small className="text-[max(1.9cqw,9px)] text-white/60">+{+(bet * BACK_SHARE).toFixed(2)} PP × speed a length</small>
          </button>
        ))}
        <button type="button" disabled={busy || !locked} onClick={() => onStart(0)} className={`${ENTRY} border-[#4cc9ff]/30 bg-[#0e2a44] text-white hover:border-[#4cc9ff]/70`}>
          <b className="text-[max(3cqw,13px)]">Free</b>
          <small className="text-[max(1.9cqw,9px)] text-white/60">{locked ? 'just for fun' : `after ${SERPENT.cashOutsPerDay} cash-outs`}</small>
        </button>
      </div>
      <p className="text-[max(2.1cqw,10px)] text-white/60">{note}</p>
    </div>
  )
}

// After picking a bet: nothing moves until they press something.
function Ready({ run }) {
  const taken = run.mode === 'endurance' ? `Endurance Mode: entry ${pp(run.bet)} taken` : run.free ? 'Free play' : `Bet ${pp(run.bet)} taken`
  return (
    <div className={`${OVERLAY} cursor-pointer bg-[#06041a]/60`}>
      <p className="text-[max(2.6cqw,11px)] text-white/70">{taken}</p>
      <motion.p
        className="font-['Bebas_Neue'] text-[max(7cqw,24px)] leading-none tracking-wide text-white drop-shadow-[0_0_18px_rgba(76,201,255,0.6)]"
        animate={{ opacity: [1, 0.55, 1] }}
        transition={{ duration: 1.6, repeat: Infinity, ease: 'easeInOut' }}
      >
        Press any button to begin
      </motion.p>
      <p className="text-[max(2.3cqw,10px)] text-white/60">Any key, a tap on the game, or an arrow. Steer with the arrows or WASD, hold the way you're going to speed up · Space or P pauses.</p>
    </div>
  )
}

// The game was updated since this page loaded: the server plays every run
// again by its own engine to score it, so this page's runs wouldn't come
// out the same there. `message`: the server's (a bet handed back, say).
function Outdated({ message }) {
  return (
    <div className={OVERLAY}>
      <p className="font-['Bebas_Neue'] text-[max(6cqw,22px)] leading-none tracking-wide text-white">Wormhole Serpent was updated</p>
      <p className="max-w-[80cqw] text-[max(2.6cqw,11px)] text-white/75">{message || 'Reload the page to play the new version.'}</p>
      <div className="flex w-[50cqw] gap-[2cqw]">
        <button type="button" className={PRIMARY} onClick={() => window.location.reload()}>
          Reload
        </button>
      </div>
    </div>
  )
}

function Paused() {
  return (
    <div className={`${OVERLAY} cursor-pointer bg-[#06041a]/70`}>
      <p className="font-['Bebas_Neue'] text-[max(7cqw,24px)] leading-none tracking-wide text-white">Paused</p>
      <p className="text-[max(2.6cqw,11px)] text-white/70">Press any button to keep going.</p>
    </div>
  )
}

// After a run: its longest length and top speed, the sum that makes what
// it's worth (the server's), and
// Cashout or Throw Away (free play: again, or the menu).
function Result({ result, status, busy, message, onCashOut, onDiscard, onAgain, onMenu }) {
  const { run, best } = result
  const worth = run.free ? 0 : run.worth
  return (
    <div className={OVERLAY}>
      <h2 className="font-['Bebas_Neue'] text-[max(5.5cqw,22px)] leading-none tracking-wide text-white">{ENDED[run.endedBy] ?? 'Run over'}</h2>
      <p className="text-[max(3.6cqw,14px)] text-white">
        Your longest length is <b className="text-[max(5cqw,20px)] text-[#ffd166] tabular-nums">{run.length}</b>, your top speed{' '}
        <b className="text-[max(5cqw,20px)] text-[#ffd166] tabular-nums">{speedText(run.speed)}×</b>.
      </p>
      {!run.free && (
        <p className="rounded-[2cqw] border border-white/10 bg-white/5 px-[3cqw] py-[1.4cqw] text-[max(3.2cqw,13px)] text-[#e6dcff] tabular-nums">
          {speedText(run.speed)} × {run.length} × {BACK_SHARE} × {run.bet.toLocaleString('en-US')} PP bet = <b className="text-[#ffd166]">{worth.toLocaleString('en-US')} PP</b>
        </p>
      )}
      {(best?.site || best?.personal) && (
        <motion.p
          initial={{ scale: 0.8, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          className="rounded-[2cqw] border px-[3cqw] py-[1.2cqw] text-[max(2.6cqw,11px)] font-semibold"
          style={{ color: CYAN, borderColor: `${CYAN}99`, background: `${CYAN}1a` }}
        >
          {best.site ? `🏆 The site's longest serpent: ${run.length}!` : `🌟 A new personal best (up from ${best.previous})!`}
        </motion.p>
      )}
      {run.free ? (
        <>
          <p className="text-[max(2.6cqw,11px)] text-white/60">Free play can&apos;t be cashed out.</p>
          <div className="flex w-full max-w-[70cqw] gap-[2cqw]">
            <button type="button" className={PRIMARY} disabled={busy} onClick={onAgain}>
              Play again
            </button>
            <button type="button" className={SECONDARY} disabled={busy} onClick={onMenu}>
              Menu
            </button>
          </div>
        </>
      ) : (
        <>
          <div className="flex w-full max-w-[70cqw] gap-[2cqw]">
            <button type="button" className={PRIMARY} disabled={busy || status.cashOutsLeft <= 0} onClick={onCashOut}>
              Cashout +{worth.toLocaleString('en-US')} PP
            </button>
            <button type="button" className={SECONDARY} disabled={busy} onClick={onDiscard}>
              Throw Away
            </button>
          </div>
          <p className="text-[max(2.1cqw,10px)] text-white/55">
            Cash-outs left today: {status.cashOutsLeft}/{SERPENT.cashOutsPerDay}. Throwing a run away keeps your cash-out for a better one.
          </p>
        </>
      )}
      {message && (
        <p role="alert" className="text-[max(2.4cqw,11px)] text-red-300">
          {message}
        </p>
      )}
    </div>
  )
}

// The game itself (Wormhole Serpent's Play, from its start page): your PP,
// cash-outs and best along the top, the game under them, and the arrows
// under that, filling the screen under the nav bar without scrolling
// (hooks/useGameFrame.js). Pick a bet, press any button to begin, steer
// until something gets you, then cash the run out (three a day) or throw it
// away. The server plays every run again from its turns and pays from that
// (backend/utils/serpent.js). `endurance`: Endurance Mode instead (its own
// address): no red orbs, a 1,000 PP entry into the round's pot, and the
// run goes on the round's standings.
export default function WormholeSerpentPlay({ endurance = false }) {
  const frame = useGameFrame()
  const navigate = useNavigate()
  const [status, setStatus] = useState(null)
  const [loadError, setLoadError] = useState('')
  // menu → ready (bet taken, waiting for a press) → playing ⇄ paused →
  // sending → result → menu.
  const [view, setView] = useState('menu')
  const [result, setResult] = useState(null)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  // The server turned a start or a finish away: this page's engine is out
  // of date (its message, or '' when it's only `status` that says so).
  const [outdated, setOutdated] = useState(null)
  const stale = outdated ?? (outdatedStatus(status) ? '' : null)
  // The run just started (for "press any button"); `live` is the one the
  // stage plays.
  const [started, setStarted] = useState(null)
  const live = useRef(null)
  const viewRef = useRef(view)
  useEffect(() => {
    viewRef.current = view
  }, [view])

  // The room under the pills: the biggest stage that fits with the arrows
  // under it.
  const areaRef = useRef(null)
  const [area, setArea] = useState({ width: 0, height: 0 })
  useLayoutEffect(() => {
    const element = areaRef.current
    const measure = () => setArea({ width: element.clientWidth, height: element.clientHeight })
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
  const width = Math.max(0, Math.floor(Math.min(area.width, (area.height - PAD_MIN - GAP) / RATIO, MAX_WIDTH)))
  const height = Math.floor(width * RATIO)
  const padHeight = Math.max(PAD_MIN, Math.min(PAD_MAX, area.height - height - GAP))

  useEffect(() => {
    getSerpent()
      .then(({ status: loaded }) => {
        setStatus(loaded)
        // A scored run still waiting (they refreshed, or came back, before deciding).
        if (!endurance && loaded.waiting) {
          setResult({ run: loaded.waiting, best: null })
          setView('result')
        }
      })
      .catch((error) => setLoadError(error.message))
  }, [endurance])

  const toMenu = (said = '') => {
    live.current = null
    setResult(null)
    setMessage(said)
    setView('menu')
  }

  // Out of date: nothing more can be played until it reloads.
  const goneStale = (error) => {
    toMenu()
    setOutdated(error.message)
  }

  const start = async (bet) => {
    setBusy(true)
    setMessage('')
    try {
      const { run, status: next } = endurance ? await startEnduranceRun() : await startSerpentRun(bet)
      setStatus(next)
      live.current = liveRun(run)
      setStarted(run)
      setResult(null)
      setView('ready')
      document.activeElement?.blur?.()
    } catch (error) {
      if (outdatedError(error)) goneStale(error)
      else setMessage(error.message)
    } finally {
      setBusy(false)
    }
  }

  // Any press: begins the run (ready), carries on (paused), and steers if
  // it was a direction.
  const press = useCallback((d) => {
    const run = live.current
    const now = viewRef.current
    if (!run || run.s.over) return
    if (now === 'ready' || now === 'paused') {
      viewRef.current = 'playing'
      setView('playing')
    } else if (now !== 'playing') return
    if (d !== undefined && run.pending.length < 12) run.pending.push(d)
  }, [])

  // The arrows held down (keys and buttons), the latest last: the latest is
  // the one the serpent knows is held (held the way it's going, it speeds
  // up). Let go of it and the one before counts again.
  const heldRef = useRef([])
  const tellHeld = useCallback(() => {
    const run = live.current
    if (!run || run.s.over || run.pending.length >= 12) return
    const top = heldRef.current.at(-1)
    run.pending.push(top === undefined ? RELEASE : 4 + top)
  }, [])
  const arrowDown = useCallback((d) => {
    heldRef.current = [...heldRef.current.filter((held) => held !== d), d]
    press(d)
    if (viewRef.current === 'playing') tellHeld()
  }, [press, tellHeld])
  const arrowUp = useCallback((d) => {
    if (!heldRef.current.includes(d)) return
    heldRef.current = heldRef.current.filter((held) => held !== d)
    tellHeld()
  }, [tellHeld])
  const letGoOfAll = useCallback(() => {
    if (heldRef.current.length === 0) return
    heldRef.current = []
    tellHeld()
  }, [tellHeld])

  const pause = useCallback(() => {
    if (viewRef.current !== 'playing' || !live.current || live.current.s.over) return
    viewRef.current = 'paused'
    setView('paused')
  }, [])

  // The rainbowserpent cheat, typed during a run: every red orb on the
  // field is destroyed (shared/serpent/engine.js rainbow). It goes to the
  // server with the run's other inputs, so its replay clears them too.
  const typedRef = useRef('')
  const cheat = useCallback(() => {
    const run = live.current
    if (!run || run.s.over) return
    press()
    run.pending.push(CHEAT)
  }, [press])

  // The keyboard: arrows and WASD steer; Space, P or Escape pause; any key
  // begins or carries on; typing rainbowserpent clears the red orbs.
  useEffect(() => {
    const onKey = (event) => {
      if (/INPUT|TEXTAREA|SELECT/.test(event.target.tagName) || event.target.isContentEditable) return
      const now = viewRef.current
      if (now !== 'ready' && now !== 'playing' && now !== 'paused') return
      if (/^[a-z]$/i.test(event.key) && !event.repeat) {
        const typed = (typedRef.current + event.key.toLowerCase()).slice(-CHEAT_WORD.length)
        typedRef.current = typed
        if (typed === CHEAT_WORD) {
          typedRef.current = ''
          event.preventDefault()
          cheat()
          return
        }
        if (now === 'playing' && partwayThrough(typed)) {
          event.preventDefault()
          return
        }
      }
      const d = KEYS[event.code]
      if (now === 'playing') {
        if (d !== undefined) {
          event.preventDefault()
          if (!event.repeat) arrowDown(d)
        } else if (event.code === 'Space' || event.code === 'KeyP' || event.code === 'Escape') {
          event.preventDefault()
          pause()
        }
        return
      }
      if (event.repeat || NOT_A_PRESS.has(event.key)) return
      event.preventDefault()
      if (d !== undefined) arrowDown(d)
      else press()
    }
    const onKeyUp = (event) => {
      const d = KEYS[event.code]
      if (d !== undefined) arrowUp(d)
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('blur', letGoOfAll)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('blur', letGoOfAll)
    }
  }, [press, pause, arrowDown, arrowUp, letGoOfAll, cheat])

  // Away from the tab: paused, so nothing happens while they can't see it.
  useEffect(() => {
    const onHidden = () => {
      if (document.hidden) pause()
    }
    document.addEventListener('visibilitychange', onHidden)
    return () => document.removeEventListener('visibilitychange', onHidden)
  }, [pause])

  // The run's over on the page: a moment to see it, then the server's
  // length.
  const onOver = (played) => {
    viewRef.current = 'sending'
    setView('sending')
    setTimeout(() => {
      finishSerpentRun(played.run.id, played.inputs, played.s.tick)
        .then(({ run, best, status: next }) => {
          setStatus(next)
          setResult({ run, best })
          setView('result')
        })
        .catch((error) => (outdatedError(error) ? goneStale(error) : toMenu(error.message)))
    }, 900)
  }

  const act = async (work) => {
    setBusy(true)
    setMessage('')
    try {
      await work()
    } catch (error) {
      setMessage(error.message)
    } finally {
      setBusy(false)
    }
  }
  const cashOut = () =>
    act(async () => {
      const { payout, status: next } = await cashOutSerpentRun(result.run.id)
      setStatus(next)
      toMenu(next.cashOutsLeft === 0 ? `Cashed out +${payout} PP. That's today's cash-outs: free play's open.` : `Cashed out +${payout} PP.`)
    })
  const discard = () =>
    act(async () => {
      const { status: next } = await discardSerpentRun(result.run.id)
      setStatus(next)
      toMenu('Run thrown away. Your cash-out is still there.')
    })

  return (
    <>
      <FrameBackdrop top={frame.top} to={SERPENT_BACKDROP} className="z-39" />
      <WormholeGlow className="z-39" />
      <div
        className="fixed inset-x-0 z-40 flex touch-none flex-col items-center gap-3 overflow-hidden overscroll-none px-3 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
        style={{ top: frame.top, height: frame.height }}
      >
        <h1 className="sr-only">{endurance ? 'Wormhole Serpent: Endurance Mode' : 'Wormhole Serpent'}</h1>
        <div className="flex shrink-0 flex-wrap justify-center gap-2 text-sm font-semibold text-white/85 tabular-nums">
          {status && endurance ? (
            <>
              <span className={PILL}>
                💰 {status.pp} PP · {status.ppp} P-PP
              </span>
              <span className={PILL}>
                🎟️ {status.endurance.playsLeft}/{status.endurance.playsPerDay} runs
              </span>
              <span className={PILL}>🏆 Pot {pp(status.endurance.pot)}</span>
            </>
          ) : status ? (
            <>
              <span className={PILL}>
                💰 {status.pp} PP · {status.ppp} P-PP
              </span>
              <span className={PILL}>
                💸 {status.cashOutsLeft}/{SERPENT.cashOutsPerDay} cash-outs
              </span>
              <span className={PILL}>🏅 Longest {status.best}</span>
            </>
          ) : (
            <span className={PILL}>{loadError || 'Loading…'}</span>
          )}
          <SoundToggle sound={serpentSound} className={`${PILL} transition-colors hover:bg-white/10`} />
        </div>
        <div ref={areaRef} className="flex min-h-0 w-full flex-1 flex-col items-center justify-center" style={{ gap: GAP }}>
          {width > 0 && (
            <>
              <SerpentStage
                live={live}
                running={view === 'playing'}
                onOver={onOver}
                onTap={() => press()}
                onSwipe={press}
                style={{ width, height }}
              >
                {!status && <div className={OVERLAY}>{loadError || 'Loading…'}</div>}
                {status && view === 'menu' && stale !== null && <Outdated message={stale} />}
                {status && view === 'menu' && stale === null &&
                  (endurance ? (
                    <EnduranceMenu status={status} message={message} busy={busy} onStart={start} />
                  ) : (
                    <Menu status={status} message={message} busy={busy} onStart={start} />
                  ))}
                {view === 'ready' && started && <Ready run={started} />}
                {view === 'paused' && <Paused />}
                {view === 'sending' && (
                  <div className={`${OVERLAY} bg-[#06041a]/55`}>
                    <p className="text-[max(3cqw,13px)] font-semibold text-[#e6dcff]">Measuring your serpent…</p>
                  </div>
                )}
                {status && view === 'result' && result && endurance && (
                  <EnduranceResult
                    result={result}
                    status={status}
                    busy={busy}
                    message={message}
                    onAgain={() => start()}
                    onMenu={() => navigate('/games/wormhole-serpent?board=endurance')}
                  />
                )}
                {status && view === 'result' && result && !endurance && (
                  <Result
                    result={result}
                    status={status}
                    busy={busy}
                    message={message}
                    onCashOut={cashOut}
                    onDiscard={discard}
                    onAgain={() => start(0)}
                    onMenu={() => toMenu()}
                  />
                )}
              </SerpentStage>
              <DirectionPad onPress={arrowDown} onRelease={arrowUp} style={{ width, height: padHeight }} />
            </>
          )}
        </div>
      </div>
    </>
  )
}
