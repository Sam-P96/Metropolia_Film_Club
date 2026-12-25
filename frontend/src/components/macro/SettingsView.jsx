import { Link } from 'react-router-dom'
import { THEMES, themeOf } from '../../../../shared/macro/log.js'
import { K, goalGrams, goalOf, today } from '../../utils/macro/logic'
import { Icon, Seg } from './MacroParts'

// Settings (pages/MacroLogKaverit.jsx): their daily goal, the look, the
// buzz, and their data. Admins also get the way to who can use it.
export default function SettingsView({ log, act, access }) {
  const g = goalOf(log.goals, today())
  const grams = g && goalGrams(g)
  const theme = themeOf(log)

  return (
    <div className="stack">
      <h1>Settings</h1>

      <section className="card stack">
        <h2>Daily goal</h2>
        {g ? (
          <>
            <div className="kc md num">
              <strong>{K(g.k)}</strong>
              <span className="dim">kcal</span>
            </div>
            <p className="dim num" style={{ marginTop: -8 }}>
              {Math.round(grams.c)} g carbs, {Math.round(grams.f)} g fat, {Math.round(grams.p)} g protein
            </p>
          </>
        ) : (
          <p className="dim">No goal set. You can log food without one.</p>
        )}
        <button type="button" className="btn red" onClick={act.goal}>
          {g ? 'Change goal' : 'Set a goal'}
        </button>
        {g && <p className="dim sm">A new goal counts from today. Earlier days keep the one they had.</p>}
      </section>

      <section className="card stack">
        <h2>Theme</h2>
        <div className="themes" role="group" aria-label="Theme">
          {THEMES.map(([key, name]) => (
            <button type="button" key={key} className="theme" data-theme={key} aria-pressed={theme === key} onClick={() => act.theme(key)}>
              <span className="sw" aria-hidden="true">
                <i />
                <i />
              </span>
              <span className="grow">{name}</span>
              {theme === key && <Icon name="tick" />}
            </button>
          ))}
        </div>
      </section>

      <section className="card stack">
        <div>
          <h2>Haptic feedback</h2>
          <p className="dim sm">A light buzz as you tap, on phones that can.</p>
        </div>
        <Seg
          label="Haptic feedback"
          options={[
            ['on', 'On'],
            ['off', 'Off'],
          ]}
          value={log.haptics === false ? 'off' : 'on'}
          onChange={(value) => act.haptics(value === 'on')}
        />
      </section>

      {access === 'admin' && (
        <section className="card stack">
          <div>
            <h2>Who can use this</h2>
            <p className="dim sm">Only admins see this. Nobody else can find or open the app.</p>
          </div>
          <Link to="/extra?users=1" className="btn">
            Users &amp; Invite
          </Link>
        </section>
      )}

      <section className="card stack">
        <h2>Your data</h2>
        <p className="dim">Your diary, weight and goal are never shared. Admins can&apos;t see them in the app either.</p>
        <button type="button" className="btn" onClick={act.exportData}>
          <Icon name="dl" />
          Download my data
        </button>
        <button type="button" className="btn bad" onClick={act.deleteAsk}>
          Delete my data
        </button>
      </section>
    </div>
  )
}
