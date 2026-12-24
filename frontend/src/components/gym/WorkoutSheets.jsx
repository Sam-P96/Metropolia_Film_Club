import { currentSet, exerciseOf, liveExercises, mmss, planText, setsLeft, usedIn } from '../../utils/gym/logic'
import { Icon, Segments, Sheet, Stepper, WeightPicker } from './GymParts'

// Gym Kaverit's sheets during a workout: an exercise's weight, sets and
// reps; its menu (swap, note, skip); the rest timer; and finishing.

export function LoadSheet({ log, sheet, patch, act }) {
  const a = log.active
  const it = a.items[sheet.i]
  const one = sheet.scope === 'one'
  const timed = it.type === 'timed'
  const others = usedIn(log, it.ex).filter((w) => w.id !== a.wid)
  return (
    <Sheet title={it.name} onClose={act.closeSheet} closeOnBackdrop>
      {!timed && <WeightPicker weight={sheet.w} type={it.type} onChange={(w) => patch({ w })} />}
      <div className="two">
        {!one && <Stepper label="Sets" value={sheet.n} by={1} min={1} max={10} onChange={(n) => patch({ n })} />}
        <Stepper label={timed ? 'Seconds' : 'Reps'} value={sheet.r} by={timed ? 5 : 1} min={1} max={timed ? 600 : 50} onChange={(r) => patch({ r })} />
      </div>
      {sheet.j >= 0 && (
        <div>
          <span className="lab">Save this for</span>
          <Segments
            options={[
              ['all', 'Every workout'],
              ['one', `Only set ${sheet.j + 1}`],
            ]}
            value={sheet.scope}
            onChange={(scope) => patch({ scope })}
          />
        </div>
      )}
      <p className="dim sm">
        {one
          ? `Set ${sheet.j + 1} today changes. Your saved ${it.name} stays as it is.`
          : `Your saved ${it.name} changes${others.length ? `, so ${others.map((w) => w.name).join(' and ')} will use it too` : ''}. Sets you've already logged stay as they are.`}
      </p>
      <button type="button" className="btn red" onClick={act.saveLoad}>
        Save
      </button>
    </Sheet>
  )
}

export function MenuSheet({ log, sheet, act }) {
  const it = log.active.items[sheet.i]
  const rows = [
    ['swap', 'Swap for another exercise today', () => act.swapList(sheet.i)],
    ['note', 'Write a note', () => act.note(sheet.i)],
    ['x', 'Skip today', () => act.skip(sheet.i)],
  ]
  return (
    <Sheet title={it.name} onClose={act.closeSheet} closeOnBackdrop>
      <div>
        {rows.map(([icon, text, run]) => (
          <button type="button" key={icon} className="li" onClick={run}>
            <span className="ib">
              <Icon name={icon} />
            </span>
            {text}
          </button>
        ))}
      </div>
    </Sheet>
  )
}

export function SwapSheet({ log, act }) {
  const a = log.active
  const others = liveExercises(log).filter((e) => !a.items.some((i) => i.ex === e.id))
  return (
    <Sheet title="Swap for" onClose={act.closeSheet} closeOnBackdrop>
      <p className="dim sm">Only for today. {a.name} itself doesn&apos;t change, and sets you&apos;ve logged are kept.</p>
      <div>
        {others.length ? (
          others.map((e) => (
            <button type="button" key={e.id} className="li" onClick={() => act.swap(e.id)}>
              <span className="grow">{e.name}</span>
              <b className="num">{planText(e)}</b>
            </button>
          ))
        ) : (
          <p className="dim">Every exercise you have is already in today&apos;s workout.</p>
        )}
      </div>
    </Sheet>
  )
}

export function NoteSheet({ log, sheet, patch, act }) {
  return (
    <Sheet title="Note" onClose={act.closeSheet}>
      <div>
        <label htmlFor="gk-note">{exerciseOf(log, sheet.id)?.name}. Shows every time you do it.</label>
        <textarea className="in" id="gk-note" maxLength={200} placeholder="Seat height 4, elbows in" value={sheet.text} onChange={(event) => patch({ text: event.target.value })} />
      </div>
      <button type="button" className="btn red" onClick={act.saveNote}>
        Save
      </button>
    </Sheet>
  )
}

export function TimerSheet({ log, view, pushOn, act }) {
  const cur = currentSet(log, view)
  const e = cur && exerciseOf(log, cur.it.ex)
  const rest = log.active.rest
  return (
    <Sheet title="Rest timer" onClose={act.closeSheet} closeOnBackdrop>
      {rest && (
        <div className="two">
          <button type="button" className="btn" onClick={() => act.addRest(-30)}>
            −30 sec
          </button>
          <button type="button" className="btn" onClick={() => act.addRest(30)}>
            +30 sec
          </button>
        </div>
      )}
      {e && (
        <div>
          <p className="lab">{e.name}, in every workout</p>
          <div className="two">
            <Stepper label="All reps done" value={e.rest} shown={mmss(e.rest)} by={15} min={15} max={900} onChange={(value) => act.setRestTime(e.id, 'rest', value)} />
            <Stepper label="Missed reps" value={e.restFail} shown={mmss(e.restFail)} by={15} min={15} max={900} onChange={(value) => act.setRestTime(e.id, 'restFail', value)} />
          </div>
        </div>
      )}
      <div>
        <span className="lab">Ring</span>
        <Segments
          options={[
            ['bell', 'Bell'],
            ['beep', 'Beeps'],
            ['off', 'Silent'],
          ]}
          value={log.sound}
          onChange={act.setSound}
        />
      </div>
      <p className="dim sm">
        {pushOn
          ? "This page rings while it's open. When it isn't, a push notification tells you rest is over."
          : 'This page can only ring while it’s open. To hear when rest is over with it closed, turn on push notifications (and Gym Kaverit’s rest timer) in Edit profile.'}
      </p>
    </Sheet>
  )
}

export function FinishSheet({ log, act }) {
  const a = log.active
  const left = setsLeft(a)
  const logged = a.items.flatMap((i) => i.sets).some((s) => s.done != null)
  return (
    <Sheet title="Finish workout?" onClose={act.closeSheet} closeOnBackdrop>
      <p>{logged ? `${left} ${left === 1 ? "set isn't" : "sets aren't"} logged. They won't be saved.` : "You haven't logged any sets, so there's nothing to save."}</p>
      {logged && (
        <button type="button" className="btn red" onClick={act.finish}>
          Finish anyway
        </button>
      )}
      <button type="button" className="btn" onClick={act.closeSheet}>
        Keep going
      </button>
      <button type="button" className="btn bad" onClick={act.discard}>
        Discard this workout
      </button>
    </Sheet>
  )
}
