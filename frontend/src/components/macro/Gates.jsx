import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Check, Icon } from './MacroParts'

// What Macro Log Kaverit shows instead of the app (pages/MacroLogKaverit.jsx):
// an invitation to answer, access that was taken away, Kino Kaverit Extra
// being off, and what's saved, to agree to before the first visit. Anyone
// else gets the site's Page not found.

export function InvitedGate({ invite, gate, onAccept, onDecline }) {
  const by = invite?.by?.username
  return (
    <div className="bye">
      <h1>You&apos;re invited</h1>
      <p className="dim">
        {by ? `${by} invited you` : 'You were invited'} to Macro Log Kaverit, a food diary in Kino Kaverit Extra: log what you eat, see calories, carbs, fat and protein against a
        goal of your own, and chart your weight if you like. Only admins and the members they invite can use it.
      </p>
      <p className="dim sm">Accepting turns Kino Kaverit Extra on for you. You can turn it off again in Edit profile.</p>
      {invite?.status === 'declined' && <p className="sm hi">You declined this invitation. You can still accept it.</p>}
      {gate.error && <p className="err sm">{gate.error}</p>}
      <button type="button" className="btn red" onClick={onAccept} disabled={gate.busy}>
        Accept
      </button>
      {invite?.status !== 'declined' && (
        <button type="button" className="btn" onClick={onDecline} disabled={gate.busy}>
          Decline
        </button>
      )}
    </div>
  )
}

export function RemovedGate({ act }) {
  return (
    <div className="bye">
      <h1>You don&apos;t have access any more</h1>
      <p className="dim">Your log is still saved. You can take a copy with you, or delete it.</p>
      <button type="button" className="btn" onClick={act.exportData}>
        <Icon name="dl" />
        Download my data
      </button>
      <button type="button" className="btn bad" onClick={act.deleteAsk}>
        Delete my data
      </button>
    </div>
  )
}

export function ExtraGate({ gate, onTurnOn }) {
  return (
    <div className="bye">
      <h1>Macro Log Kaverit</h1>
      <p className="dim">
        Macro Log Kaverit is part of Kino Kaverit Extra, the extras for members that aren&apos;t about the films or the games. Turn Extra on to use it. You can turn it off again in
        Edit profile.
      </p>
      {gate.error && <p className="err sm">{gate.error}</p>}
      <button type="button" className="btn red" onClick={onTurnOn} disabled={gate.busy}>
        Turn on Kino Kaverit Extra
      </button>
      <Link to="/account" className="btn">
        Edit profile
      </Link>
    </div>
  )
}

export function AgreeGate({ onAgree }) {
  const [ticks, setTicks] = useState({ age: false, ok: false })
  return (
    <div className="stack">
      <h1>Before you start</h1>
      <section className="card stack">
        <div>
          <h3>What&apos;s saved</h3>
          <p className="dim">The food you log, your goal, and your weight if you enter it. If you want a goal worked out for you, also your age, height and sex.</p>
        </div>
        <div>
          <h3>Who can see it</h3>
          <p className="dim">
            In the app, only you. The foods, meals and recipes you make stay private unless you tick &quot;Share publicly&quot; on them. Whoever runs the site&apos;s database could
            technically look at what&apos;s stored.
          </p>
        </div>
        <div>
          <h3>If you change your mind</h3>
          <p className="dim">Download or delete everything at any time in Settings.</p>
        </div>
      </section>
      <p className="dim sm">Counting calories isn&apos;t good for everyone. If your relationship with food is or has been difficult, it&apos;s completely fine to skip this one.</p>
      <div>
        <Check on={ticks.age} onChange={(age) => setTicks((t) => ({ ...t, age }))} title="I'm 18 or older" />
        <Check on={ticks.ok} onChange={(ok) => setTicks((t) => ({ ...t, ok }))} title="I agree to Macro Log Kaverit saving this about me" />
      </div>
      <button type="button" className="btn red" onClick={onAgree} disabled={!ticks.age || !ticks.ok}>
        Start
      </button>
    </div>
  )
}
