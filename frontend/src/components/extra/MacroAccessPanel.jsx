import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import MemberAvatar from '../profile/MemberAvatar'
import { getMacroPeople, inviteToMacro, removeMacroAccess, searchMacroMembers } from '../../services/macro'

// Users & Invite, on the Extra page (pages/Extra.jsx), only for admins: who
// can use Macro Log Kaverit, inviting members to it (they get a
// notification to accept), and taking access away again
// (backend/utils/macro.js).

const SEARCH_AFTER_MS = 250
const BUTTON = 'inline-flex min-h-11 shrink-0 items-center justify-center rounded-full px-4 text-sm font-semibold transition disabled:opacity-50'

const STATUS = {
  admin: () => 'Admin, can always use it',
  member: (person) => (person.started ? 'Using it' : 'Invited, hasn’t started yet'),
  invited: () => 'Invited, hasn’t answered yet',
  declined: () => 'Declined the invitation, can still accept',
}

function Person({ person, children }) {
  return (
    <li className="flex items-center gap-3 border-t border-white/10 py-3 first:border-t-0">
      <Link to={`/users/${person._id}`} className="shrink-0" aria-hidden="true" tabIndex={-1}>
        <MemberAvatar user={person} size="sm" />
      </Link>
      <div className="min-w-0 flex-1">
        <Link to={`/users/${person._id}`} className="block truncate font-semibold text-white hover:text-brand-gold">
          {person.username}
        </Link>
        <p className="text-sm text-white/60">{STATUS[person.status]?.(person) ?? (person.declined ? 'Declined before' : 'Member')}</p>
      </div>
      {children}
    </li>
  )
}

export default function MacroAccessPanel({ onClose }) {
  const ref = useRef(null)
  const [people, setPeople] = useState(null)
  const [error, setError] = useState(null)
  const [query, setQuery] = useState('')
  const [found, setFound] = useState({ q: '', users: [] })
  const [busy, setBusy] = useState(null)
  const [confirm, setConfirm] = useState(null)

  useEffect(() => {
    const dialog = ref.current
    if (!dialog.open) dialog.showModal()
    return () => {
      if (dialog.open) dialog.close()
    }
  }, [])

  const load = async () => {
    try {
      const { people: list } = await getMacroPeople()
      setPeople(list)
    } catch (err) {
      setError(err.message)
    }
  }

  useEffect(() => {
    let stopped = false
    getMacroPeople()
      .then(({ people: list }) => !stopped && setPeople(list))
      .catch((err) => !stopped && setError(err.message))
    return () => {
      stopped = true
    }
  }, [])

  // Members to invite, as the name is typed.
  const q = query.trim()
  useEffect(() => {
    if (!q) return
    let stopped = false
    const timer = setTimeout(() => {
      searchMacroMembers(q)
        .then(({ users }) => !stopped && setFound({ q, users }))
        .catch((err) => !stopped && setError(err.message))
    }, SEARCH_AFTER_MS)
    return () => {
      stopped = true
      clearTimeout(timer)
    }
  }, [q])

  const invite = async (person) => {
    setBusy(person._id)
    setError(null)
    try {
      await inviteToMacro(person._id)
      setFound((f) => ({ ...f, users: f.users.filter((u) => u._id !== person._id) }))
      await load()
    } catch (err) {
      setError(err.message)
    }
    setBusy(null)
  }

  const remove = async (person) => {
    setBusy(person._id)
    setError(null)
    try {
      await removeMacroAccess(person._id)
      setConfirm(null)
      await load()
    } catch (err) {
      setError(err.message)
    }
    setBusy(null)
  }

  const results = q && found.q === q ? found.users : []

  return (
    <dialog
      ref={ref}
      aria-label="Macro Log Kaverit: Users & Invite"
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      onClick={(event) => {
        if (event.target === ref.current) onClose()
      }}
      className="m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-xl overflow-auto rounded-2xl border border-white/10 bg-[#140c1f] p-0 text-white shadow-2xl backdrop:bg-black/70"
    >
      <div className="space-y-5 p-5 sm:p-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="font-['Bebas_Neue'] text-3xl leading-none tracking-wide">
              Users <span className="text-brand-gold">&amp; Invite</span>
            </h2>
            <p className="mt-1 text-sm text-white/60">Macro Log Kaverit. Only admins see this: nobody else can find or open the app.</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="-mt-1 -mr-2 flex size-11 shrink-0 items-center justify-center rounded-full text-white/70 hover:text-white"
            aria-label="Close"
          >
            <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        </div>

        <section>
          <label htmlFor="macro-invite" className="mb-2 block text-sm font-semibold text-white/80">
            Invite a member
          </label>
          <input
            id="macro-invite"
            type="search"
            autoComplete="off"
            placeholder="Search members by name"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            className="min-h-12 w-full rounded-xl border border-white/15 bg-black/40 px-4 text-white placeholder:text-white/40 focus:border-brand-gold/70 focus:outline-none"
          />
          <p className="mt-2 text-sm text-white/50">They get a notification. Accepting turns Kino Kaverit Extra on for them and opens the app to them.</p>
          {q && found.q === q && (
            <ul className="mt-2">
              {results.length ? (
                results.map((person) => (
                  <Person key={person._id} person={{ ...person, status: null }}>
                    <button type="button" onClick={() => invite(person)} disabled={busy === person._id} className={`${BUTTON} bg-brand-gold text-[#1a1300] hover:bg-white`}>
                      {person.declined ? 'Invite again' : 'Invite'}
                    </button>
                  </Person>
                ))
              ) : (
                <li className="py-3 text-sm text-white/60">Nobody by that name who isn’t already in or invited.</li>
              )}
            </ul>
          )}
        </section>

        {error && (
          <p className="text-sm text-red-300" role="alert">
            {error}
          </p>
        )}

        <section>
          <h3 className="mb-1 text-sm font-semibold text-white/80">Who can use it</h3>
          {people == null ? (
            <p className="py-3 text-sm text-white/60">Loading…</p>
          ) : (
            <ul>
              {people.map((person) => (
                <Person key={person._id} person={person}>
                  {person.status !== 'admin' &&
                    (confirm === person._id ? (
                      <span className="flex shrink-0 gap-2">
                        <button type="button" onClick={() => setConfirm(null)} className={`${BUTTON} border border-white/20 text-white hover:border-white/50`}>
                          Keep
                        </button>
                        <button type="button" onClick={() => remove(person)} disabled={busy === person._id} className={`${BUTTON} bg-brand-red text-white hover:bg-[#a51f33]`}>
                          {person.status === 'member' ? 'Remove' : 'Call off'}
                        </button>
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirm(person._id)}
                        className={`${BUTTON} border border-white/20 text-white hover:border-brand-red/70`}
                        aria-label={person.status === 'member' ? `Remove ${person.username}` : `Call off ${person.username}'s invitation`}
                      >
                        {person.status === 'member' ? 'Remove' : 'Call off invite'}
                      </button>
                    ))}
                </Person>
              ))}
            </ul>
          )}
          <p className="mt-2 text-sm text-white/50">Removing someone keeps their log, for them to download or delete. Nobody else sees what anyone logs, admins included.</p>
        </section>
      </div>
    </dialog>
  )
}
