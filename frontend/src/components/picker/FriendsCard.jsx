import { useState } from 'react'
import { Link } from 'react-router-dom'
import useApi from '../../hooks/useApi'
import { getFriendRankings } from '../../services/picker'
import { Mini } from './PickerParts'
import { FRIENDS } from '../../../../shared/picker/rules.js'

// Favourite Film Picker's Rank With Friends, on the landing page
// (pages/FilmPicker.jsx): Current Rankings (invitations, and the ones
// they're still ranking) with Continue, Past Rankings (the ones they've
// finished) with View, and New Ranking. Each list shows SHOWN at first.

const SHOWN = 3
const PLAY = 'rounded-full bg-brand-gold px-5 py-2.5 text-center font-semibold text-[#1a1300] transition hover:bg-white'
const ROW_BUTTON = 'shrink-0 rounded-full border border-white/20 px-3 py-1.5 text-xs font-semibold text-white transition hover:border-brand-gold/60 hover:text-brand-gold'
const chip = 'rounded-full px-2 py-0.5 text-[11px] font-semibold'

const dateOf = (at) => new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })

// Where they are with a current ranking.
function Where({ row }) {
  if (row.me.status === 'invited') return <span className={`${chip} bg-brand-red/25 text-red-100`}>Invited</span>
  if (row.me.again) return <span className={`${chip} bg-brand-orange/20 text-orange-200`}>Ranking again</span>
  if (row.me.started) return <span className={`${chip} bg-brand-orange/20 text-orange-200`}>Ranking</span>
  return <span className={`${chip} bg-white/10 text-white/70`}>Not started</span>
}

function Row({ row, past }) {
  return (
    <li className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-2">
      <span className="flex -space-x-3" aria-hidden="true">
        {row.posters.slice(0, 3).map((film) => (
          <Mini key={film.tmdbId} film={film} className="w-7 ring-2 ring-plum" />
        ))}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-semibold text-white">{row.title}</span>
        <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-white/50">
          <span className="truncate">by {row.owner?.username ?? 'a former member'}</span>
          <span>· {row.films} films</span>
          <span>
            · {row.players.finished}/{row.players.joined} finished
          </span>
          {past ? <span>· kept until {dateOf(row.keptUntil)}</span> : <Where row={row} />}
        </span>
      </span>
      <Link to={`/games/favourite-film-picker/friends/${row._id}`} className={ROW_BUTTON}>
        {past ? 'View' : 'Continue'}
      </Link>
    </li>
  )
}

function List({ title, rows, past, empty }) {
  const [all, setAll] = useState(false)
  return (
    <div>
      <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-white/50">
        {title} · {rows.length}
      </h3>
      {rows.length ? (
        <>
          <ol className="grid gap-1.5">
            {(all ? rows : rows.slice(0, SHOWN)).map((row) => (
              <Row key={row._id} row={row} past={past} />
            ))}
          </ol>
          {rows.length > SHOWN && (
            <button type="button" onClick={() => setAll(!all)} className="mt-1.5 text-xs font-semibold text-brand-gold">
              {all ? 'Show fewer' : `Show all ${rows.length}`}
            </button>
          )}
        </>
      ) : (
        <p className="rounded-xl bg-white/[0.02] p-2 text-xs text-white/50">{empty}</p>
      )}
    </div>
  )
}

export default function FriendsCard() {
  const { data, error } = useApi(() => getFriendRankings(), [])
  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-white/10 bg-plum/40 p-5">
      <div className="flex items-start justify-between gap-2">
        <h2 className="font-['Bebas_Neue'] text-3xl leading-none tracking-wide text-white">{FRIENDS.name}</h2>
        <span className={`${chip} bg-brand-gold/15 text-brand-gold`}>Up to {FRIENDS.maxFilms} films</span>
      </div>
      <p className="text-sm text-white/70">
        Pick the films, give it a title and invite other members. Everyone ranks the ones they&apos;ve seen, then see whose rankings are most alike.
      </p>
      {error ? (
        <p className="text-sm text-red-300">{error.message}</p>
      ) : !data ? (
        <p className="text-sm text-white/50">Loading…</p>
      ) : (
        <div className="flex flex-col gap-3">
          <List title="Current Rankings" rows={data.current} empty="Nothing on the go. Start a new ranking, or wait for an invite." />
          <List title="Past Rankings" rows={data.past} past empty="Rankings you've finished show here for 2 years." />
        </div>
      )}
      <Link to="/games/favourite-film-picker/friends/new" className={`${PLAY} mt-auto`}>
        New Ranking
      </Link>
    </div>
  )
}
