import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import MemberAvatar from '../profile/MemberAvatar'
import { acceptMacroInvite, declineMacroInvite } from '../../services/macro'
import { updateCurrentUser } from '../../utils/currentUser'
import { timeAgo } from '../../utils/timeAgo'

// Macro Log Kaverit's notifications (backend/utils/macro.js): an admin
// invited you (macroInvite; `item.macro.status`: invited, declined or
// member), or a member accepted the invitation you sent (macroJoined).
// Accepting turns Kino Kaverit Extra on for you and opens the app;
// declining keeps the invitation, to accept later.

const BUTTON = 'inline-flex min-h-11 items-center rounded-xl bg-brand-gold px-4 font-bold text-[#1a1300] transition hover:bg-white disabled:opacity-50'
const QUIET =
  'inline-flex min-h-11 items-center rounded-xl border border-white/25 px-4 font-semibold text-white transition hover:border-brand-gold/60 hover:text-brand-gold disabled:opacity-50'
const APP = '/extra/macro-log-kaverit'

function Plate() {
  return (
    <span className="flex size-6 items-center justify-center rounded-md bg-brand-gold text-[#1a1300]" aria-hidden="true">
      <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="13" cy="12" r="6.5" />
        <path d="M3 3.5v6a1.5 1.5 0 0 0 3 0v-6M4.5 3.5v17" />
      </svg>
    </span>
  )
}

export default function MacroInviteNotice({ item }) {
  const navigate = useNavigate()
  const member = item.actors[0]
  const [status, setStatus] = useState(item.macro?.status)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  const answer = async (accept) => {
    setBusy(true)
    setError(null)
    try {
      const saved = accept ? await acceptMacroInvite() : await declineMacroInvite()
      updateCurrentUser({ extra: saved.extra, macro: saved.macro })
      if (accept) navigate(APP)
      else setStatus('declined')
    } catch (e) {
      // Answered somewhere else already: open it and see.
      if (e.data?.code === 'ANSWERED') setStatus('member')
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  const name = member ? (
    <Link to={`/users/${member._id}`} className="font-semibold hover:text-brand-gold">
      {member.username}
    </Link>
  ) : (
    'A member'
  )

  return (
    <article className="relative overflow-hidden rounded-2xl border-2 border-brand-gold/50 bg-[linear-gradient(150deg,#2a1d06_0%,#1a1024_55%,#14151d_100%)] p-5 shadow-xl shadow-black/40 sm:p-6">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Plate />
        <h2 className="font-['Bebas_Neue'] text-xl tracking-[0.15em] text-brand-gold">Kino Kaverit Extra: Macro Log Kaverit</h2>
        <span className="text-xs text-white/50">{timeAgo(item.at)}</span>
      </div>
      <div className="flex items-start gap-4">
        {member && (
          <Link to={`/users/${member._id}`} className="shrink-0" aria-hidden="true" tabIndex={-1}>
            <MemberAvatar user={member} size="lg" />
          </Link>
        )}
        <div className="min-w-0 flex-1">
          {item.type === 'macroInvite' ? (
            <>
              <p className="text-lg text-white">
                {name} invited you to Macro Log Kaverit, a food diary for logging what you eat against a goal of calories, carbs, fat and protein. It&apos;s invite only.
              </p>
              {status !== 'member' && <p className="mt-1 text-sm text-white/60">Accepting turns Kino Kaverit Extra on for you.</p>}
              {error && <p className="mt-2 text-sm text-red-300">{error}</p>}
              {status === 'member' ? (
                <Link to={APP} className={`${BUTTON} mt-3`}>
                  Open Macro Log Kaverit
                </Link>
              ) : (
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <button type="button" onClick={() => answer(true)} disabled={busy} className={BUTTON}>
                    Accept
                  </button>
                  {status === 'declined' ? (
                    <span className="text-sm text-white/60">You declined. You can still accept.</span>
                  ) : (
                    <button type="button" onClick={() => answer(false)} disabled={busy} className={QUIET}>
                      Decline
                    </button>
                  )}
                </div>
              )}
            </>
          ) : (
            <p className="text-lg text-white">{name} accepted your invitation to Macro Log Kaverit.</p>
          )}
        </div>
      </div>
    </article>
  )
}
