import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import useApi from '../hooks/useApi'
import { answerFriendRanking, deleteFriendRanking, getFriendRanking, rankFriendRankingAgain } from '../services/picker'
import MemberAvatar from '../components/profile/MemberAvatar'
import { BackLink, ConfirmDialog, Mini } from '../components/picker/PickerParts'
import Comparison from '../components/picker/Comparison'
import PairList from '../components/picker/PairList'
import { stars } from '../components/picker/pickerText'
import { getCurrentUser } from '../utils/currentUser'
import { FRIENDS, agreement, sharedOrders } from '../../../shared/picker/rules.js'

// One Rank With Friends ranking (backend/utils/pickerFriends.js). Invited:
// accept or decline. Joined: its films, "Seen" (rated or reviewed) and
// "Have not seen" (each with Review Movie, which comes back here), then
// Start Ranking, over the films they've seen. Finished: Rank Again, and
// every two finished players, most alike first; tapping a pair shows
// their rankings side by side, right under it. Delete: for everyone if they
// made it, else off their own lists.

const CARD = 'rounded-2xl border border-white/10 bg-list p-4 sm:p-5'
const GOLD = 'rounded-full bg-brand-gold px-5 py-2.5 font-semibold text-[#1a1300] transition hover:bg-white disabled:cursor-not-allowed disabled:opacity-40'
const QUIET =
  'rounded-full border border-white/20 px-4 py-2 text-sm font-semibold text-white transition hover:border-brand-gold/60 hover:text-brand-gold disabled:cursor-not-allowed disabled:opacity-40'

const dateOf = (at) =>
  new Date(at).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

function FilmRow({ film, children }) {
  return (
    <li className="flex items-center gap-2 rounded-lg bg-white/[0.03] p-1.5">
      <Mini film={film} className="w-8" />
      <span className="min-w-0 flex-1">
        <Link to={`/films/${film.tmdbId}`} className="block truncate text-sm text-white hover:text-brand-gold">
          {film.title}
        </Link>
        <span className="text-xs text-white/50">
          {film.year ?? 'Year unknown'}
          {film.seen && (
            <>
              {' · '}
              <span className="text-brand-gold">{stars(film.rating)}</span>
              {film.reviewed ? ' · reviewed' : ''}
            </>
          )}
        </span>
      </span>
      {children}
    </li>
  )
}

// Whoever's in it, and where they are with it.
function Players({ view, youId }) {
  const label = (player) =>
    player.finished
      ? ['Finished', 'bg-brand-gold/15 text-brand-gold']
      : player.status === 'joined'
        ? ['Joined', 'bg-white/10 text-white/70']
        : ['Invited', 'bg-white/5 text-white/50']
  return (
    <section className={CARD} aria-labelledby="playersTitle">
      <h2 id="playersTitle" className="font-semibold text-white">
        Players · {view.players.length}
      </h2>
      <ul className="mt-2 grid gap-1 sm:grid-cols-2">
        {view.players.map((player) => {
          const [text, tone] = label(player)
          return (
            <li key={player.user._id} className="flex items-center gap-2 rounded-lg bg-white/[0.03] p-1.5">
              <MemberAvatar user={player.user} size="sm" />
              <Link
                to={`/users/${player.user._id}`}
                className={`min-w-0 flex-1 truncate text-sm hover:underline ${player.user._id === youId ? 'font-semibold text-brand-gold' : 'text-white'}`}
              >
                {player.user._id === youId ? 'You' : player.user.username}
              </Link>
              <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${tone}`}>{text}</span>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

// The invitation: what's in it, and accept or decline.
function Invitation({ view, onAnswer, busy, error }) {
  const declined = view.me.status === 'declined'
  return (
    <section className="mt-6 rounded-2xl border border-brand-gold/40 bg-brand-gold/[0.07] p-5">
      <h2 className="font-['Bebas_Neue'] text-3xl tracking-wide text-white">{declined ? 'You declined this one' : "You're invited"}</h2>
      <p className="mt-1 text-sm text-white/70">
        {view.owner?.username ?? 'A member'} wants to rank {plural(view.films.length, 'film')} with you. You&apos;ll rank the ones you&apos;ve rated or reviewed, and see how alike
        everyone&apos;s rankings are.
      </p>
      <div className="mt-3 flex flex-wrap gap-1">
        {view.films.map((film) => (
          <Mini key={film.tmdbId} film={film} className="w-9" />
        ))}
      </div>
      {error && <p className="mt-3 text-sm text-red-300">{error}</p>}
      <div className="mt-4 flex flex-wrap gap-2">
        <button type="button" onClick={() => onAnswer(true)} disabled={busy} className={GOLD}>
          {declined ? 'Join after all' : 'Accept'}
        </button>
        {!declined && (
          <button type="button" onClick={() => onAnswer(false)} disabled={busy} className={QUIET}>
            Decline
          </button>
        )}
      </div>
    </section>
  )
}

// Every two finished players, most alike first, and the pair tapped side by side.
function Pairs({ view, youId }) {
  const [selected, setSelected] = useState(null)
  const userBy = new Map(view.players.map((player) => [player.user._id, player.user]))
  const byId = new Map(view.films.map((film) => [film.tmdbId, film]))
  const pairs = view.pairs
    .filter((pair) => userBy.has(pair.a) && userBy.has(pair.b))
    // Yours with "You" first.
    .map((pair) => (pair.b === youId ? { ...pair, a: pair.b, b: pair.a } : pair))
    .map((pair) => ({
      ...pair,
      key: `${pair.a}:${pair.b}`,
      ids: [pair.a, pair.b],
      a: userBy.get(pair.a),
      b: userBy.get(pair.b),
    }))
  const pair = pairs.find((row) => row.key === selected)
  const [orderA, orderB] = pair ? sharedOrders(view.rankings[pair.ids[0]] ?? [], view.rankings[pair.ids[1]] ?? []) : [[], []]

  const choose = (row) => setSelected(row.key === selected ? null : row.key)

  return (
    <div className="mt-6">
      <PairList
        pairs={pairs}
        selected={selected}
        onSelect={choose}
        youId={youId}
        title="Most alike"
        empty="Nobody else has finished yet. Once another player does, you'll see how alike your rankings are."
      >
        {pair && <Comparison a={pair.a} b={pair.b} orderA={orderA} orderB={orderB} byId={byId} agreement={agreement(orderA, orderB)} what="films both ranked" className="" />}
      </PairList>
    </div>
  )
}

export default function FilmPickerFriends() {
  const { groupId } = useParams()
  const navigate = useNavigate()
  const { data: view, error: loadError, setData } = useApi(() => getFriendRanking(groupId), [groupId])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [ask, setAsk] = useState(null)
  const youId = getCurrentUser()?._id
  const here = `/games/favourite-film-picker/friends/${groupId}`
  const play = `${here}/play`

  const answer = async (accept) => {
    setBusy(true)
    setError(null)
    try {
      setData(await answerFriendRanking(groupId, accept))
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  const again = async () => {
    setBusy(true)
    setError(null)
    try {
      await rankFriendRankingAgain(groupId)
      navigate(play)
    } catch (e) {
      setError(e.message)
      setBusy(false)
    }
  }

  // Deleting it (they made it) or leaving it; either way, back to the modes.
  const remove = async () => {
    setBusy(true)
    setError(null)
    try {
      await deleteFriendRanking(groupId)
      navigate('/games/favourite-film-picker', { replace: true })
    } catch (e) {
      setError(e.message)
      setBusy(false)
    }
  }
  const askFirst = (what) => {
    setError(null)
    setAsk(what)
  }

  if (loadError) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-12">
        <BackLink />
        <p className="mt-6 text-red-300">{loadError.message}</p>
      </div>
    )
  }
  if (!view) return <p className="mx-auto max-w-5xl px-4 py-12 text-white/60">Loading…</p>

  const me = view.me
  const seen = view.films.filter((film) => film.seen)
  const unseen = view.films.filter((film) => !film.seen)
  const joined = me.status === 'joined'
  // Rank Again, or new films seen since: there's ranking still to do.
  const carryOn = me.finished && (me.again || !me.done)
  const start = () => (unseen.length ? setAsk('start') : navigate(play))

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-8 sm:py-12">
      <BackLink />
      <p className="mt-3 text-xs font-semibold uppercase tracking-wider text-brand-gold">{FRIENDS.name}</p>
      <h1 className="font-['Bebas_Neue'] text-4xl leading-none tracking-wide text-white sm:text-5xl">{view.title}</h1>
      <p className="mt-1 text-sm text-white/60">
        {me.owner ? 'Made by you' : `Made by ${view.owner?.username ?? 'a former member'}`} · {plural(view.films.length, 'film')} · kept until {dateOf(view.keptUntil)}
      </p>

      {!joined && <Invitation view={view} onAnswer={answer} busy={busy} error={error} />}

      {joined && me.finished && (
        <section className="mt-6 flex flex-wrap items-center gap-3 rounded-2xl border border-brand-gold/40 bg-brand-gold/[0.07] p-5">
          <div className="min-w-0 flex-1">
            <h2 className="font-['Bebas_Neue'] text-3xl tracking-wide text-white">
              {me.again ? "You're ranking this again" : carryOn ? 'New films to slot in' : "You've finished this ranking"}
            </h2>
            <p className="text-sm text-white/70">
              {me.again
                ? 'Your last finished ranking still counts below until you finish the new one.'
                : carryOn
                  ? `You've seen ${plural(me.seen - me.placed, 'more film')} since. Your finished ranking counts until they're placed.`
                  : `${plural(me.placed, 'film')} in your order. Rank them again as often as you like.`}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {carryOn ? (
              <Link to={play} className={GOLD}>
                Continue Ranking
              </Link>
            ) : (
              <Link to={play} className={QUIET}>
                See your ranking
              </Link>
            )}
            <button type="button" onClick={() => askFirst('again')} disabled={busy} className={carryOn ? QUIET : GOLD}>
              ↻ Rank Again
            </button>
          </div>
          {error && <p className="w-full text-sm text-red-300">{error}</p>}
        </section>
      )}

      {joined && me.finished && <Pairs view={view} youId={youId} />}

      {joined && (
        <>
          <div className="mt-6 grid gap-4 lg:grid-cols-2">
            <section className={CARD} aria-labelledby="seenTitle">
              <h2 id="seenTitle" className="font-semibold text-white">
                Seen · {seen.length}
              </h2>
              <p className="mb-2 text-xs text-white/50">Films you&apos;ve rated or reviewed. These are the ones you rank.</p>
              {seen.length ? (
                <ul className="grid gap-1">
                  {seen.map((film) => (
                    <FilmRow key={film.tmdbId} film={film} />
                  ))}
                </ul>
              ) : (
                <p className="rounded-lg bg-white/[0.02] p-3 text-sm text-white/50">None yet. Review the ones you&apos;ve seen to add them.</p>
              )}
            </section>
            <section className={CARD} aria-labelledby="unseenTitle">
              <h2 id="unseenTitle" className="font-semibold text-white">
                Have not seen · {unseen.length}
              </h2>
              <p className="mb-2 text-xs text-white/50">Seen one after all? Review it and it moves to Seen.</p>
              {unseen.length ? (
                <ul className="grid gap-1">
                  {unseen.map((film) => (
                    <FilmRow key={film.tmdbId} film={film}>
                      <Link
                        to={`/films/${film.tmdbId}/review`}
                        state={{ returnTo: here }}
                        className="shrink-0 rounded-full border border-white/20 px-3 py-1 text-xs font-semibold text-white transition hover:border-brand-gold/60 hover:text-brand-gold"
                      >
                        Review Movie
                      </Link>
                    </FilmRow>
                  ))}
                </ul>
              ) : (
                <p className="rounded-lg bg-white/[0.02] p-3 text-sm text-white/50">You&apos;ve seen them all.</p>
              )}
            </section>
          </div>

          {!me.finished && (
            <div className="mt-4 flex flex-wrap items-center justify-end gap-3">
              {seen.length < FRIENDS.minFilms ? (
                <span className="text-sm text-white/60">Rate or review at least {FRIENDS.minFilms} of these films to start ranking.</span>
              ) : (
                me.started && (
                  <span className="text-sm text-white/60">
                    {me.placed}/{seen.length} ranked so far
                  </span>
                )
              )}
              {me.started ? (
                <Link to={play} className={GOLD}>
                  Continue Ranking
                </Link>
              ) : (
                <button type="button" onClick={start} disabled={seen.length < FRIENDS.minFilms} className={GOLD}>
                  Start Ranking
                </button>
              )}
            </div>
          )}
        </>
      )}

      <div className="mt-6">
        <Players view={view} youId={youId} />
      </div>

      <div className="mt-4 flex justify-end">
        <button
          type="button"
          onClick={() => askFirst('delete')}
          disabled={busy}
          className="rounded-full border border-brand-red/50 px-4 py-2 text-sm font-semibold text-red-200 transition hover:bg-brand-red hover:text-white disabled:opacity-40"
        >
          🗑 {me.owner ? 'Delete ranking' : 'Delete from my rankings'}
        </button>
      </div>

      {ask === 'start' && (
        <ConfirmDialog title="Start ranking?" confirm="Continue" onConfirm={() => navigate(play)} onCancel={() => setAsk(null)}>
          You will only see movies you have seen, would you like to continue?
          <span className="mt-1 block text-white/50">
            You&apos;ve seen {seen.length} of the {view.films.length}. Films you review later get slotted in.
          </span>
        </ConfirmDialog>
      )}
      {ask === 'delete' && (
        <ConfirmDialog
          title={me.owner ? 'Delete this ranking?' : 'Delete it from your rankings?'}
          confirm="Delete"
          busy={busy}
          error={error}
          onConfirm={remove}
          onCancel={() => setAsk(null)}
        >
          {me.owner
            ? `${view.title} is deleted for everyone: all ${view.players.length} players lose it, and everyone's rankings of it go too. This can't be undone.`
            : `${view.title} comes off your Current and Past Rankings and your ranking of it is deleted, so you're out of everyone's pairs. The others keep theirs.`}
        </ConfirmDialog>
      )}
      {ask === 'again' && (
        <ConfirmDialog title="Rank Again?" confirm="Rank Again" busy={busy} error={error} onConfirm={again} onCancel={() => setAsk(null)}>
          Start your ranking of {view.title} over from the first pick. Your last finished one still counts here until you finish the new one.
        </ConfirmDialog>
      )}
    </div>
  )
}
