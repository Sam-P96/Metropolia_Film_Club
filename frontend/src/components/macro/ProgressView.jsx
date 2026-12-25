import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { K, MACROS, dat, dayName, goalOf, plus, r1, shortDay, sum, today } from '../../utils/macro/logic'
import { Icon, Seg } from './MacroParts'

// Progress (pages/MacroLogKaverit.jsx): calories a day against the goal,
// the average carbs, fat and protein, and weight, over 7, 30 or 90 days.

const H = 200
const fmt = (v) => (Math.round(v * 10) / 10).toLocaleString('en-GB')

// A bar chart (calories, with the goal dashed) or a line (weight) of
// `pts`, [{ d, v (null: not logged), g (the goal) }]. Touching or pointing
// at it shows the nearest day.
function Chart({ type, pts, unit, label }) {
  const box = useRef(null)
  const tip = useRef(null)
  const [W, setW] = useState(0)
  const [hover, setHover] = useState(null)

  useEffect(() => {
    const observer = new ResizeObserver(([item]) => setW(Math.round(item.contentRect.width)))
    observer.observe(box.current)
    return () => observer.disconnect()
  }, [])

  const has = pts.filter((p) => p.v != null)
  let geo = null
  if (W && has.length) {
    let lo = type === 'bar' ? 0 : Math.min(...has.map((p) => p.v))
    let hi = Math.max(...has.map((p) => p.v), ...pts.map((p) => p.g || 0))
    if (hi - lo < 2 && type === 'line') {
      lo -= 1
      hi += 1
    }
    if (hi <= lo) hi = lo + 100
    const raw = (hi - lo) / 3
    const mag = 10 ** Math.floor(Math.log10(raw))
    const st = [1, 2, 2.5, 5, 10].map((x) => x * mag).find((x) => x >= raw)
    lo = Math.floor(lo / st) * st
    hi = Math.ceil(hi / st) * st
    const L = 12 + Math.max(fmt(lo).length, fmt(hi).length, fmt(hi - st).length) * 8
    const R = W - 4
    const T = 12
    const B = H - 26
    const t0 = +dat(pts[0].d)
    const t1 = +dat(pts.at(-1).d)
    const n = pts.length
    const bw = (R - L) / n
    const x = (p, i) => (type === 'bar' ? L + (i + 0.5) * bw : t1 === t0 ? (L + R) / 2 : L + 8 + ((+dat(p.d) - t0) / (t1 - t0)) * (R - L - 16))
    const y = (v) => B - ((v - lo) / (hi - lo)) * (B - T)
    const ticks = []
    for (let v = lo; v <= hi + st / 9; v += st) ticks.push(v)
    geo = { L, R, T, B, n, bw, x, y, ticks }
  }

  // The tip stays inside the chart.
  useLayoutEffect(() => {
    if (hover == null || !geo || !tip.current) return
    const X = geo.x(pts[hover], hover)
    tip.current.style.left = `${Math.min(Math.max(0, X - tip.current.offsetWidth / 2), W - tip.current.offsetWidth)}px`
  })

  const pointAt = (event) => {
    if (!geo) return
    const px = event.clientX - event.currentTarget.getBoundingClientRect().left
    let best = 0
    pts.forEach((p, i) => {
      if (Math.abs(geo.x(p, i) - px) < Math.abs(geo.x(pts[best], best) - px)) best = i
    })
    setHover(best)
  }

  let goalPath = ''
  if (geo && type === 'bar') {
    pts.forEach((p, i) => {
      if (p.g) goalPath += `${i && pts[i - 1].g ? 'L' : 'M'}${geo.L + i * geo.bw} ${geo.y(p.g)}L${geo.L + (i + 1) * geo.bw} ${geo.y(p.g)}`
    })
  }
  const shown = hover != null ? pts[hover] : null

  return (
    <div className="chart" ref={box}>
      <svg role="img" aria-label={label} onPointerMove={pointAt} onPointerDown={pointAt} onPointerLeave={() => setHover(null)}>
        {geo && (
          <>
            {geo.ticks.map((v) => (
              <g key={v}>
                <line className="grid" x1={geo.L} x2={geo.R} y1={geo.y(v)} y2={geo.y(v)} />
                <text x={geo.L - 6} y={geo.y(v) + 4} textAnchor="end">
                  {fmt(v)}
                </text>
              </g>
            ))}
            <text x={geo.n > 1 ? geo.L + (type === 'bar' ? 0 : 8) : geo.x(pts[0], 0)} y={H - 6} textAnchor={geo.n > 1 ? 'start' : 'middle'}>
              {shortDay(pts[0].d)}
            </text>
            {geo.n > 1 && (
              <text x={geo.R} y={H - 6} textAnchor="end">
                {shortDay(pts.at(-1).d)}
              </text>
            )}
            {type === 'bar' ? (
              <>
                {pts.map((p, i) => {
                  if (p.v == null) return null
                  const w = Math.max(1.5, Math.min(28, geo.bw - 2))
                  const r = Math.min(4, w / 2)
                  const X = geo.x(p, i) - w / 2
                  const Y = Math.min(geo.y(p.v), geo.B - r)
                  return <path key={p.d} className="bar" d={`M${X} ${geo.B}V${Y + r}q0 ${-r} ${r} ${-r}h${w - 2 * r}q${r} 0 ${r} ${r}V${geo.B}z`} />
                })}
                {goalPath && <path className="goal" d={goalPath} />}
              </>
            ) : (
              <>
                <path className="line" d={`M${pts.map((p, i) => `${geo.x(p, i).toFixed(1)} ${geo.y(p.v).toFixed(1)}`).join('L')}`} />
                {pts.map((p, i) => (
                  <circle key={p.d} className="pt" cx={geo.x(p, i)} cy={geo.y(p.v)} r="4" />
                ))}
              </>
            )}
            {shown && <line className="cx" x1={geo.x(shown, hover)} x2={geo.x(shown, hover)} y1={geo.T} y2={geo.B} />}
          </>
        )}
      </svg>
      {shown && geo && (
        <div className="tip num" ref={tip}>
          <b>{shown.v == null ? 'Not logged' : `${fmt(type === 'bar' ? Math.round(shown.v) : shown.v)} ${unit}`}</b>
          <br />
          {dayName(shown.d)}
          {shown.g ? (
            <>
              <br />
              <span className="dim">Goal {K(shown.g)}</span>
            </>
          ) : null}
        </div>
      )}
    </div>
  )
}

export default function ProgressView({ log, view, act, dayOf }) {
  const t = today()
  const from = plus(t, -(view.range - 1))
  const span = []
  for (let d = from; d <= t; d = plus(d, 1)) span.push({ d, l: dayOf(d) })
  const logged = span.filter((x) => x.l.length).map((x) => ({ d: x.d, n: sum(x.l) }))
  const N = logged.length || 1
  const avg = logged.reduce((s, x) => ({ k: s.k + x.n.k / N, c: s.c + x.n.c / N, f: s.f + x.n.f / N, p: s.p + x.n.p / N }), { k: 0, c: 0, f: 0, p: 0 })
  const energy = { c: avg.c * 4, f: avg.f * 9, p: avg.p * 4 }
  const total = energy.c + energy.f + energy.p || 1
  const weights = [...log.weights].sort((a, b) => (a.d < b.d ? -1 : 1))
  const inRange = weights.filter((w) => w.d >= from)
  const change = inRange.length > 1 ? inRange.at(-1).kg - inRange[0].kg : 0
  const goalNow = goalOf(log.goals, t)
  const COLOURS = { c: 'var(--carb)', f: 'var(--fat)', p: 'var(--prot)' }

  return (
    <div className="stack">
      <h1>Progress</h1>
      <Seg
        options={[
          [7, '7 days'],
          [30, '30 days'],
          [90, '90 days'],
        ]}
        value={view.range}
        onChange={(range) => act.setView({ range })}
      />

      <section className="card">
        <h2>Calories</h2>
        {logged.length ? (
          <>
            <div className="stats num" style={{ marginTop: 12 }}>
              <div>
                <b>{K(avg.k)}</b>
                <span className="dim sm">Average, kcal</span>
              </div>
              <div>
                <b>{logged.length}</b>
                <span className="dim sm">Days logged</span>
              </div>
              <div>
                <b>{goalNow ? K(goalNow.k) : '–'}</b>
                <span className="dim sm">Goal now</span>
              </div>
            </div>
            <Chart
              key={view.range}
              type="bar"
              unit="kcal"
              label="Calories per day. The same numbers are in the table below."
              pts={span.map((x) => ({ d: x.d, v: x.l.length ? sum(x.l).k : null, g: goalOf(log.goals, x.d)?.k }))}
            />
            <p className="dim sm" style={{ marginTop: 8 }}>
              The dashed line is your goal. Averages use only the days you logged.
            </p>
          </>
        ) : (
          <p className="dim" style={{ marginTop: 8 }}>
            Log some food and your days show up here.
          </p>
        )}
      </section>

      {logged.length > 0 && (
        <section className="card">
          <h2>Macros</h2>
          <p className="dim sm" style={{ margin: '4px 0 8px' }}>
            Average per logged day, and share of calories
          </p>
          <div className="split" aria-hidden="true">
            {MACROS.map(([k]) => (
              <i key={k} style={{ width: `${(energy[k] / total) * 100}%`, background: COLOURS[k] }} />
            ))}
          </div>
          <div className="three num">
            {MACROS.map(([k, label]) => (
              <div key={k}>
                <p className="sm dim">
                  <span className={`dot ${k}`} />
                  {label}
                </p>
                <b style={{ fontSize: 19 }}>{Math.round(avg[k])} g</b> <span className="dim sm">{Math.round((energy[k] / total) * 100)}%</span>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="card">
        <div className="row sp">
          <h2>Weight</h2>
          <button type="button" className="btn" style={{ minHeight: 44 }} onClick={() => act.weight(null)}>
            <Icon name="plus" />
            Log weight
          </button>
        </div>
        {weights.length ? (
          <>
            {inRange.length ? (
              <>
                <div className="stats num" style={{ marginTop: 12 }}>
                  <div>
                    <b>{r1(inRange.at(-1).kg)}</b>
                    <span className="dim sm">Latest, kg</span>
                  </div>
                  <div>
                    <b>
                      {change > 0 ? '+' : change < 0 ? '−' : ''}
                      {r1(Math.abs(change))}
                    </b>
                    <span className="dim sm">Change, kg</span>
                  </div>
                </div>
                <Chart key={view.range} type="line" unit="kg" label="Weight over time. The same numbers are in the list below." pts={inRange.map((w) => ({ d: w.d, v: w.kg }))} />
              </>
            ) : (
              <p className="dim" style={{ marginTop: 8 }}>
                Nothing logged in this range.
              </p>
            )}
            <div style={{ marginTop: 8 }}>
              {[...weights]
                .reverse()
                .slice(0, view.allW ? undefined : 4)
                .map((w) => (
                  <button type="button" key={w.d} className="li" onClick={() => act.weight(w)}>
                    <span className="grow">{dayName(w.d)}</span>
                    <b className="num">{r1(w.kg)} kg</b>
                  </button>
                ))}
            </div>
            {weights.length > 4 && (
              <button type="button" className="btn" style={{ width: '100%' }} onClick={() => act.setView({ allW: !view.allW })}>
                {view.allW ? 'Show fewer' : `Show all ${weights.length}`}
              </button>
            )}
          </>
        ) : (
          <p className="dim" style={{ marginTop: 8 }}>
            Optional. Only you see it.
          </p>
        )}
      </section>

      {logged.length > 0 && (
        <section className="card" style={{ paddingBlock: 6 }}>
          <details>
            <summary>Every logged day</summary>
            <table className="num">
              <tbody>
                <tr>
                  <th>Day</th>
                  <th>kcal</th>
                  <th>Carbs</th>
                  <th>Fat</th>
                  <th>Protein</th>
                </tr>
                {[...logged].reverse().map((x) => (
                  <tr key={x.d}>
                    <td>{shortDay(x.d)}</td>
                    <td>{K(x.n.k)}</td>
                    <td>{Math.round(x.n.c)}</td>
                    <td>{Math.round(x.n.f)}</td>
                    <td>{Math.round(x.n.p)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        </section>
      )}
    </div>
  )
}
