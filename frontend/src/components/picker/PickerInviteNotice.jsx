import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import MemberAvatar from '../profile/MemberAvatar'
import { Mini, PickerLogo } from './PickerParts'
import { answerFriendRanking } from '../../services/picker'
import { timeAgo } from '../../utils/timeAgo'

// A Rank With Friends invitation (backend/utils/notify.js
// notePickerInvite): a member made a ranking and asked you to rank it with
// them. `item.group`: { _id, title, films, posters, players, status
// (yours: invited, joined or declined), finished }. Accepting opens the
// ranking's page; declining keeps the notification, with a way back in.

const BUTTON = 'inline-flex min-h-11 items-center rounded-xl bg-brand-gold px-4 font-bold text-[#1a1300] transition hover:bg-white disabled:opacity-50'
const QUIET = 'inline-flex min-h-11 items-center rounded-xl border border-white/25 px-4 font-semibold text-white transition hover:border-brand-gold/60 hover:text-brand-gold disabled:opacity-50'

export default function PickerInviteNotice({ item }) {
  const navigate = useNavigate()
  const owner = item.actors[0]
  const group = item.group
  const page = `/games/favourite-film-picker/friends/${group._id}`
  const [status, setStatus] = useState(group.status)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  const answer = async (accept) => {
    setBusy(true)
    setError(null)
    try {
      await answerFriendRanking(group._id, accept)
      if (accept) navigate(page)
      else setStatus('declined')
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <article className="relative overflow-hidden rounded-2xl border-2 border-brand-gold/50 bg-[linear-gradient(150deg,#3a0f1c_0%,#1a1024_50%,#0f1f45_100%)] p-5 shadow-xl shadow-black/40 sm:p-6">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <PickerLogo size={22} />
        <h2 className="font-['Bebas_Neue'] text-xl tracking-[0.15em] text-brand-gold">Favourite Film Picker: Rank With Friends</h2>
        <span className="text-xs text-white/50">{timeAgo(item.at)}</span>
      </div>
      <div className="flex items-start gap-4">
        {owner && (
          <Link to={`/users/${owner._id}`} className="shrink-0" aria-hidden="true" tabIndex={-1}>
            <MemberAvatar user={owner} size="lg" />
          </Link>
        )}
        <div className="min-w-0 flex-1">
          <p className="text-lg text-white">
            {owner ? (
              <Link to={`/users/${owner._id}`} className="font-semibold hover:text-brand-gold">
                {owner.username}
              </Link>
            ) : (
              'A member'
            )}{' '}
            invited you to rank <span className="font-semibold text-brand-gold">{group.title}</span>: {group.films} films, {group.players}{' '}
            {group.players === 1 ? 'player' : 'players'}.
          </p>

          <div className="mt-3 flex gap-2" aria-hidden="true">
            {group.posters.map((film) => (
              <Mini key={film.tmdbId} film={film} className="w-12 sm:w-14" />
            ))}
            {group.films > group.posters.length && (
              <span className="grid aspect-[2/3] w-12 place-items-center rounded border border-white/15 text-sm text-white/60 sm:w-14">+{group.films - group.posters.length}</span>
            )}
          </div>

          {error && <p className="mt-2 text-sm text-red-300">{error}</p>}

          {status === 'invited' && (
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" onClick={() => answer(true)} disabled={busy} className={BUTTON}>
                Accept
              </button>
              <button type="button" onClick={() => answer(false)} disabled={busy} className={QUIET}>
                Decline
              </button>
            </div>
          )}

          {status === 'joined' && (
            <Link to={page} className={`${BUTTON} mt-3`}>
              {group.finished ? 'See how alike you are' : 'Open the ranking'}
            </Link>
          )}

          {status === 'declined' && (
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <span className="text-sm text-white/60">You declined.</span>
              <button type="button" onClick={() => answer(true)} disabled={busy} className={QUIET}>
                Join after all
              </button>
            </div>
          )}
        </div>
      </div>
    </article>
  )
}
