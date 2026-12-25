import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import MacroAccessPanel from '../components/extra/MacroAccessPanel'
import useCurrentUser from '../hooks/useCurrentUser'
import { updateMe } from '../services/users'
import { updateCurrentUser } from '../utils/currentUser'

// Kino Kaverit Extra, behind "Extra" in the nav for members who turned it on
// in Edit profile: bonus apps for members that aren't about the films or the
// games. Gym Kaverit is the first. Macro Log Kaverit is only for admins and
// the members they invite: only they see its card, and admins get Users &
// Invite (?users opens it) to say who can use it.

const CARD =
  'group flex h-full flex-col gap-4 rounded-2xl border border-white/10 bg-plum/40 p-6 shadow-xl shadow-black/40 backdrop-blur-md transition-colors hover:border-brand-gold/60'

function Dumbbell() {
  return (
    <span className="flex size-12 items-center justify-center rounded-xl bg-[#C7253E] text-white" aria-hidden="true">
      <svg viewBox="0 0 24 24" className="size-7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
        <path d="M6.5 6.5v11M17.5 6.5v11M3.5 9v6M20.5 9v6M6.5 12h11" />
      </svg>
    </span>
  )
}

function Plate() {
  return (
    <span className="flex size-12 items-center justify-center rounded-xl bg-brand-gold text-[#1a1300]" aria-hidden="true">
      <svg viewBox="0 0 24 24" className="size-7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="13" cy="12" r="6.5" />
        <circle cx="13" cy="12" r="3" />
        <path d="M3 3.5v6a1.5 1.5 0 0 0 3 0v-6M4.5 3.5v17" />
      </svg>
    </span>
  )
}

const MACRO = {
  key: 'macro',
  to: '/extra/macro-log-kaverit',
  logo: <Plate />,
  title: (
    <>
      Macro Log <span className="text-brand-gold">Kaverit</span>
    </>
  ),
  blurb: 'Your food diary. Log what you eat against a goal of calories, carbs, fat and protein, save your own foods, meals and recipes, and chart your weight. Invite only.',
  cta: 'Open Macro Log Kaverit',
}

const APPS = [
  {
    key: 'gym',
    to: '/extra/gym-kaverit',
    logo: <Dumbbell />,
    title: (
      <>
        Gym <span className="text-brand-gold">Kaverit</span>
      </>
    ),
    blurb:
      'Your workout log. Tap each set as it’s done and the rest timer starts. Weights go up when you hit every rep, Progress charts each exercise, and friends can share their plans.',
    cta: 'Open Gym Kaverit',
  },
]

export default function Extra() {
  const user = useCurrentUser()
  const [state, setState] = useState({ busy: false, error: null })
  const [params, setParams] = useSearchParams()
  const admin = user?.role === 'admin'
  const macro = admin ? 'admin' : user?.macro
  const apps = macro === 'admin' || macro === 'member' ? [...APPS, MACRO] : APPS
  const showUsers = admin && params.has('users')
  const setUsers = (open) =>
    setParams(
      (current) => {
        const next = new URLSearchParams(current)
        if (open) next.set('users', '1')
        else next.delete('users')
        return next
      },
      { replace: true }
    )

  const turnOn = async () => {
    setState({ busy: true, error: null })
    try {
      const saved = await updateMe({ extra: true })
      updateCurrentUser({ extra: saved.extra })
      setState({ busy: false, error: null })
    } catch (error) {
      setState({ busy: false, error: error.message })
    }
  }

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-8 sm:py-12">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-3xl font-bold text-white">
          Kino Kaverit <span className="text-brand-gold">Extra</span>
        </h1>
        {admin && (
          <button
            type="button"
            onClick={() => setUsers(true)}
            className="inline-flex min-h-11 items-center gap-2 rounded-full border border-white/20 px-4 font-semibold text-white transition-colors hover:border-brand-gold/60"
          >
            <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <circle cx="9" cy="8" r="3.5" />
              <path d="M2.5 20a6.5 6.5 0 0 1 13 0M19 8v6M16 11h6" />
            </svg>
            Users &amp; Invite
          </button>
        )}
      </div>
      <p className="mt-2 max-w-2xl text-white/60">
        Extra apps for Kino Kaverit members, not about the films or the games. You can turn Extra off in Edit profile, and the Extra tab goes with it.
      </p>

      {macro === 'invited' && (
        <Link
          to="/extra/macro-log-kaverit"
          className="mt-8 flex max-w-xl items-center gap-4 rounded-2xl border border-brand-gold/50 bg-plum/40 p-5 transition-colors hover:border-brand-gold"
        >
          <Plate />
          <span className="min-w-0">
            <span className="block font-semibold text-white">You&apos;re invited to Macro Log Kaverit</span>
            <span className="block text-sm text-white/60">A food diary, invite only. Open it to accept or decline.</span>
          </span>
        </Link>
      )}

      {user?.extra ? (
        <ul className="mt-8 grid auto-rows-fr gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {apps.map((app) => (
            <li key={app.key}>
              <Link to={app.to} className={CARD}>
                {app.logo}
                <h2 className="font-['Bebas_Neue'] text-3xl leading-none tracking-wide text-white">{app.title}</h2>
                <p className="text-white/70">{app.blurb}</p>
                <span className="mt-auto font-semibold text-brand-gold transition-colors group-hover:text-white">{app.cta} →</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <div className="mt-8 max-w-xl rounded-2xl border border-white/10 bg-plum/40 p-6">
          <p className="text-white/80">Kino Kaverit Extra is off for you. Turn it on to get the Extra tab and its apps.</p>
          {state.error && <p className="mt-3 text-sm text-red-300">{state.error}</p>}
          <div className="mt-4 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={turnOn}
              disabled={state.busy}
              className="rounded-lg bg-brand-gold px-4 py-2 font-semibold text-black transition-opacity hover:opacity-90 disabled:opacity-60"
            >
              {state.busy ? 'Turning on…' : 'Turn on Kino Kaverit Extra'}
            </button>
            <Link to="/account" className="rounded-lg border border-white/20 px-4 py-2 font-semibold text-white transition-colors hover:border-brand-gold/60">
              Edit profile
            </Link>
          </div>
        </div>
      )}

      {showUsers && <MacroAccessPanel onClose={() => setUsers(false)} />}
    </div>
  )
}
