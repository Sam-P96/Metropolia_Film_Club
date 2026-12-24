import { dateLong, loadText } from '../../utils/gym/logic'

// Gym Kaverit's History tab: every finished workout, newest first, by month.
// Tapping one opens it to fix or delete.

export default function HistoryView({ log, act }) {
  const sessions = [...log.history].sort((a, b) => b.start - a.start)
  const months = []
  for (const s of sessions) {
    const month = new Date(s.start).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })
    if (months.at(-1)?.month !== month) months.push({ month, sessions: [] })
    months.at(-1).sessions.push(s)
  }

  return (
    <div className="stack">
      <h1>History</h1>
      {sessions.length ? (
        <p className="dim sm">Tap a workout to fix or delete it. Changing a weight today never rewrites these.</p>
      ) : (
        <p className="dim">Finished workouts are kept here.</p>
      )}
      {months.map(({ month, sessions: list }) => (
        <section key={month} className="stack">
          <h2 style={{ marginTop: 8 }}>{month}</h2>
          {list.map((s) => (
            <button type="button" key={s.id} className="card" style={{ textAlign: 'left', display: 'block', width: '100%' }} onClick={() => act.editHistory(s.id)}>
              <span className="row sp">
                <b style={{ color: '#fff', fontSize: 17 }}>{s.name}</b>
                <span className="dim sm">{dateLong(s.start)}</span>
              </span>
              {s.items.map((i, k) => (
                <span key={k} className="row sp sm">
                  <span>{i.name}</span>
                  <span className="num dim">
                    {loadText(i, Math.max(...i.sets.map((x) => x.w)))} {i.sets.map((x) => x.done).join(' ')}
                    {i.type === 'timed' ? ' s' : ''}
                  </span>
                </span>
              ))}
            </button>
          ))}
        </section>
      ))}
    </div>
  )
}
