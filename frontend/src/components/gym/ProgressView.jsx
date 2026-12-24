import { useLayoutEffect, useRef, useState } from 'react'
import { dateLong, dateShort, hitAll, loadText, metricsOf, n2, pastOf, valueOf } from '../../utils/gym/logic'
import { Segments } from './GymParts'

// Gym Kaverit's Progress tab: one exercise at a time, its weight (or
// estimated max, or volume) over time, every session, and the personal
// record for each exercise.

const RANGES = [
  [30, '1 month'],
  [90, '3 months'],
  [0, 'All'],
]
const H = 220
const tidy = (v) => (Math.round(v * 100) / 100).toLocaleString('en-GB')

function Chart({ points, unit, label }) {
  const box = useRef(null)
  const [width, setWidth] = useState(0)
  const [hover, setHover] = useState(null)

  useLayoutEffect(() => {
    const el = box.current
    const measure = () => setWidth(el.clientWidth)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  let body = null
  let tip = null
  let nearest
  if (width && !points.length) {
    body = (
      <text x={width / 2} y="110" textAnchor="middle">
        Nothing logged in this range
      </text>
    )
  } else if (width) {
    let lo = Math.min(...points.map((p) => p.v))
    let hi = Math.max(...points.map((p) => p.v))
    if (lo === hi) {
      lo -= lo > 5 ? 5 : lo || 1
      hi += 5
    }
    const raw = (hi - lo) / 3
    const mag = 10 ** Math.floor(Math.log10(raw))
    const step = [1, 2, 2.5, 5, 10].map((x) => x * mag).find((x) => x >= raw)
    lo = Math.max(0, Math.floor(lo / step) * step)
    hi = Math.ceil(hi / step) * step
    const left = 10 + Math.max(tidy(lo).length, tidy(hi).length, tidy(hi - step).length) * 8
    const right = width - 12
    const top = 14
    const bottom = H - 26
    const t0 = points[0].t
    const t1 = points.at(-1).t
    const x = (t) => (t1 === t0 ? (left + right) / 2 : left + 8 + ((t - t0) / (t1 - t0)) * (right - left - 8))
    const y = (v) => bottom - ((v - lo) / (hi - lo)) * (bottom - top)
    const lines = []
    for (let v = lo; v <= hi + step / 9; v += step) lines.push(v)
    const shown = hover ?? points.at(-1)

    body = (
      <>
        {lines.map((v) => (
          <g key={v}>
            <line x1={left} x2={right} y1={y(v)} y2={y(v)} stroke="rgb(255 255 255 / .1)" />
            <text x={left - 6} y={y(v) + 4} textAnchor="end">
              {tidy(v)}
            </text>
          </g>
        ))}
        <text x={points.length > 1 ? left + 8 : x(t0)} y={H - 6} textAnchor={points.length > 1 ? 'start' : 'middle'}>
          {dateShort(t0)}
        </text>
        {points.length > 1 && (
          <text x={right} y={H - 6} textAnchor="end">
            {dateShort(t1)}
          </text>
        )}
        <path
          d={'M' + points.map((p) => `${x(p.t).toFixed(1)} ${y(p.v).toFixed(1)}`).join('L')}
          fill="none"
          stroke="#FABC3F"
          strokeWidth="2"
          strokeLinejoin="round"
          strokeLinecap="round"
        />
        {hover && <line x1={x(hover.t)} x2={x(hover.t)} y1={top} y2={bottom} stroke="rgb(255 255 255 / .4)" />}
        <circle cx={x(shown.t)} cy={y(shown.v)} r="5" fill="#FABC3F" stroke="#130b1d" strokeWidth="2" />
      </>
    )
    if (hover) {
      const X = x(hover.t)
      tip = (
        <div className="tip num" style={{ left: Math.min(Math.max(0, X - 60), width - 120), top: y(hover.v) > H / 2 ? 0 : bottom - 56 }}>
          <b>
            {tidy(hover.v)} {unit}
          </b>
          <br />
          {dateLong(hover.t)}
        </div>
      )
    }
    nearest = (event) => {
      const px = event.clientX - event.currentTarget.getBoundingClientRect().left
      let best = points[0]
      for (const p of points) if (Math.abs(x(p.t) - px) < Math.abs(x(best.t) - px)) best = p
      setHover(best)
    }
  }

  return (
    <div className="chart" ref={box}>
      <svg role="img" aria-label={label} height={H} onPointerMove={nearest} onPointerDown={nearest} onPointerLeave={() => setHover(null)}>
        {body}
      </svg>
      {tip}
    </div>
  )
}

export default function ProgressView({ log, view, now, act }) {
  const list = log.exercises.filter((e) => pastOf(log, e.id).length)
  if (!list.length) {
    return (
      <div className="stack">
        <h1>Progress</h1>
        <p className="dim">Finish a workout and your weights show up here.</p>
      </div>
    )
  }
  const e = list.find((x) => x.id === view.px) || list[0]
  const metrics = metricsOf(log, e)
  const m = metrics.find((x) => x[0] === view.metric) || metrics[0]
  const all = pastOf(log, e.id)
  const points = all.filter((p) => !view.range || now - p.t < view.range * 864e5).map((p) => ({ t: p.t, v: valueOf(p.it, m[0]) }))
  const best = Math.max(...all.map((p) => valueOf(p.it, m[0])))
  const change = points.length > 1 ? points.at(-1).v - points[0].v : 0
  const records = list.map((x) => {
    const first = metricsOf(log, x)[0]
    const sessions = pastOf(log, x.id)
    let top = sessions[0]
    for (const p of sessions) if (valueOf(p.it, first[0]) > valueOf(top.it, first[0])) top = p
    return { e: x, v: valueOf(top.it, first[0]), unit: first[2], t: top.t }
  })
  const timed = e.type === 'timed'

  return (
    <div className="stack">
      <h1>Progress</h1>
      <div>
        <label htmlFor="gk-px">Exercise</label>
        <select className="in" id="gk-px" value={e.id} onChange={(event) => act.pickProgress(event.target.value)}>
          {list.map((x) => (
            <option key={x.id} value={x.id}>
              {x.name}
              {x.gone ? ' (deleted)' : ''}
            </option>
          ))}
        </select>
      </div>
      <section className="card">
        {metrics.length > 1 && <Segments style={{ marginBottom: 14 }} options={metrics.map((x) => [x[0], x[1]])} value={m[0]} onChange={(key) => act.setView({ metric: key })} />}
        <div className="stats num">
          <div>
            <b>{points.length ? tidy(points.at(-1).v) : '–'}</b>
            <span className="dim sm">Latest, {m[2]}</span>
          </div>
          <div>
            <b>
              {change > 0 ? '+' : ''}
              {tidy(change)}
            </b>
            <span className="dim sm">Change</span>
          </div>
          <div>
            <b className="hit">{tidy(best)}</b>
            <span className="dim sm">Best ever</span>
          </div>
        </div>
        <Chart key={`${e.id} ${m[0]} ${view.range}`} points={points} unit={m[2]} label={`${e.name}, ${m[1]} by workout. The same numbers are in the table below.`} />
        <Segments style={{ marginTop: 12 }} options={RANGES} value={view.range} onChange={(range) => act.setView({ range })} />
        {m[0] === 'm' && (
          <p className="dim sm" style={{ marginTop: 10 }}>
            An estimate of the most you could lift once, from your best set (Epley formula).
          </p>
        )}
        {m[0] === 'v' && (
          <p className="dim sm" style={{ marginTop: 10 }}>
            Weight times reps, added up over every set.
          </p>
        )}
      </section>

      <h2 style={{ marginTop: 8 }}>{e.name} sessions</h2>
      <section className="card" style={{ paddingBlock: 6 }}>
        <table>
          <tbody>
            <tr>
              <th>Date</th>
              <th>{timed ? 'Sets' : 'Weight'}</th>
              <th>{timed ? 'Seconds' : 'Reps'}</th>
            </tr>
            {all
              .slice()
              .reverse()
              .slice(0, view.more ? undefined : 6)
              .map((p, k) => (
                <tr key={k}>
                  <td>{dateShort(p.t)}</td>
                  <td className="num">{timed ? p.it.sets.length : loadText(e, valueOf(p.it, 'w')) || 'Body'}</td>
                  <td className={`num ${hitAll(p.it) ? '' : 'dim'}`}>{p.it.sets.map((s) => s.done).join(' ')}</td>
                </tr>
              ))}
          </tbody>
        </table>
        {all.length > 6 && (
          <button type="button" className="btn wide" style={{ margin: '8px 0' }} onClick={() => act.setView({ more: !view.more })}>
            {view.more ? 'Show fewer' : `Show all ${all.length}`}
          </button>
        )}
      </section>

      <h2 style={{ marginTop: 8 }}>Personal records</h2>
      <section className="card" style={{ paddingBlock: 6 }}>
        {records.map((r) => (
          <button type="button" key={r.e.id} className="li" onClick={() => act.pickProgress(r.e.id, true)}>
            <span className="grow">
              {r.e.name}
              <br />
              <span className="dim sm">{dateLong(r.t)}</span>
            </span>
            <b className="hit num">
              {n2(r.v)} {r.unit}
            </b>
          </button>
        ))}
      </section>
    </div>
  )
}
