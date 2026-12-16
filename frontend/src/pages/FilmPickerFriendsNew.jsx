import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import useApi from '../hooks/useApi'
import { searchFilms } from '../services/tmdb'
import { getUsers } from '../services/users'
import { createFriendRanking, getMyFollowers } from '../services/picker'
import MemberAvatar from '../components/profile/MemberAvatar'
import { BackLink, Mini } from '../components/picker/PickerParts'
import { getCurrentUser } from '../utils/currentUser'
import { searchUsers } from '../utils/search'
import { FRIENDS } from '../../../shared/picker/rules.js'

// Rank With Friends' New Ranking (backend/utils/pickerFriends.js): first a
// title and up to 20 films from a search, then the players, found by name
// or all their followers at once. Making it invites the players, who hear
// about it in their notifications.

const CARD = 'rounded-2xl border border-white/10 bg-list p-4 sm:p-5'
const INPUT = 'w-full rounded-xl border border-white/15 bg-ink-light px-3 py-2.5 text-white placeholder:text-white/35 focus:border-brand-gold/60 focus:outline-none'
const GOLD = 'rounded-full bg-brand-gold px-5 py-2.5 font-semibold text-[#1a1300] transition hover:bg-white disabled:cursor-not-allowed disabled:opacity-40'
const QUIET =
  'rounded-full border border-white/20 px-4 py-2 text-sm font-semibold text-white transition hover:border-brand-gold/60 hover:text-brand-gold disabled:cursor-not-allowed disabled:opacity-40'
const SMALL =
  'shrink-0 rounded-full border border-white/20 px-3 py-1 text-xs font-semibold text-white transition hover:border-brand-gold/60 hover:text-brand-gold disabled:cursor-not-allowed disabled:opacity-35'

// The films a search finds, a moment after they stop typing.
function useFilmSearch(query) {
  const [found, setFound] = useState({ query: '', films: [], error: null })
  const text = query.trim()
  useEffect(() => {
    if (text.length < 2) return
    let stopped = false
    const timer = setTimeout(() => {
      searchFilms(text)
        .then((data) => !stopped && setFound({ query: text, films: data.films ?? [], error: null }))
        .catch(
          () =>
            !stopped &&
            setFound({
              query: text,
              films: [],
              error: "Couldn't search just now.",
            })
        )
    }, 300)
    return () => {
      stopped = true
      clearTimeout(timer)
    }
  }, [text])
  if (text.length < 2) return { films: [], loading: false, error: null }
  return {
    films: found.query === text ? found.films : [],
    loading: found.query !== text,
    error: found.query === text ? found.error : null,
  }
}

function FilmsStep({ title, setTitle, films, setFilms, onNext }) {
  const [query, setQuery] = useState('')
  const found = useFilmSearch(query)
  const picked = new Set(films.map((film) => film.tmdbId))
  const full = films.length >= FRIENDS.maxFilms
  const add = (film) => !picked.has(film.tmdbId) && !full && setFilms([...films, film])
  const remove = (id) => setFilms(films.filter((film) => film.tmdbId !== id))

  return (
    <div className="mt-6 grid gap-4 lg:grid-cols-2">
      <section className={CARD}>
        <label htmlFor="rankTitle" className="text-sm font-semibold text-white">
          Title
        </label>
        <input
          id="rankTitle"
          value={title}
          maxLength={FRIENDS.maxTitle}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Pokemon Movie Rankings"
          className={`${INPUT} mt-1.5`}
        />
        <p className="mt-1 text-right text-xs text-white/40">
          {title.length}/{FRIENDS.maxTitle}
        </p>

        <label htmlFor="filmSearch" className="mt-3 block text-sm font-semibold text-white">
          Add films
        </label>
        <input id="filmSearch" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search for a film" className={`${INPUT} mt-1.5`} />
        <div className="mt-2 max-h-96 overflow-y-auto" aria-live="polite">
          {found.loading && <p className="p-2 text-sm text-white/50">Searching…</p>}
          {found.error && <p className="p-2 text-sm text-red-300">{found.error}</p>}
          {!found.loading && query.trim().length >= 2 && !found.films.length && !found.error && <p className="p-2 text-sm text-white/50">No films match.</p>}
          <ul className="grid gap-1">
            {found.films.map((film) => (
              <li key={film.tmdbId} className="flex items-center gap-2 rounded-lg bg-white/[0.03] p-1.5">
                <Mini film={film} className="w-8" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm text-white">{film.title}</span>
                  <span className="text-xs text-white/50">{film.year ?? 'Year unknown'}</span>
                </span>
                <button type="button" onClick={() => add(film)} disabled={picked.has(film.tmdbId) || full} className={SMALL}>
                  {picked.has(film.tmdbId) ? 'Added' : 'Add'}
                </button>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className={CARD} aria-labelledby="pickedTitle">
        <div className="flex items-baseline justify-between gap-2">
          <h2 id="pickedTitle" className="text-sm font-semibold text-white">
            Films to rank
          </h2>
          <span className={`text-sm ${full ? 'text-brand-gold' : 'text-white/50'}`}>
            {films.length}/{FRIENDS.maxFilms}
          </span>
        </div>
        {films.length ? (
          <ol className="mt-2 grid gap-1">
            {films.map((film, i) => (
              <li key={film.tmdbId} className="flex items-center gap-2 rounded-lg bg-white/[0.03] p-1.5">
                <span className="w-5 text-center font-['Bebas_Neue'] text-white/50">{i + 1}</span>
                <Mini film={film} className="w-7" />
                <span className="min-w-0 flex-1 truncate text-sm text-white">
                  {film.title} <span className="text-white/40">{film.year ?? ''}</span>
                </span>
                <button type="button" onClick={() => remove(film.tmdbId)} className={SMALL} aria-label={`Take off ${film.title}`}>
                  ✕
                </button>
              </li>
            ))}
          </ol>
        ) : (
          <p className="mt-2 rounded-lg bg-white/[0.02] p-3 text-sm text-white/50">
            Search for films and add {FRIENDS.minFilms} to {FRIENDS.maxFilms} of them.
          </p>
        )}
        <div className="mt-4 flex flex-wrap items-center justify-end gap-3">
          {!title.trim() && films.length >= FRIENDS.minFilms && <span className="text-xs text-white/50">Give it a title first</span>}
          <button type="button" className={GOLD} disabled={!title.trim() || films.length < FRIENDS.minFilms} onClick={onNext}>
            Next: pick players
          </button>
        </div>
      </section>
    </div>
  )
}

function PlayersStep({ players, setPlayers, onBack, onCreate, busy, error }) {
  const me = getCurrentUser()
  const members = useApi(() => getUsers(), [])
  const [query, setQuery] = useState('')
  const [note, setNote] = useState(null)
  const [loadingFollowers, setLoadingFollowers] = useState(false)
  const chosen = useMemo(() => new Set(players.map((user) => user._id)), [players])
  const full = players.length >= FRIENDS.maxPlayers
  const others = (members.data ?? []).filter((user) => user._id !== me?._id)
  const matches = query.trim() ? searchUsers(others, query.trim()).slice(0, 30) : []

  const add = (user) => !chosen.has(user._id) && !full && setPlayers([...players, user])
  const addFollowers = async () => {
    setLoadingFollowers(true)
    setNote(null)
    try {
      const { users } = await getMyFollowers()
      const fresh = users.filter((user) => user._id !== me?._id && !chosen.has(user._id))
      const room = Math.max(0, FRIENDS.maxPlayers - players.length)
      setPlayers([...players, ...fresh.slice(0, room)])
      setNote(
        !users.length
          ? "You don't have any followers yet."
          : !fresh.length
            ? 'Your followers are all on the list already.'
            : `Added ${Math.min(fresh.length, room)} ${Math.min(fresh.length, room) === 1 ? 'follower' : 'followers'}${fresh.length > room ? ` (the list holds ${FRIENDS.maxPlayers})` : ''}.`
      )
    } catch (e) {
      setNote(e.message)
    } finally {
      setLoadingFollowers(false)
    }
  }

  return (
    <div className="mt-6 grid gap-4 lg:grid-cols-2">
      <section className={CARD}>
        <label htmlFor="memberSearch" className="text-sm font-semibold text-white">
          Find players
        </label>
        <input id="memberSearch" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search members by name" className={`${INPUT} mt-1.5`} />
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <button type="button" onClick={addFollowers} disabled={loadingFollowers || full} className={QUIET}>
            {loadingFollowers ? 'Adding…' : 'Add All Followers'}
          </button>
          {note && <span className="text-xs text-white/60">{note}</span>}
        </div>
        <div className="mt-2 max-h-96 overflow-y-auto">
          {members.loading && query.trim() && <p className="p-2 text-sm text-white/50">Loading members…</p>}
          {!members.loading && query.trim() && !matches.length && <p className="p-2 text-sm text-white/50">No members match.</p>}
          <ul className="grid gap-1">
            {matches.map((user) => (
              <li key={user._id} className="flex items-center gap-2 rounded-lg bg-white/[0.03] p-1.5">
                <MemberAvatar user={user} size="sm" />
                <span className="min-w-0 flex-1 truncate text-sm text-white">{user.username}</span>
                <button type="button" onClick={() => add(user)} disabled={chosen.has(user._id) || full} className={SMALL}>
                  {chosen.has(user._id) ? 'Added' : 'Add'}
                </button>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className={CARD} aria-labelledby="playersTitle">
        <div className="flex items-baseline justify-between gap-2">
          <h2 id="playersTitle" className="text-sm font-semibold text-white">
            Players
          </h2>
          <span className="text-sm text-white/50">
            {players.length}/{FRIENDS.maxPlayers}
          </span>
        </div>
        {players.length ? (
          <ul className="mt-2 grid max-h-96 gap-1 overflow-y-auto">
            {players.map((user) => (
              <li key={user._id} className="flex items-center gap-2 rounded-lg bg-white/[0.03] p-1.5">
                <MemberAvatar user={user} size="sm" />
                <span className="min-w-0 flex-1 truncate text-sm text-white">{user.username}</span>
                <button type="button" onClick={() => setPlayers(players.filter((other) => other._id !== user._id))} className={SMALL} aria-label={`Take ${user.username} off`}>
                  ✕
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 rounded-lg bg-white/[0.02] p-3 text-sm text-white/50">Add at least one player. They&apos;ll get an invitation in their notifications.</p>
        )}
        {error && <p className="mt-3 text-sm text-red-300">{error}</p>}
        <div className="mt-4 flex flex-wrap justify-end gap-2">
          <button type="button" onClick={onBack} disabled={busy} className={QUIET}>
            Back to the films
          </button>
          <button type="button" onClick={onCreate} disabled={busy || !players.length} className={GOLD}>
            {busy ? 'Sending invites…' : `Start ranking with ${players.length || ''} ${players.length === 1 ? 'player' : 'players'}`.replace('  ', ' ')}
          </button>
        </div>
      </section>
    </div>
  )
}

export default function FilmPickerFriendsNew() {
  const navigate = useNavigate()
  const [step, setStep] = useState('films')
  const [title, setTitle] = useState('')
  const [films, setFilms] = useState([])
  const [players, setPlayers] = useState([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  const create = async () => {
    setBusy(true)
    setError(null)
    try {
      const group = await createFriendRanking({
        title: title.trim(),
        films: films.map((film) => film.tmdbId),
        players: players.map((user) => user._id),
      })
      navigate(`/games/favourite-film-picker/friends/${group._id}`, {
        replace: true,
      })
    } catch (e) {
      setError(e.message)
      setBusy(false)
    }
  }

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-8 sm:py-12">
      <BackLink />
      <h1 className="mt-3 font-['Bebas_Neue'] text-4xl tracking-wide text-white sm:text-5xl">
        New Ranking <span className="text-brand-gold">· {FRIENDS.name}</span>
      </h1>
      <ol className="mt-2 flex flex-wrap gap-2 text-sm" aria-label="Steps">
        {[
          ['films', '1. Title and films'],
          ['players', '2. Players'],
        ].map(([key, label]) => (
          <li
            key={key}
            aria-current={step === key ? 'step' : undefined}
            className={`rounded-full px-3 py-1 font-semibold ${step === key ? 'bg-brand-red text-white' : 'bg-white/5 text-white/50'}`}
          >
            {label}
          </li>
        ))}
      </ol>
      {step === 'films' ? (
        <FilmsStep title={title} setTitle={setTitle} films={films} setFilms={setFilms} onNext={() => setStep('players')} />
      ) : (
        <PlayersStep players={players} setPlayers={setPlayers} onBack={() => setStep('films')} onCreate={create} busy={busy} error={error} />
      )}
    </div>
  )
}
