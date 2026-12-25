import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { buzz } from '../../utils/extra/haptics'
import { currentSet, mmss, nextSetText, timerOf } from '../../utils/gym/logic'
import { canKeepScreenOn, keepScreenOn } from '../../utils/gym/screen'
import { Icon } from './GymParts'

// Gym Kaverit's pocket lock, from the lock button during a workout: the
// screen stays on (so the page stays in front and the rest timer's bell
// rings on time), and a black screen over the whole site shows the rest
// timer and the next set. It takes no notice of any touch but a slide all
// the way along "Slide to unlock", started on the knob with one finger: a
// second touch anywhere (a pocket, a palm) calls the slide off.

// How far along the knob has to go to unlock.
const UNLOCK_AT = 0.85
// How long the knob rests at the end before it opens: the finger's swipe
// is over by then, so the browser can't take its end for a "back" swipe on
// the page beneath.
const OPEN_AFTER_MS = 250
// The knob's size and its gap from the track's edge (gym.css .slide).
const KNOB = 54
const GAP = 4
// The big ring's length (r 45 in a 100 box).
const RING = 2 * Math.PI * 45

function SlideToUnlock({ onUnlock }) {
  const track = useRef(null)
  const knob = useRef(null)
  const drag = useRef(null)
  const opening = useRef(null)
  const [pos, setPos] = useState({ x: 0, room: 1, moving: false })
  const progress = Math.min(1, pos.x / pos.room)
  const roomNow = () => Math.max(1, (track.current?.clientWidth ?? 0) - KNOB - 2 * GAP)
  const along = (event, d) => Math.max(0, Math.min(d.room, event.clientX - d.from))
  const back = () => {
    drag.current = null
    setPos((p) => ({ ...p, x: 0, moving: false }))
  }

  useEffect(() => {
    knob.current?.focus({ preventScroll: true })
    const another = (event) => {
      if (drag.current && event.pointerId !== drag.current.id) {
        drag.current = null
        setPos((p) => ({ ...p, x: 0, moving: false }))
      }
    }
    window.addEventListener('pointerdown', another, true)
    return () => {
      window.removeEventListener('pointerdown', another, true)
      clearTimeout(opening.current)
    }
  }, [])
  const open = (room) => {
    drag.current = null
    setPos({ x: room, room, moving: true })
    if (opening.current) return
    buzz('unlock')
    opening.current = setTimeout(onUnlock, OPEN_AFTER_MS)
  }

  return (
    <div className="slide" ref={track}>
      <span style={{ opacity: Math.max(0, 1 - progress * 1.6) }}>Slide to unlock</span>
      <div
        ref={knob}
        className={`knob ${pos.moving ? '' : 'back'}`}
        style={{ transform: `translateX(${pos.x}px)` }}
        role="slider"
        tabIndex={0}
        aria-label="Slide to unlock"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(progress * 100)}
        onPointerDown={(event) => {
          if (!event.isPrimary || event.button > 0 || opening.current) return
          event.preventDefault()
          event.currentTarget.setPointerCapture(event.pointerId)
          const room = roomNow()
          drag.current = { id: event.pointerId, from: event.clientX, room, far: false }
          setPos({ x: 0, room, moving: true })
          buzz('tick')
        }}
        onPointerMove={(event) => {
          const d = drag.current
          if (!d || event.pointerId !== d.id) return
          const x = along(event, d)
          // A tick as it gets far enough to open (letting go then opens it).
          const far = x >= d.room * UNLOCK_AT
          if (far && !d.far) buzz('tick')
          d.far = far
          setPos({ x, room: d.room, moving: true })
        }}
        onPointerUp={(event) => {
          const d = drag.current
          if (!d || event.pointerId !== d.id) return
          if (along(event, d) >= d.room * UNLOCK_AT) open(d.room)
          else back()
        }}
        onPointerCancel={back}
        onKeyDown={(event) => {
          if (event.key === 'End') return open(roomNow())
          if (event.key === 'Home' || event.key === 'ArrowLeft' || event.key === 'ArrowDown') return back()
          if (event.key !== 'ArrowRight' && event.key !== 'ArrowUp') return
          event.preventDefault()
          const room = roomNow()
          const x = Math.min(room, pos.x + room * 0.34)
          if (x >= room * UNLOCK_AT) open(room)
          else setPos({ x, room, moving: false })
        }}
      >
        <Icon name="next" />
      </div>
    </div>
  )
}

export default function PocketLock({ log, view, now, onUnlock }) {
  // null while it's asked for, then whether the screen is being kept on.
  const [awake, setAwake] = useState(() => (canKeepScreenOn() ? null : false))
  useEffect(() => keepScreenOn(setAwake), [])

  // Every touch on it is the page's, not the browser's: no swipe back, no
  // pull to refresh, no zoom. (The slide works on pointer events, which
  // still come.)
  const screen = useRef(null)
  useEffect(() => {
    const lock = screen.current
    const mine = (event) => {
      if (event.cancelable) event.preventDefault()
    }
    for (const type of ['touchstart', 'touchmove', 'touchend']) lock.addEventListener(type, mine, { passive: false })
    return () => {
      for (const type of ['touchstart', 'touchmove', 'touchend']) lock.removeEventListener(type, mine)
    }
  }, [])

  // Everything behind it is out of reach: no tapping, no tabbing, no scrolling.
  useEffect(() => {
    const site = document.getElementById('root')
    const overflow = document.body.style.overflow
    if (site) site.inert = true
    document.body.style.overflow = 'hidden'
    return () => {
      if (site) site.inert = false
      document.body.style.overflow = overflow
    }
  }, [])

  const a = log.active
  const { r, seconds, state } = timerOf(a, now)
  const cur = currentSet(log, view)
  const over = state === 'done'
  const fill = r ? Math.min(1, seconds / r.dur) : 0

  return createPortal(
    <div ref={screen} className="gk lock" role="dialog" aria-modal="true" aria-label="Gym Kaverit is locked" onContextMenu={(event) => event.preventDefault()}>
      <div className="lock-top">
        <span className="lock-badge">
          <Icon name="lock" />
          Locked
        </span>
        <span className="dim sm">{a.name}</span>
      </div>

      <div className="lock-mid">
        <div className={`lock-clock ${state}`}>
          <svg viewBox="0 0 100 100" aria-hidden="true">
            <circle cx="50" cy="50" r="45" />
            {r && <circle className="p" cx="50" cy="50" r="45" strokeDasharray={`${(fill * RING).toFixed(1)} ${RING + 1}`} />}
          </svg>
          <div>
            <p className="lock-what" aria-live="polite">
              {r ? (over ? 'Rest is over' : 'Rest') : 'Workout'}
            </p>
            <p className="lock-time num" role="timer">
              {r ? (over ? 'Go!' : mmss(Math.ceil(r.dur - seconds))) : mmss(seconds)}
            </p>
            {r && <p className="dim num">{over ? `${mmss(seconds - r.dur)} ago` : `left of ${mmss(r.dur)}`}</p>}
          </div>
        </div>
        {cur && <p className="lock-next">Next: {nextSetText(cur)}</p>}
        <p className="dim sm" style={{ maxWidth: 320 }}>
          {awake === false
            ? "This browser can't keep the screen on right now, so the phone may still lock itself, and then only a push notification can tell you when rest is over."
            : 'The screen stays on, so the bell can ring when rest is over.'}
        </p>
      </div>

      <SlideToUnlock onUnlock={onUnlock} />
    </div>,
    document.body
  )
}
