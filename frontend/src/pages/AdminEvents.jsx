import '@fontsource/bebas-neue'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import useApi from '../hooks/useApi'
import {
  endGoldenRush,
  getAdminEvents,
  getMembers,
  resetSlotRtps,
  setCrashEvents,
  setSlotRtps,
  setVipAllDay,
  startGoldenRush,
} from '../services/admin'
import { getCurrentUser } from '../utils/currentUser'
import { hasAtLeast } from '../utils/permissions'

// The Admin Event Page: events an admin switches on, and the games' numbers
// they can change from the traditional ones (backend/utils/adminEvents.js).
// Every change is live for every member as soon as it's saved.
//   Golden Rush       on until an admin ends it, telling nobody, everyone,
//                     one member at random and/or someone specific
//   VIP tickets       on sale all day
//   Kino Kasino       its RTPs, beside the traditional ones
//   Box Office Crash  its RTP, the daily rounds, and the half of a loss
//                     back in every round

const CARD = 'rounded-2xl border border-white/10 bg-white/5 p-5 backdrop-blur-sm sm:p-6'
const HEADING = "font-['Bebas_Neue'] text-3xl leading-none tracking-wide text-white"
const GOLD = 'cursor-pointer rounded-lg bg-brand-gold px-4 py-2 font-bold text-ink transition hover:brightness-110 disabled:cursor-default disabled:opacity-50'
const QUIET = 'cursor-pointer rounded-lg border border-white/20 bg-white/5 px-4 py-2 font-semibold text-white transition hover:border-brand-gold/60 hover:bg-white/10 disabled:cursor-default disabled:opacity-50'
const FIELD = 'w-full rounded-lg border border-white/15 bg-ink/70 px-3 py-2 text-white placeholder:text-white/30 focus:border-brand-gold focus:outline-none'

const clock = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Helsinki', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })

// An on/off switch. `label` names it for screen readers and beside it.
function Switch({ on, onChange, disabled, label, id }) {
  return (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!on)}
      className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full border transition disabled:cursor-default disabled:opacity-50 ${
        on ? 'border-brand-gold bg-brand-gold' : 'border-white/25 bg-white/10'
      }`}
    >
      <span className={`inline-block h-5 w-5 rounded-full shadow transition-transform ${on ? 'translate-x-6 bg-ink' : 'translate-x-1 bg-white'}`} />
    </button>
  )
}

function Pill({ on, children }) {
  return (
    <span
      className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${on ? 'border-brand-gold/60 bg-brand-gold/15 text-brand-gold' : 'border-white/15 bg-white/5 text-white/55'}`}
    >
      {children}
    </span>
  )
}

function Message({ message }) {
  if (!message) return null
  return <p className={`text-sm ${message.ok ? 'text-emerald-300' : 'text-red-300'}`}>{message.text}</p>
}

// Runs a change and takes the page's new state from the answer, with a
// message for the card it came from.
function useChange(setData) {
  const [busy, setBusy] = useState(null)
  const [message, setMessage] = useState({})
  const run = async (card, request, done) => {
    setBusy(card)
    setMessage((now) => ({ ...now, [card]: null }))
    try {
      setData(await request())
      if (done) setMessage((now) => ({ ...now, [card]: { ok: true, text: done } }))
      return true
    } catch (error) {
      setMessage((now) => ({ ...now, [card]: { ok: false, text: error.message } }))
      return false
    } finally {
      setBusy(null)
    }
  }
  return { busy, message, run }
}

// ---- Golden Rush ----

const NOTIFY = [
  { key: 'nobody', label: 'Notify Nobody' },
  { key: 'everyone', label: 'Notify Everyone' },
  { key: 'random', label: 'Notify One Person at Random' },
  { key: 'someone', label: 'Notify Someone Specific' },
]

// Ticking one: Nobody on its own, Everyone taking in the rest.
function ticked(current, key, on) {
  if (!on) return current.filter((choice) => choice !== key)
  if (key === 'nobody') return ['nobody']
  if (key === 'everyone') return ['everyone']
  return [...current.filter((choice) => choice !== 'nobody' && choice !== 'everyone'), key]
}

// Search for the member to tell, and pick one.
function MemberPicker({ picked, onPick, disabled }) {
  const [query, setQuery] = useState('')
  const [found, setFound] = useState({ members: [], loading: false, error: null })

  useEffect(() => {
    const text = query.trim()
    if (!text) return undefined
    let stale = false
    const timer = setTimeout(() => {
      setFound((now) => ({ ...now, loading: true, error: null }))
      getMembers(text)
        .then((page) => !stale && setFound({ members: page.members.slice(0, 8), loading: false, error: null }))
        .catch((failure) => !stale && setFound({ members: [], loading: false, error: failure.message }))
    }, 250)
    return () => {
      stale = true
      clearTimeout(timer)
    }
  }, [query])

  if (picked) {
    return (
      <p className="flex items-center gap-2 text-sm text-white">
        Telling <strong className="text-brand-gold">{picked.username}</strong>
        {!disabled && (
          <button type="button" onClick={() => onPick(null)} className="rounded-md px-2 py-0.5 text-white/60 hover:text-white" aria-label={`Pick someone other than ${picked.username}`}>
            Change
          </button>
        )}
      </p>
    )
  }
  const showing = query.trim() ? found.members : []
  return (
    <div className="flex flex-col gap-2">
      <label className="flex flex-col gap-1.5 text-sm text-white/70">
        Who to tell
        <input value={query} disabled={disabled} onChange={(event) => setQuery(event.target.value)} placeholder="Search for a username" className={FIELD} />
      </label>
      {found.error && <p className="text-sm text-red-300">{found.error}</p>}
      {showing.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {showing.map((member) => (
            <li key={member._id}>
              <button type="button" onClick={() => onPick(member)} className="rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-sm text-white hover:border-brand-gold/60">
                {member.username}
              </button>
            </li>
          ))}
        </ul>
      )}
      {query.trim() && !found.loading && showing.length === 0 && !found.error && <p className="text-sm text-white/50">Nobody by that name.</p>}
    </div>
  )
}

function GoldenRushCard({ rush, busy, message, run }) {
  const [notify, setNotify] = useState(['nobody'])
  const [someone, setSomeone] = useState(null)
  const on = rush.on
  const choices = on ? rush.notify : notify
  // What has to be done before it can start, if anything.
  const waiting = on ? null : notify.length === 0 ? 'Tick who to tell before turning it on.' : notify.includes('someone') && !someone ? 'Pick who to tell before turning it on.' : null

  const toggle = (next) =>
    next
      ? run('rush', () => startGoldenRush(notify, notify.includes('someone') ? someone._id : null), 'Golden Rush is on.')
      : run('rush', () => endGoldenRush(), 'Golden Rush is over.')

  return (
    <section aria-labelledby="events-rush" className={`${CARD} relative z-10 flex flex-col gap-4`}>
      <div className="flex flex-wrap items-center gap-3">
        <h2 id="events-rush" className={HEADING}>
          Golden <span className="text-brand-gold">Rush</span>
        </h2>
        <Pill on={on}>{on ? 'On now' : 'Off'}</Pill>
        <span className="ml-auto flex items-center gap-2 text-sm text-white/70">
          <label htmlFor="rush-switch">Golden Rush</label>
          <Switch id="rush-switch" on={on} disabled={busy || Boolean(waiting)} onChange={toggle} label="Golden Rush" />
        </span>
      </div>
      <p className="-mt-2 text-sm text-white/60">
        Box Office Scratch: while it&apos;s on, 1 card in 50 hides the Golden Ticket instead of 1 in 200, for each member&apos;s first 15 cards of each ticket
        a day. It stays on until you turn it off. The two Golden Rushes a day at random times still happen as usual.
      </p>
      {on && (
        <p className="text-sm text-white/80">
          On since <strong className="text-white">{rush.since ? clock.format(new Date(rush.since)) : '—'}</strong>
          {rush.by && <> by {rush.by}</>}.{' '}
          {rush.told === 0
            ? 'Nobody was told.'
            : `${rush.told.toLocaleString('en-US')} member${rush.told === 1 ? ' was' : 's were'} told${rush.someone ? `, ${rush.someone.username} among them` : ''}.`}
        </p>
      )}
      <fieldset className="flex flex-col gap-2" disabled={on || busy}>
        <legend className="mb-1 text-xs tracking-widest text-white/60 uppercase">{on ? 'Who was told' : 'Who to tell when it starts'}</legend>
        {NOTIFY.map((choice) => (
          <label key={choice.key} className="flex items-center gap-2 text-sm text-white">
            <input
              type="checkbox"
              checked={choices.includes(choice.key)}
              onChange={(event) => setNotify((now) => ticked(now, choice.key, event.target.checked))}
              className="h-4 w-4 accent-brand-gold"
            />
            {choice.label}
          </label>
        ))}
      </fieldset>
      {!on && notify.includes('someone') && <MemberPicker picked={someone} onPick={setSomeone} disabled={busy} />}
      {waiting && <p className="text-sm text-white/50">{waiting}</p>}
      <p className="text-xs text-white/45">
        Whoever&apos;s told gets a gold notice pinned to the top of their Notifications until it ends. One person at random is never the richest member.
      </p>
      <Message message={message} />
    </section>
  )
}

// ---- VIP tickets ----

function VipCard({ on, busy, message, run }) {
  return (
    <section aria-labelledby="events-vip" className={`${CARD} flex flex-col gap-3`}>
      <div className="flex flex-wrap items-center gap-3">
        <h2 id="events-vip" className={HEADING}>
          VIP <span className="text-brand-gold">tickets</span> all day
        </h2>
        <Pill on={on}>{on ? 'On sale all day' : 'Usual hours'}</Pill>
        <span className="ml-auto">
          <Switch
            on={on}
            disabled={busy}
            label="VIP tickets on sale all day"
            onChange={(next) => run('vip', () => setVipAllDay(next), next ? 'VIP tickets are on sale all day.' : 'VIP tickets are back to their hours.')}
          />
        </span>
      </div>
      <p className="text-sm text-white/60">
        Box Office Scratch&apos;s VIP tickets are on sale from 16:00 to midnight, Helsinki time. Turn this on to sell them at any hour until you turn it off.
        A page already open shows the change when it&apos;s next loaded.
      </p>
      <Message message={message} />
    </section>
  )
}

// ---- Kino Kasino ----

const SLOT_FIELDS = [
  { key: 'richestRtp', label: 'Richest active player', about: 'The top of the PP Leaderboard among active players.' },
  { key: 'poorestRtp', label: 'Poorest active player', about: 'The bottom of it. Everyone between is on a straight line by rank.' },
  { key: 'soloRtp', label: 'Only active player', about: 'When just one player is active.' },
  { key: 'inactiveRtp', label: 'Inactive players', about: 'No review in the last 30 days.' },
]

function RtpField({ id, label, about, value, onChange, traditional, changed, range, disabled }) {
  return (
    <label htmlFor={id} className="flex flex-col gap-1 rounded-xl border border-white/10 bg-white/[0.03] p-3">
      <span className="flex items-center gap-2 text-sm font-semibold text-white">
        {label}
        {changed && <span className="rounded-full bg-brand-gold/15 px-2 py-0.5 text-[11px] font-semibold text-brand-gold">Changed</span>}
      </span>
      <span className="text-xs text-white/50">{about}</span>
      <span className="mt-1 flex items-center gap-2">
        <input
          id={id}
          type="number"
          inputMode="numeric"
          min={range.min}
          max={range.max}
          step={1}
          value={value}
          disabled={disabled}
          onChange={(event) => onChange(event.target.value)}
          className="w-24 rounded-lg border border-white/15 bg-ink/70 px-3 py-1.5 text-right font-bold text-white tabular-nums focus:border-brand-gold focus:outline-none"
        />
        <span className="text-white/70">%</span>
        <span className="ml-auto text-xs text-white/45 tabular-nums">Traditional {traditional}%</span>
      </span>
    </label>
  )
}

// The traditional numbers, in a box, with the button that puts them back.
function TraditionalBox({ rows, onReset, disabled, changed }) {
  return (
    <div className="flex flex-col gap-3 rounded-xl border border-brand-gold/40 bg-brand-gold/[0.06] p-4">
      <h3 className="font-['Bebas_Neue'] text-2xl leading-none tracking-wide text-brand-gold">Traditional RTP</h3>
      <dl className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1 text-sm">
        {rows.map((row) => (
          <div key={row.label} className="contents">
            <dt className="text-white/70">{row.label}</dt>
            <dd className="text-right font-bold text-white tabular-nums">{row.value}</dd>
          </div>
        ))}
      </dl>
      <button type="button" onClick={onReset} disabled={disabled || !changed} className={QUIET}>
        Reset to Traditional
      </button>
      {!changed && <p className="-mt-1 text-center text-xs text-white/45">The RTP is the traditional one now.</p>}
    </div>
  )
}

const asText = (values) => Object.fromEntries(Object.entries(values).map(([key, value]) => [key, String(value)]))

function SlotsCard({ slots, busy, message, run }) {
  const [draft, setDraft] = useState(() => asText(slots.now))
  const anyChanged = Object.values(slots.changed).some(Boolean)
  const edited = SLOT_FIELDS.some((field) => Number(draft[field.key]) !== slots.now[field.key])

  const save = () =>
    run(
      'slots',
      async () => {
        const values = Object.fromEntries(SLOT_FIELDS.map((field) => [field.key, Number(draft[field.key])]))
        const next = await setSlotRtps(values)
        setDraft(asText(next.slots.now))
        return next
      },
      'Kino Kasino’s RTP is saved.'
    )
  const reset = () =>
    run(
      'slots',
      async () => {
        const next = await resetSlotRtps()
        setDraft(asText(next.slots.now))
        return next
      },
      'Kino Kasino is back to its traditional RTP.'
    )

  return (
    <section aria-labelledby="events-slots" className={`${CARD} flex flex-col gap-4`}>
      <div className="flex flex-wrap items-center gap-3">
        <h2 id="events-slots" className={HEADING}>
          Kino <span className="text-brand-gold">Kasino</span> RTP
        </h2>
        <Pill on={anyChanged}>{anyChanged ? 'Changed' : 'Traditional'}</Pill>
      </div>
      <p className="-mt-2 text-sm text-white/60">
        What each player gets back on average, from {slots.range.min}% to {slots.range.max}%. Payouts never change, only how often each symbol lands.
        Active means a review in the last {slots.activeDays} days. The slot happy hour and the slot boost still run on top, as usual.
      </p>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_16rem]">
        <div className="flex flex-col gap-3">
          <div className="grid gap-2 sm:grid-cols-2">
            {SLOT_FIELDS.map((field) => (
              <RtpField
                key={field.key}
                id={`slot-${field.key}`}
                label={field.label}
                about={field.about}
                value={draft[field.key]}
                onChange={(value) => setDraft((now) => ({ ...now, [field.key]: value }))}
                traditional={slots.traditional[field.key]}
                changed={slots.changed[field.key]}
                range={slots.range}
                disabled={busy}
              />
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={save} disabled={busy || !edited} className={GOLD}>
              Save RTP
            </button>
            {edited && (
              <button type="button" onClick={() => setDraft(asText(slots.now))} disabled={busy} className={QUIET}>
                Undo edits
              </button>
            )}
          </div>
        </div>
        <TraditionalBox rows={SLOT_FIELDS.map((field) => ({ label: field.label, value: `${slots.traditional[field.key]}%` }))} onReset={reset} disabled={busy} changed={anyChanged} />
      </div>
      <Message message={message} />
    </section>
  )
}

// ---- Box Office Crash ----

function CrashCard({ crash, busy, message, run }) {
  const [draft, setDraft] = useState(String(crash.rtp))
  const edited = Number(draft) !== crash.rtp
  const above = Number(draft) > 100

  const saveRtp = () =>
    run(
      'crash',
      async () => {
        const next = await setCrashEvents({ rtp: Number(draft) })
        setDraft(String(next.crash.rtp))
        return next
      },
      'Box Office Crash’s RTP is saved.'
    )
  const reset = () =>
    run(
      'crash',
      async () => {
        const next = await setCrashEvents({ rtp: null })
        setDraft(String(next.crash.rtp))
        return next
      },
      'Box Office Crash is back to its traditional RTP.'
    )

  const [alone, ...rest] = crash.roundsPerDay
  return (
    <section aria-labelledby="events-crash" className={`${CARD} flex flex-col gap-4`}>
      <div className="flex flex-wrap items-center gap-3">
        <h2 id="events-crash" className={HEADING}>
          Box Office <span className="text-brand-gold">Crash</span>
        </h2>
        <Pill on={crash.changed || !crash.dailyLimits || crash.protectAll}>{crash.changed || !crash.dailyLimits || crash.protectAll ? 'Changed' : 'Traditional'}</Pill>
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_16rem]">
        <div className="flex flex-col gap-3">
          <RtpField
            id="crash-rtp"
            label="RTP"
            about={`Where every round starts: ${(Number(draft) / 100 || 0).toFixed(2)}x. The multiplier is a fair random walk from there, so whatever players do, they get this back on average.`}
            value={draft}
            onChange={setDraft}
            traditional={crash.traditional}
            changed={crash.changed}
            range={crash.range}
            disabled={busy}
          />
          {above && <p className="text-sm text-amber-200">Above 100%, every round starts above 1x: cashing out straight away always wins.</p>}
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={saveRtp} disabled={busy || !edited} className={GOLD}>
              Save RTP
            </button>
            {edited && (
              <button type="button" onClick={() => setDraft(String(crash.rtp))} disabled={busy} className={QUIET}>
                Undo edit
              </button>
            )}
          </div>
        </div>
        <TraditionalBox rows={[{ label: 'RTP (rounds start at 0.99x)', value: `${crash.traditional}%` }]} onReset={reset} disabled={busy} changed={crash.changed} />
      </div>

      <div className="flex flex-col gap-3 border-t border-white/10 pt-4">
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <p className="font-semibold text-white">Daily limits</p>
            <p className="text-sm text-white/60">
              On: {alone} rounds a day alone, and more in bigger rooms, up to {rest.at(-1)} with {crash.protectedPlayers} or more players. Off: as many rounds as
              anyone likes, until you turn it back on.
            </p>
          </div>
          <Switch
            on={crash.dailyLimits}
            disabled={busy}
            label="Box Office Crash daily limits"
            onChange={(next) => run('crash', () => setCrashEvents({ dailyLimits: next }), next ? 'Daily limits are back on.' : 'Daily limits are off.')}
          />
        </div>
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <p className="font-semibold text-white">50% loss protection in every round</p>
            <p className="text-sm text-white/60">
              Usually only rounds of {crash.protectedPlayers} or more players give half of every loss back. On: every round does, alone or with fewer than{' '}
              {crash.protectedPlayers} (Lord Gang Orca&apos;s all-in round excepted). Off by default.
            </p>
          </div>
          <Switch
            on={crash.protectAll}
            disabled={busy}
            label="50% loss protection in every round"
            onChange={(next) => run('crash', () => setCrashEvents({ protectAll: next }), next ? 'Every round gets half of every loss back.' : `Only rounds of ${crash.protectedPlayers} or more are protected again.`)}
          />
        </div>
      </div>
      <Message message={message} />
    </section>
  )
}

export default function AdminEvents() {
  const admin = hasAtLeast(getCurrentUser(), 'admin')
  const { data, error, setData } = useApi(() => getAdminEvents(), [], { enabled: admin })
  const { busy, message, run } = useChange(setData)

  if (!admin) {
    return <section className="mx-auto w-full max-w-3xl px-4 py-12 text-center text-white/70">This page is for admins only.</section>
  }

  return (
    <section className="mx-auto flex w-full max-w-4xl flex-col gap-6 px-4 py-8 text-white sm:py-12">
      <header>
        <Link to="/admin" className="text-sm text-white/60 hover:text-white">
          ← Admin panel
        </Link>
        <h1 className="mt-3 font-['Bebas_Neue'] text-5xl leading-none tracking-wide">
          Admin <span className="text-brand-gold">Event</span> Page
        </h1>
        <p className="mt-2 text-white/60">
          Switch on events, and change the games&apos; numbers from the traditional ones. Every change is live for every member as soon as it&apos;s saved,
          and stays until an admin changes it back.
        </p>
      </header>

      {error ? (
        <p className={`${CARD} text-red-300`}>{error.message}</p>
      ) : !data ? (
        <p className={`${CARD} text-white/60`}>Loading…</p>
      ) : (
        <>
          <GoldenRushCard rush={data.goldenRush} busy={busy === 'rush'} message={message.rush} run={run} />
          <VipCard on={data.vipAllDay} busy={busy === 'vip'} message={message.vip} run={run} />
          <SlotsCard slots={data.slots} busy={busy === 'slots'} message={message.slots} run={run} />
          <CrashCard crash={data.crash} busy={busy === 'crash'} message={message.crash} run={run} />
        </>
      )}
    </section>
  )
}
