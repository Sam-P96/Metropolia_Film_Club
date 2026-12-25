import { MEALS } from '../../../../shared/macro/log.js'
import { ACT, AIM, K, MACROS, foodCount, goalGrams, num, plus, suggestGoal, sum, today } from '../../utils/macro/logic'
import { Field, Icon, Seg, Sheet } from './MacroParts'

// The rest of Macro Log Kaverit's sheets (pages/MacroLogKaverit.jsx): a
// meal's menu, the daily goal, a weight, and deleting their data.

export function MealMenuSheet({ sheet: d, act, view, at }) {
  const meal = MEALS[d.meal]
  const before = at(d.meal, plus(view.day, -1))
  const now = at(d.meal, view.day)
  const rows = [
    [
      act.copyMeal,
      'copy',
      `Copy ${meal.toLowerCase()} from the day before`,
      before.length > 0,
      before.length ? `${foodCount(before.length)}, ${K(sum(before).k)} kcal` : 'Nothing logged then',
    ],
    [act.asMeal, 'save', 'Save these as a meal', now.length > 0, ''],
    [act.clearMeal, 'x', `Clear ${meal.toLowerCase()}`, now.length > 0, ''],
  ]
  return (
    <Sheet title={meal} onClose={act.close} closeOnBackdrop>
      <div>
        {rows.map(([run, icon, text, can, sub]) => (
          <button type="button" key={icon} className="li" disabled={!can} onClick={run}>
            <span className="ib">
              <Icon name={icon} />
            </span>
            <span>
              {text}
              {sub && (
                <>
                  <br />
                  <span className="dim sm">{sub}</span>
                </>
              )}
            </span>
          </button>
        ))}
      </div>
    </Sheet>
  )
}

function Chips({ options, value, onChange }) {
  return (
    <div className="chips">
      {options.map(([label], i) => (
        <button type="button" key={label} className="chip" aria-pressed={value === i} onClick={() => onChange(i)}>
          {label}
        </button>
      ))}
    </div>
  )
}

function Suggestion({ d, act }) {
  const r = suggestGoal(d)
  if (r.msg) return <p className="dim">{r.msg}</p>
  return (
    <div>
      <div className="card">
        <p className="dim sm">Suggested</p>
        <div className="kc md num">
          <strong>{K(r.k)}</strong>
          <span className="dim">kcal a day</span>
        </div>
        {r.note && (
          <p className="sm warn" style={{ marginTop: 8 }}>
            {r.note}
          </p>
        )}
      </div>
      <button type="button" className="btn red" style={{ width: '100%', marginTop: 12 }} onClick={act.useSuggestion}>
        Use this, then adjust
      </button>
    </div>
  )
}

function Shares({ d }) {
  const total = d.c + d.f + d.p
  const k = num(d.kc)
  if (total !== 100) return <p className="sm warn">These add up to {total}%. Change them until they make 100%.</p>
  if (!k) return null
  const g = goalGrams({ k, c: d.c, f: d.f, p: d.p })
  return (
    <p className="dim num">
      {Math.round(g.c)} g carbs, {Math.round(g.f)} g fat, {Math.round(g.p)} g protein
    </p>
  )
}

export function GoalSheet({ log, sheet: d, act }) {
  const set = (changes) => act.patch({ ...changes, err: null })
  return (
    <Sheet title="Daily goal" onClose={act.close}>
      <Seg
        options={[
          ['calc', 'Work it out'],
          ['own', 'Type my own'],
        ]}
        value={d.mode}
        onChange={(mode) => set({ mode })}
      />
      {d.mode === 'calc' ? (
        <>
          <div className="three">
            <Field id="g_age" label="Age" value={d.age} inputMode="numeric" onChange={(age) => set({ age })} />
            <Field id="g_h" label="Height" suffix="cm" value={d.h} onChange={(h) => set({ h })} />
            <Field id="g_w" label="Weight" suffix="kg" value={d.w} onChange={(w) => set({ w })} />
          </div>
          <div>
            <span className="lab">Sex (the formula only has these two)</span>
            <Seg
              options={[
                ['f', 'Female'],
                ['m', 'Male'],
              ]}
              value={d.sex}
              onChange={(sex) => set({ sex })}
            />
          </div>
          <div>
            <span className="lab">A normal day</span>
            <Chips options={ACT} value={d.act} onChange={(i) => set({ act: i })} />
          </div>
          <div>
            <span className="lab">I&apos;d like to</span>
            <Chips options={AIM} value={d.aim} onChange={(aim) => set({ aim })} />
          </div>
          <Suggestion d={d} act={act} />
          <p className="dim sm">
            An estimate from the Mifflin-St Jeor formula, not medical advice. It doesn&apos;t fit pregnancy or breastfeeding. If you have a health condition, ask a doctor or
            dietitian.
          </p>
        </>
      ) : (
        <>
          <div className="big">
            <input inputMode="numeric" autoComplete="off" value={d.kc} aria-label="Calories a day" onChange={(event) => set({ kc: event.target.value })} />
            kcal
          </div>
          <div>
            <span className="lab">Share of calories</span>
            <div className="three">
              {MACROS.map(([k, label]) => (
                <div key={k}>
                  <p className="sm" style={{ marginBottom: 4 }}>
                    <span className={`dot ${k}`} />
                    {label}
                  </p>
                  <div className="step">
                    <button type="button" className="ib" onClick={() => act.pct(k, -5)} aria-label={`Less ${label}`}>
                      −
                    </button>
                    <b className="num">{d[k]}%</b>
                    <button type="button" className="ib" onClick={() => act.pct(k, 5)} aria-label={`More ${label}`}>
                      +
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
          <Shares d={d} />
          {d.err && (
            <p className="sm err" role="alert">
              {d.err}
            </p>
          )}
          <button type="button" className="btn red" onClick={act.goalSave}>
            Save goal
          </button>
          {log.goals.length > 0 && (
            <button type="button" className="btn bad" onClick={act.goalOff}>
              Log without a goal
            </button>
          )}
        </>
      )}
    </Sheet>
  )
}

export function WeightSheet({ sheet: d, act }) {
  return (
    <Sheet title={d.old ? 'Edit weight' : 'Log weight'} onClose={act.close}>
      <div className="big">
        <input
          inputMode="decimal"
          autoComplete="off"
          value={d.kg}
          aria-label="Weight in kg"
          onFocus={(event) => event.target.select()}
          onChange={(event) => act.patch({ kg: event.target.value, err: null })}
        />
        kg
      </div>
      <div>
        <label htmlFor="wd">Date</label>
        <input className="in" type="date" id="wd" max={today()} value={d.d} onChange={(event) => act.patch({ d: event.target.value, err: null })} />
      </div>
      {d.err && (
        <p className="sm err" role="alert">
          {d.err}
        </p>
      )}
      <button type="button" className="btn red" onClick={act.weightSave}>
        Save
      </button>
      {d.old && (
        <button type="button" className="btn bad" onClick={act.weightDelete}>
          Delete
        </button>
      )}
    </Sheet>
  )
}

export function DeleteSheet({ sheet: d, act }) {
  return (
    <Sheet title="Delete my data?" onClose={act.close} closeOnBackdrop>
      <p>
        This deletes your diary, weight, goal, foods, meals and recipes for good. Things you shared disappear from search. Days when other people already logged them stay as they
        are.
      </p>
      <p className="dim sm">Download a copy first if you might want it later.</p>
      {d.err && (
        <p className="sm err" role="alert">
          {d.err}
        </p>
      )}
      <button type="button" className="btn" onClick={act.exportData}>
        <Icon name="dl" />
        Download my data
      </button>
      <button type="button" className="btn bad" onClick={act.deleteYes} disabled={d.busy}>
        Delete everything
      </button>
    </Sheet>
  )
}
