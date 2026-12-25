import { useRef } from 'react'
import { anyLogged, currentSet, exerciseOf, loadFor, loadText, mmss, n2, pastOf, planText, timerOf } from '../../utils/gym/logic'
import { buzz, quiet } from '../../utils/extra/haptics'
import { Grip, Icon, Sortable } from './GymParts'

// The workout they're doing: a card per exercise with its sets as circles,
// the plates for the set they're on, and the rest timer docked at the
// bottom. Tap a circle when a set's done; tap again for each rep short; hold
// it (or Delete) to clear it.

const CLEAR_MS = 450

function Plates({ cur, warm }) {
  const { main, sub, plates } = loadFor(cur, warm)
  return (
    <section className="card row sp" style={{ paddingBlock: 10 }}>
      <div>
        <p className="dim sm">{cur.it.name}</p>
        <p className="num" style={{ fontSize: 23, lineHeight: 1.2, color: '#fff' }}>
          {main}
        </p>
        {sub.map((line) => (
          <p key={line} className="dim sm num">
            {line}
          </p>
        ))}
      </div>
      {plates && (
        <div className="plates" aria-label={`Plates per side: ${plates.map((p) => p[0]).join(', ') || 'none'}`}>
          <i className="slv" />
          <i className="col" />
          {plates.slice(0, 7).map((p, k) => (
            <i key={k} style={{ background: p[1], height: p[2], width: p[0] >= 5 ? 24 : p[3] + 4 }}>
              {p[0] >= 5 ? p[0] : ''}
            </i>
          ))}
          <i className="slv end" />
        </div>
      )}
    </section>
  )
}

// One set's circle. A hold clears it, and the tap that ends the hold
// doesn't count.
function SetButton({ s, j, it, now: isNow, odd, warm, onTap, onClear }) {
  const hold = useRef(null)
  const held = useRef(false)
  const timed = it.type === 'timed'
  const kind = s.done == null ? '' : s.done >= s.r ? 'ok' : 'low'
  const endHold = () => {
    clearTimeout(hold.current?.t)
    hold.current = null
  }
  return (
    <button
      type="button"
      className={`set num ${kind} ${isNow ? 'now' : ''} ${odd ? 'odd' : ''}`}
      aria-label={`${it.name} set ${j + 1}, ${s.done == null ? `not done, ${s.r} ${timed ? 'seconds' : 'reps'}` : `${s.done} of ${s.r} done`}`}
      onPointerDown={(event) => {
        held.current = false
        endHold()
        if (warm || event.button > 0 || s.done == null) return
        hold.current = {
          x: event.clientX,
          y: event.clientY,
          t: setTimeout(() => {
            hold.current = null
            held.current = true
            buzz('clear')
            onClear()
          }, CLEAR_MS),
        }
      }}
      onPointerMove={(event) => {
        if (hold.current && Math.hypot(event.clientX - hold.current.x, event.clientY - hold.current.y) > 12) endHold()
      }}
      onPointerUp={endHold}
      onPointerCancel={endHold}
      onContextMenu={(event) => event.preventDefault()}
      onKeyDown={(event) => {
        if (!warm && ['Delete', 'Backspace'].includes(event.key)) {
          event.preventDefault()
          buzz('clear')
          onClear()
        }
      }}
      onClick={() => {
        if (held.current) {
          held.current = false
          quiet()
          return
        }
        // Logged, a rep (or 5 seconds) off, or cleared after none.
        buzz(s.done == null ? 'set' : s.done > 0 || warm ? 'less' : 'clear')
        onTap()
      }}
    >
      {s.done ?? s.r}
      {odd && <small>{n2(s.w)}kg</small>}
    </button>
  )
}

function ExerciseCard({ log, it, i, count, cur, warm, act }) {
  const e = exerciseOf(log, it.ex)
  const sets = warm ? it.warm : it.sets
  const last = e ? pastOf(log, e.id).at(-1) : null
  const timed = it.type === 'timed'

  if (it.skip) {
    return (
      <section className="card row off" data-row="">
        <h3 className="grow">{it.name}</h3>
        <button type="button" className="btn" onClick={() => act.skip(i)}>
          Undo skip
        </button>
        <Grip index={i} count={count} name={it.name} />
      </section>
    )
  }

  return (
    <section className="card" style={{ paddingTop: 8 }} data-row="">
      <div className="row" style={{ gap: 2 }}>
        <h3 className="grow" style={{ overflowWrap: 'anywhere' }}>
          {it.name}
        </h3>
        {!warm && (
          <button type="button" className="load num" onClick={() => act.load(i)} aria-label={`Change weight for ${it.name}`}>
            {planText({ ...it, sets: it.sets.length, reps: it.r })}
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M7 10h10l-5 5z" />
            </svg>
          </button>
        )}
        <button type="button" className="ib" style={{ width: 36 }} onClick={() => act.menu(i)} aria-label={`More for ${it.name}`}>
          <Icon name="more" />
        </button>
        <Grip index={i} count={count} name={it.name} />
      </div>
      {!warm && last && (
        <p className="dim sm num">
          Last time: {loadText(it, last.it.sets[0]?.w ?? 0)} {last.it.sets.map((s) => s.done).join(' ')}
          {timed ? ' sec' : ''}
        </p>
      )}
      {e?.note && (
        <p className="sm" style={{ color: 'var(--gold)' }}>
          {e.note}
        </p>
      )}
      {sets.length ? (
        <div className="sets">
          {sets.map((s, j) => (
            <SetButton
              key={j}
              s={s}
              j={j}
              it={it}
              warm={warm}
              now={cur && cur.i === i && cur.j === j}
              odd={warm || s.w !== it.w}
              onTap={() => (warm ? act.warmSet(i, j) : act.tapSet(i, j))}
              onClear={() => act.clearSet(i, j)}
            />
          ))}
        </div>
      ) : (
        <p className="dim sm">{warm ? 'No warmup needed.' : 'No sets.'}</p>
      )}
    </section>
  )
}

export function ActiveWorkout({ log, view, act }) {
  const a = log.active
  const cur = currentSet(log, view)
  const any = anyLogged(a)
  return (
    <>
      <div className="bar">
        <button type="button" className="ib" onClick={act.leave} aria-label="Back, the workout stays open">
          <Icon name="back" />
        </button>
        <div className="seg">
          <button type="button" aria-pressed={!view.warm} onClick={() => act.warm(false)}>
            Workout
          </button>
          <button type="button" aria-pressed={view.warm} onClick={() => act.warm(true)}>
            Warmup
          </button>
        </div>
        <button type="button" className="ib" onClick={act.lock} aria-label="Lock the screen, for your pocket">
          <Icon name="lock" />
        </button>
        <button type="button" className="ib" onClick={act.done} aria-label="Finish workout">
          <Icon name="tick" />
        </button>
      </div>
      <div className="stack">
        {view.warm ? (
          <p className="dim sm">Worked out from today&apos;s weight. These don&apos;t start the timer or count in Progress.</p>
        ) : (
          !any && <p className="dim sm">Tap a circle when you finish a set. Got fewer reps? Tap it again, each tap takes off 1. Hold it to clear it.</p>
        )}
        <Sortable className="stack" onMove={act.moveItem}>
          {a.items.map((it, i) => (
            <ExerciseCard key={`${it.ex}-${i}`} log={log} it={it} i={i} count={a.items.length} cur={cur} warm={view.warm} act={act} />
          ))}
        </Sortable>
        {cur ? (
          <Plates cur={cur} warm={view.warm} />
        ) : view.warm ? (
          <button type="button" className="btn gold" onClick={() => act.warm(false)}>
            Warm. Go to workout
          </button>
        ) : (
          <button type="button" className="btn gold" onClick={act.done}>
            All sets logged. Finish workout
          </button>
        )}
      </div>
    </>
  )
}

export function Dock({ log, view, now, act }) {
  const a = log.active
  const { r, seconds, state } = timerOf(a, now)
  const cur = currentSet(log, view)
  return (
    <div className="dock">
      <div className={`timer ${state}`}>
        <button type="button" className="ib" onClick={act.timerSettings} aria-label="Timer settings">
          <Icon name="tune" />
        </button>
        <div className="time num" role="timer">
          <span>
            {r ? (
              <>
                {state === 'done' ? 'Go! ' : ''}
                {mmss(seconds)}
                <span>/{mmss(r.dur)}</span>
              </>
            ) : (
              `Workout ${mmss(seconds)}`
            )}
          </span>
          {r && (
            <button type="button" className="ib" onClick={act.stopRest} aria-label="Stop rest timer">
              <svg className="rest-ring" viewBox="0 0 32 32" aria-hidden="true">
                <circle cx="16" cy="16" r="13" />
                <circle className="p" cx="16" cy="16" r="13" strokeDasharray={`${(Math.min(1, seconds / r.dur) * 81.7).toFixed(1)} 90`} />
                <rect x="11.5" y="11.5" width="9" height="9" rx="1.5" stroke="none" />
              </svg>
            </button>
          )}
        </div>
        <button type="button" className="ib" onClick={() => act.note(cur?.i ?? 0)} aria-label="Exercise note">
          <Icon name="note" />
        </button>
      </div>
    </div>
  )
}
