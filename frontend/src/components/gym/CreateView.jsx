import { useState } from 'react'
import { exerciseOf, liveExercises, nextWorkout, planText, usedIn } from '../../utils/gym/logic'
import { Grip, Icon, Sortable } from './GymParts'

// Gym Kaverit's Create tab: new exercises and workouts, the order the
// workouts take turns in (drag to change it), and every saved exercise.

export default function CreateView({ log, act }) {
  const [find, setFind] = useState('')
  const live = liveExercises(log)
  const next = nextWorkout(log)
  const q = find.trim().toLowerCase()
  const shown = q ? live.filter((e) => e.name.toLowerCase().includes(q)) : live

  return (
    <div className="stack">
      <h1>Create</h1>
      <div className="two">
        <button type="button" className="btn red" onClick={act.newExercise}>
          <Icon name="plus" />
          Exercise
        </button>
        <button type="button" className="btn red" onClick={act.newWorkout}>
          <Icon name="plus" />
          Workout
        </button>
      </div>

      <h2 style={{ marginTop: 8 }}>Workout order</h2>
      {log.workouts.length ? (
        <Sortable className="card" style={{ paddingBlock: 6 }} onMove={act.moveWorkout}>
          {log.workouts.map((w, i) => (
            <div key={w.id} className="li" data-row="">
              <button type="button" className="grow" style={{ textAlign: 'left', minHeight: 44 }} onClick={() => act.editWorkout(w.id)}>
                <b style={{ color: '#fff' }}>{w.name}</b>
                {w.id === next?.id && <span className="hit sm"> Next</span>}
                <br />
                <span className="dim sm">
                  {w.ex
                    .map((id) => exerciseOf(log, id))
                    .filter(Boolean)
                    .map((e) => e.name)
                    .join(', ') || 'Empty'}
                </span>
              </button>
              <Grip index={i} count={log.workouts.length} name={w.name} />
            </div>
          ))}
        </Sortable>
      ) : (
        <section className="card">
          <p className="dim">No workouts yet.</p>
        </section>
      )}

      <h2 style={{ marginTop: 8 }}>Exercises</h2>
      {live.length > 6 && (
        <input className="in" type="search" placeholder="Search exercises" aria-label="Search exercises" value={find} onChange={(event) => setFind(event.target.value)} />
      )}
      <section className="card" style={{ paddingBlock: 6 }}>
        {shown.length ? (
          shown.map((e) => (
            <button type="button" key={e.id} className="li" onClick={() => act.editExercise(e.id)}>
              <span className="grow">
                <b style={{ color: '#fff' }}>{e.name}</b>
                <br />
                <span className="dim sm">
                  {usedIn(log, e.id)
                    .map((w) => w.name)
                    .join(', ') || 'Not in a workout'}
                </span>
              </span>
              <b className="num" style={{ whiteSpace: 'nowrap' }}>
                {planText(e)}
              </b>
            </button>
          ))
        ) : (
          <p className="dim" style={{ padding: '10px 0' }}>
            {live.length ? 'None by that name.' : 'No exercises yet.'}
          </p>
        )}
      </section>
      <p className="dim sm">Only you see and change these.</p>
    </div>
  )
}
