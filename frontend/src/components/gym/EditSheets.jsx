import { useState } from 'react'
import { BARS, BAR_MAX, BAR_MIN, barWeight, words } from '../../../../shared/gym/plans.js'
import { TYPES, exerciseOf, liveExercises, mmss, n2, parseKg, planText, usedIn } from '../../utils/gym/logic'
import { LIBRARY, POPULAR, rank, sameWords } from '../../utils/gym/search'
import { Chip, Chips, Grip, Icon, Sheet, Sortable, Stepper, WeightPicker } from './GymParts'

// Gym Kaverit's sheets for making and changing things: an exercise, a
// workout (with the exercise search), and a finished workout in History.
// Each sheet's draft is `sheet`; `patch` changes it.

// A barbell's weight: 20, 15 or 10kg, or Custom, typed in. Choosing a bar
// heavier than the exercise's weight brings the weight up to it (a typed
// one once they're done typing, so "50" put right to "5" leaves it be).
function BarWeight({ sheet, patch }) {
  const [custom, setCustom] = useState(() => !BARS.includes(sheet.bar))
  const [text, setText] = useState(() => n2(sheet.bar))
  const choose = (bar) => patch({ bar, ...(sheet.w < bar && { w: bar }), error: null })
  const typed = barWeight(parseKg(text), null)

  return (
    <div>
      <Chips label="Bar weight">
        {BARS.map((x) => (
          <Chip
            key={x}
            className="num"
            on={!custom && sheet.bar === x}
            onClick={() => {
              setCustom(false)
              setText(n2(x))
              choose(x)
            }}
          >
            {x}kg
          </Chip>
        ))}
        <Chip on={custom} onClick={() => setCustom(true)}>
          Custom
        </Chip>
      </Chips>
      {custom && (
        <div className="row" style={{ marginTop: 10, gap: 10 }}>
          <input
            className="in num"
            style={{ maxWidth: 120 }}
            inputMode="decimal"
            autoComplete="off"
            aria-label="Bar weight in kg"
            aria-invalid={typed === null}
            value={text}
            onChange={(event) => {
              setText(event.target.value)
              const bar = barWeight(parseKg(event.target.value), null)
              if (bar !== null) patch({ bar, error: null })
            }}
            onBlur={() => {
              setText(n2(sheet.bar))
              if (sheet.w < sheet.bar) patch({ w: sheet.bar })
            }}
          />
          <span className="dim">kg</span>
          {typed === null && (
            <span className="sm err">
              {BAR_MIN} to {BAR_MAX}kg
            </span>
          )}
        </div>
      )}
    </div>
  )
}

export function ExerciseSheet({ log, sheet, patch, act }) {
  const timed = sheet.type === 'timed'
  const used = sheet.id ? usedIn(log, sheet.id) : []
  const setType = (type) => {
    if (sheet.type === type) return
    const changes = { type, bar: type === 'barbell' ? 20 : 0 }
    if (type === 'timed') changes.reps = 30
    else if (sheet.type === 'timed') changes.reps = 10
    if (type === 'bodyweight') changes.w = 0
    if (type === 'barbell' && sheet.w < changes.bar) changes.w = changes.bar
    patch(changes)
  }
  const toggleWorkout = (id) => patch({ wos: sheet.wos.includes(id) ? sheet.wos.filter((x) => x !== id) : [...sheet.wos, id] })

  return (
    <Sheet title={sheet.id ? 'Edit exercise' : 'New exercise'} onClose={act.closeSheet}>
      {used.length > 1 && <p className="dim sm">Used in {used.map((w) => w.name).join(' and ')}. A change here applies in all of them.</p>}
      <div>
        <label htmlFor="gk-exname">Name</label>
        <input
          className="in"
          id="gk-exname"
          maxLength={40}
          autoComplete="off"
          placeholder="Bench Press"
          value={sheet.name}
          onChange={(event) => patch({ name: event.target.value, error: null })}
        />
      </div>
      <Chips label="Type">
        {Object.entries(TYPES).map(([key, text]) => (
          <Chip key={key} on={sheet.type === key} onClick={() => setType(key)}>
            {text}
          </Chip>
        ))}
      </Chips>
      <div className="two">
        <Stepper label="Sets" value={sheet.sets} by={1} min={1} max={10} onChange={(sets) => patch({ sets })} />
        <Stepper label={timed ? 'Seconds' : 'Reps'} value={sheet.reps} by={timed ? 5 : 1} min={1} max={timed ? 600 : 50} onChange={(reps) => patch({ reps })} />
      </div>
      {!timed && (
        <div>
          <span className="lab">{sheet.type === 'bodyweight' ? 'Added weight (0 for none)' : 'Weight'}</span>
          <WeightPicker key={`${sheet.type} ${sheet.id} ${sheet.bar}`} weight={sheet.w} type={sheet.type} onChange={(w) => patch({ w })} />
        </div>
      )}
      <div className="two">
        <Stepper label="Rest" value={sheet.rest} shown={mmss(sheet.rest)} by={15} min={15} max={900} onChange={(rest) => patch({ rest })} />
        <Stepper label="Rest after a miss" value={sheet.restFail} shown={mmss(sheet.restFail)} by={15} min={15} max={900} onChange={(restFail) => patch({ restFail })} />
      </div>
      {!timed && (
        <Chips label="When you hit every rep, offer">
          {[0, 1, 2, 2.5, 5].map((x) => (
            <Chip key={x} className="num" on={sheet.step === x} onClick={() => patch({ step: x })}>
              {x ? `+${x}kg` : 'Nothing'}
            </Chip>
          ))}
        </Chips>
      )}
      {sheet.type === 'barbell' && <BarWeight sheet={sheet} patch={patch} />}
      <Chips label="In these workouts">
        {log.workouts.length ? (
          log.workouts.map((w) => (
            <Chip key={w.id} on={sheet.wos.includes(w.id)} onClick={() => toggleWorkout(w.id)}>
              {w.name}
            </Chip>
          ))
        ) : (
          <span className="dim sm">No workouts yet. Make one next.</span>
        )}
      </Chips>
      <div>
        <label htmlFor="gk-exnote">Note</label>
        <input
          className="in"
          id="gk-exnote"
          maxLength={200}
          autoComplete="off"
          placeholder="Seat height 4, elbows in"
          value={sheet.note}
          onChange={(event) => patch({ note: event.target.value })}
        />
      </div>
      {sheet.error && (
        <p className="sm err" role="alert">
          {sheet.error}
        </p>
      )}
      <button type="button" className="btn red" onClick={act.saveExercise}>
        Save exercise
      </button>
      {sheet.id && (
        <>
          <button type="button" className="btn" onClick={act.copyExercise}>
            Make a separate copy, such as a light day
          </button>
          <button type="button" className="btn bad" onClick={act.deleteExercise}>
            Delete exercise
          </button>
        </>
      )}
    </Sheet>
  )
}

// The search under a workout: their saved exercises first, then common
// ones they haven't saved, then making their own.
function Results({ log, sheet, act }) {
  const q = (sheet.q || '').trim()
  const mine = liveExercises(log)
  if (!words(q).length) {
    const others = mine.filter((e) => !sheet.ex.includes(e.id))
    return (
      <div className="chips" style={{ marginTop: 10 }}>
        {others.map((e) => (
          <Chip key={e.id} onClick={() => act.addToWorkout(e.id)}>
            + {e.name}
          </Chip>
        ))}
        {!mine.length &&
          POPULAR.map((name) => (
            <Chip key={name} onClick={() => act.fromLibrary(name)}>
              + {name}
            </Chip>
          ))}
        <Chip className="new" onClick={() => act.createExercise('')}>
          New exercise
        </Chip>
      </div>
    )
  }

  const has = (name) => mine.some((e) => sameWords(e.name, name))
  const saved = rank(
    q,
    mine,
    (e) => e.name,
    (e) => LIBRARY.find((l) => l.name === e.name)?.also
  ).slice(0, 5)
  const common = rank(
    q,
    LIBRARY.filter((l) => !has(l.name)),
    (l) => l.name,
    (l) => l.also
  ).slice(0, Math.max(3, 6 - saved.length))
  const exact = [...saved, ...common].some((x) => sameWords(x.name, q))
  const row = (key, onClick, name, sub, end, off) => (
    <button type="button" key={key} className="li" onClick={onClick} disabled={off} style={off ? { opacity: 0.55 } : undefined} data-result="">
      <span className="grow">
        <b style={{ color: '#fff' }}>{name}</b>
        <br />
        <span className="dim sm">{sub}</span>
      </span>
      <span className="num" style={{ whiteSpace: 'nowrap', ...(off ? {} : { color: 'var(--gold)', fontWeight: 650 }) }}>
        {end}
      </span>
    </button>
  )
  return (
    <div style={{ marginTop: 6, minHeight: 300 }}>
      {saved.map((e) => {
        const added = sheet.ex.includes(e.id)
        return row(e.id, () => act.addToWorkout(e.id), e.name, `Saved, ${planText(e)}`, added ? 'Added' : 'Add', added)
      })}
      {common.map((l) => row(l.name, () => act.fromLibrary(l.name), l.name, `Not saved yet, ${TYPES[l.type].toLowerCase()}`, 'Set up'))}
      {!exact &&
        row(
          'new',
          () => act.createExercise(q[0].toUpperCase() + q.slice(1)),
          `Create “${q}”`,
          saved.length || common.length ? 'If none of these is it' : 'Nothing matches, so make your own',
          'Create'
        )}
    </div>
  )
}

export function WorkoutSheet({ log, sheet, patch, act }) {
  return (
    <Sheet title={sheet.id ? 'Edit workout' : 'New workout'} onClose={act.closeSheet}>
      <div>
        <label htmlFor="gk-woname">Name</label>
        <input
          className="in"
          id="gk-woname"
          maxLength={30}
          autoComplete="off"
          placeholder="Upperbody 1"
          value={sheet.name}
          onChange={(event) => patch({ name: event.target.value, error: null })}
        />
      </div>
      <div>
        <span className="lab">Exercises, in order</span>
        {sheet.ex.length ? (
          <Sortable onMove={act.moveInWorkout}>
            {sheet.ex.map((id, i) => {
              const e = exerciseOf(log, id)
              if (!e) return null
              return (
                <div key={id} className="li" data-row="">
                  <span className="grow">
                    {e.name}
                    <br />
                    <span className="dim sm num">{planText(e)}</span>
                  </span>
                  <button type="button" className="ib" onClick={() => patch({ ex: sheet.ex.filter((_, k) => k !== i) })} aria-label={`Remove ${e.name}`}>
                    <Icon name="x" />
                  </button>
                  <Grip index={i} count={sheet.ex.length} name={e.name} />
                </div>
              )
            })}
          </Sortable>
        ) : (
          <p className="dim sm">Nothing yet. Tap one below to add it.</p>
        )}
      </div>
      <div>
        <label htmlFor="gk-addq">Add</label>
        <input
          className="in"
          id="gk-addq"
          type="search"
          autoComplete="off"
          autoCapitalize="off"
          spellCheck="false"
          enterKeyHint="done"
          placeholder="Search exercises"
          value={sheet.q ?? ''}
          onChange={(event) => patch({ q: event.target.value })}
          onFocus={(event) => {
            // The results stay above the phone's keyboard.
            const label = event.currentTarget.previousElementSibling
            setTimeout(() => label?.scrollIntoView({ block: 'start' }), 250)
          }}
          onKeyDown={(event) => {
            if (event.key !== 'Enter') return
            event.preventDefault()
            if (!event.currentTarget.value.trim()) return
            event.currentTarget.parentElement.querySelector('[data-result]:not(:disabled)')?.click()
          }}
        />
        <div role="group" aria-label="Exercises to add">
          <Results log={log} sheet={sheet} act={act} />
        </div>
      </div>
      {sheet.error && (
        <p className="sm err" role="alert">
          {sheet.error}
        </p>
      )}
      <button type="button" className="btn red" onClick={act.saveWorkout}>
        Save workout
      </button>
      {sheet.id && (
        <button type="button" className="btn bad" onClick={act.deleteWorkout}>
          Delete workout
        </button>
      )}
    </Sheet>
  )
}

// A finished workout: its date, and each set's weight and reps.
export function HistorySheet({ sheet, patch, act }) {
  const setValue = (i, j, key, value) => {
    const h = structuredClone(sheet.h)
    h.items[i].sets[j][key] = key === 'done' ? Math.round(parseKg(value)) : parseKg(value)
    patch({ h })
  }
  return (
    <Sheet title={sheet.h.name} onClose={act.closeSheet}>
      <div>
        <label htmlFor="gk-hdate">Date</label>
        <input className="in" type="date" id="gk-hdate" value={sheet.date} onChange={(event) => patch({ date: event.target.value })} />
      </div>
      {sheet.h.items.map((it, i) => (
        <div key={i}>
          <h3>{it.name}</h3>
          {it.sets.map((s, j) => (
            <div key={j} className="hs">
              <span className="dim sm">Set {j + 1}</span>
              {it.type === 'timed' ? (
                <>
                  <span />
                  <span />
                </>
              ) : (
                <>
                  <input
                    className="in num"
                    inputMode="decimal"
                    defaultValue={n2(s.w)}
                    aria-label={`${it.name} set ${j + 1} weight`}
                    onChange={(event) => setValue(i, j, 'w', event.target.value)}
                  />
                  <span className="dim sm">kg</span>
                </>
              )}
              <input
                className="in num"
                inputMode="numeric"
                defaultValue={s.done}
                aria-label={`${it.name} set ${j + 1} ${it.type === 'timed' ? 'seconds' : 'reps'}`}
                onChange={(event) => setValue(i, j, 'done', event.target.value)}
              />
              <span className="dim sm">{it.type === 'timed' ? 'sec' : 'reps'}</span>
            </div>
          ))}
        </div>
      ))}
      <button type="button" className="btn red" onClick={act.saveHistory}>
        Save changes
      </button>
      <button type="button" className="btn bad" onClick={act.deleteHistory}>
        Delete this workout
      </button>
    </Sheet>
  )
}
