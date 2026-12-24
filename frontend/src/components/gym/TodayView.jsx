import { daysAgo, exerciseOf, n2, nextWorkout, planText, setsLeft, totalsOf } from '../../utils/gym/logic'
import { Icon } from './GymParts'
import MemberAvatar from '../profile/MemberAvatar'

// Gym Kaverit's Workout tab: what's up next (or the workout they're doing),
// picking another, plans friends have shared, and after finishing, the
// summary with next time's weights.

function PlansWaiting({ waiting, act }) {
  if (!waiting.length) return null
  return (
    <section className="card plan-card stack" style={{ gap: 4 }} aria-label="Workout plans shared with you">
      {waiting.map((share) => (
        <div key={share._id} className="li">
          {share.from && <MemberAvatar user={share.from} size="sm" />}
          <span className="grow sm">
            <b style={{ color: '#fff' }}>{share.from?.username ?? 'A friend'}</b> shared a workout plan with you: {share.workouts.map((w) => w.name).join(', ')}
          </span>
          <button type="button" className="btn red" style={{ minHeight: 40 }} onClick={() => act.openPlan(share._id)}>
            View plan
          </button>
        </div>
      ))}
    </section>
  )
}

function Summary({ log, done, act }) {
  const totals = totalsOf(done)
  const said = (s, v) => (s.f === 'w' ? `${n2(v)}kg` : `${v}${exerciseOf(log, s.ex)?.type === 'timed' ? 's' : ' reps'}`)
  return (
    <div className="stack">
      <section className="hero">
        <p className="dim">{log.sum.auto ? 'Ended by itself' : 'Finished'}</p>
        <h1>{done.name}</h1>
        {log.sum.auto && <p className="dim">You didn&apos;t touch it for 8 hours, so the sets you logged were saved.</p>}
      </section>
      <section className="card stats">
        <div>
          <b className="num">{totals.minutes} min</b>
          <span className="dim sm">Time</span>
        </div>
        <div>
          <b className="num">{totals.sets}</b>
          <span className="dim sm">Sets logged</span>
        </div>
        <div>
          <b className="num">{Math.round(totals.volume).toLocaleString('en-GB')} kg</b>
          <span className="dim sm">Total lifted</span>
        </div>
      </section>
      {log.sum.prs.length > 0 && (
        <section className="card" style={{ borderColor: 'var(--gold)' }}>
          <h3 className="hit">New personal record</h3>
          {log.sum.prs.map((pr) => (
            <p key={pr}>{pr}</p>
          ))}
        </section>
      )}
      {log.sum.sugs.length > 0 && (
        <>
          <h2>Next time</h2>
          <section className="card">
            {log.sum.sugs.map((s, i) => {
              const e = exerciseOf(log, s.ex)
              if (!e) return null
              return (
                <div key={s.ex} className="li" style={{ display: 'block', padding: '12px 0' }}>
                  <h3>{e.name}</h3>
                  {s.dir === 'same' ? (
                    <p className="dim sm">
                      Stay at {said(s, s.from)}.{' '}
                      {s.miss ? `Missed reps ${s.miss} of 3 times before it offers a lighter one.` : 'You hit your reps, but some sets were lighter than this.'}
                    </p>
                  ) : (
                    <>
                      <p className="dim sm" style={{ marginBottom: 8 }}>
                        {s.dir === 'up' ? 'You hit every rep.' : `Missed reps ${s.miss} times in a row. You could try a lighter weight.`}
                      </p>
                      <div className="seg">
                        <button type="button" aria-pressed={s.on} onClick={() => act.suggestion(i, true)}>
                          {s.dir === 'up' ? 'Go up' : 'Drop'} to {said(s, s.to)}
                        </button>
                        <button type="button" aria-pressed={!s.on} onClick={() => act.suggestion(i, false)}>
                          Keep {said(s, s.from)}
                        </button>
                      </div>
                    </>
                  )}
                </div>
              )
            })}
          </section>
        </>
      )}
      <button type="button" className="btn red wide" onClick={act.summaryDone}>
        Done
      </button>
      <p className="dim sm">Next up: {nextWorkout(log)?.name ?? ''}</p>
    </div>
  )
}

export default function TodayView({ log, now, waiting, act }) {
  const done = log.sum && log.history.find((h) => h.id === log.sum.id)
  if (done) return <Summary log={log} done={done} act={act} />

  const w = nextWorkout(log)
  const a = log.active
  if (!w && !a) {
    return (
      <div className="stack">
        <PlansWaiting waiting={waiting} act={act} />
        <h1>Build your first workout</h1>
        <p className="dim">Save an exercise, such as Bench Press, then put it in a workout. The workouts you make take turns here.</p>
        <button type="button" className="btn red" onClick={act.newExercise}>
          <Icon name="plus" />
          New exercise
        </button>
        <button type="button" className="btn" onClick={act.newWorkout}>
          <Icon name="plus" />
          New workout
        </button>
      </div>
    )
  }

  const last = [...log.history].sort((x, y) => y.start - x.start)[0]
  const thisWeek = log.history.filter((h) => now - h.start < 7 * 864e5).length
  const shown = (a ? a.items.map((i) => exerciseOf(log, i.ex)) : w.ex.map((id) => exerciseOf(log, id))).filter(Boolean)

  return (
    <div className="stack">
      <PlansWaiting waiting={waiting} act={act} />
      <section className="hero">
        <p className="dim">{a ? 'In progress' : 'Up next'}</p>
        <h1>{a ? a.name : w.name}</h1>
        {a ? (
          <button type="button" className="btn red wide" onClick={act.resume}>
            Resume workout, {setsLeft(a)} sets left
          </button>
        ) : (
          <button type="button" className="btn red wide" disabled={!w.ex.length} onClick={() => act.start(w.id)}>
            Start workout
          </button>
        )}
      </section>
      <section className="card">
        {shown.length ? (
          shown.map((e) => (
            <button type="button" key={e.id} className="li" onClick={() => act.editExercise(e.id)}>
              <span className="grow">{e.name}</span>
              <b className="num" style={{ whiteSpace: 'nowrap' }}>
                {planText(e)}
              </b>
            </button>
          ))
        ) : (
          <p className="dim">No exercises in this workout yet. Add some under Create.</p>
        )}
      </section>
      {!a && log.workouts.length > 1 && (
        <section className="stack" style={{ gap: 8 }}>
          <h2>Select Different Workout</h2>
          <div className="card pick" role="group" aria-label="Workouts">
            {log.workouts.map((x) => {
              const on = x.id === w.id
              const names = x.ex
                .map((id) => exerciseOf(log, id))
                .filter(Boolean)
                .map((e) => e.name)
                .join(', ')
              return (
                <button type="button" key={x.id} className="li" aria-pressed={on} onClick={() => act.pick(x.id)}>
                  <span className="grow">
                    <b>{x.name}</b>
                    <br />
                    <span className="dim sm">{names || 'No exercises yet'}</span>
                  </span>
                  <span className="dot">{on && <Icon name="tick" />}</span>
                </button>
              )
            })}
          </div>
          <p className="dim sm">Whichever you finish, the next one in this order comes up after it.</p>
        </section>
      )}
      <button type="button" className="btn wide" onClick={act.share} disabled={!log.workouts.length}>
        <Icon name="share" />
        Share workout plan
      </button>
      <p className="dim sm">{last ? `Last workout: ${last.name}, ${daysAgo(last.start)}. ${thisWeek} in the past 7 days.` : 'No workouts logged yet.'}</p>
    </div>
  )
}
