import { MEALS } from '../../../../shared/macro/log.js'
import { K, amount, dayName, goalGrams, goalOf, nut, plus, sum } from '../../utils/macro/logic'
import { Icon, Macros } from './MacroParts'

// The diary (pages/MacroLogKaverit.jsx): a day's calories against its goal,
// its carbs, fat and protein, and what was eaten at each meal.
export default function DiaryView({ log, view, act, dayOf, at, loaded }) {
  const d = view.day
  const list = dayOf(d)
  const n = sum(list)
  const g = goalOf(log.goals, d)
  const before = plus(d, -1)
  const left = g ? g.k - Math.round(n.k) : 0
  const here = loaded(d)

  return (
    <div className="stack">
      <div className="day">
        <button type="button" className="ib" onClick={() => act.day(-1)} aria-label="Day before">
          <Icon name="left" />
        </button>
        <label>
          <h1>{dayName(d)}</h1>
          <input
            type="date"
            value={d}
            aria-label="Pick a day"
            onClick={(event) => {
              try {
                event.currentTarget.showPicker()
              } catch {
                // The date box opens however this browser opens it.
              }
            }}
            onChange={(event) => act.pickDay(event.target.value)}
          />
        </label>
        <button type="button" className="ib" onClick={() => act.day(1)} aria-label="Day after">
          <Icon name="right" />
        </button>
      </div>

      <section className="card">
        <div className="row sp" style={{ alignItems: 'flex-end' }}>
          <div className="kc num">
            <strong>{K(n.k)}</strong>
            <span className="dim">{g ? `/ ${K(g.k)} kcal` : 'kcal'}</span>
          </div>
          {g && (
            <span className="num nw" style={{ fontSize: 18 }}>
              <b>{K(Math.abs(left))}</b> <span className="dim">{left >= 0 ? 'left' : 'over'}</span>
            </span>
          )}
        </div>
        {g && (
          <div className="track">
            <i style={{ width: `${Math.min(100, (n.k / g.k) * 100)}%` }} />
          </div>
        )}
        <Macros n={n} goal={g && goalGrams(g)} />
        {!g && (
          <button type="button" className="btn" style={{ marginTop: 16, width: '100%' }} onClick={act.goal}>
            Set a daily goal
          </button>
        )}
      </section>

      {!here ? (
        <p className="dim">Fetching this day…</p>
      ) : (
        <>
          {!list.length && dayOf(before).length > 0 && (
            <button type="button" className="btn" onClick={act.copyDay}>
              <Icon name="copy" />
              Copy everything from {dayName(before) === 'Yesterday' ? 'yesterday' : 'the day before'}
            </button>
          )}
          {MEALS.map((meal, i) => {
            const items = at(i, d)
            return (
              <section key={meal} className="card meal">
                <div className="row hd">
                  <h3 className="grow">{meal}</h3>
                  {items.length > 0 && <span className="num dim">{K(sum(items).k)} kcal</span>}
                  <button type="button" className="ib" onClick={() => act.mealMenu(i)} aria-label={`More for ${meal}`} style={{ marginRight: -10 }}>
                    <Icon name="more" />
                  </button>
                </div>
                {items.length > 0 && (
                  <div>
                    {items.map((e) => (
                      <button type="button" key={e.id} className="li" onClick={() => act.edit(e)}>
                        <span className="grow">
                          {e.name}
                          <br />
                          <span className="dim sm num">{amount(e)}</span>
                        </span>
                        <b className="num">{K(nut(e).k)}</b>
                      </button>
                    ))}
                  </div>
                )}
                <button type="button" className="addf" onClick={() => act.add(i)}>
                  <Icon name="plus" />
                  Add food
                </button>
              </section>
            )
          })}
        </>
      )}
    </div>
  )
}
