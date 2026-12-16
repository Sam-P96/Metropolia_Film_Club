import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import {
  isStale,
  moveFilm,
  moveInFriendRanking,
  openFriendRanking,
  openPicker,
  pickFilm,
  pickInFriendRanking,
  rankAgain,
  rankFriendRankingAgain,
  undoInFriendRanking,
  undoPick,
} from '../services/picker'
import { updateMe } from '../services/users'
import useApi from '../hooks/useApi'
import { BackLink, ConfirmDialog, Mini, Poster } from '../components/picker/PickerParts'
import RankingList from '../components/picker/RankingList'
import { stars } from '../components/picker/pickerText'
import { FRIENDS, MODE_NAMES, PICKER, isMode, minStarsOf } from '../../../shared/picker/rules.js'

// Favourite Film Picker's game: 2 films at a time, tap the one you like
// more. The server keeps the ranking and asks every question
// (backend/utils/picker.js); a tap flashes gold while the pick goes in.
// Below: the ranking so far, "Update favourite films" once the top 4 is
// placed, and the films still to place. A Rank With Friends ranking
// (/friends/:groupId/play, backend/utils/pickerFriends.js) plays the same,
// over the films of it they've seen, without the favourites and the bonus.

const FLASH_MS = 260
// "Show my rating" on this device: off until they turn it on.
const RATING_KEY = 'picker.showRating'

// Turning "Show my rating" on asks first, since seeing their stars can
// sway a pick.
function RatingDialog({ onCancel, onConfirm }) {
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/80 p-3 backdrop-blur-sm" role="dialog" aria-modal="true" aria-labelledby="ratingTitle">
      <div className="w-full max-w-sm rounded-2xl border border-white/10 bg-ink-light p-5">
        <h3 id="ratingTitle" className="font-['Bebas_Neue'] text-3xl tracking-wide text-white">
          Show my rating?
        </h3>
        <p className="mt-1 text-sm text-white/70">Your ratings might influence your decision, are you sure you want to turn it on?</p>
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" autoFocus onClick={onCancel} className="rounded-full border border-white/20 px-4 py-2 font-semibold text-white">
            Keep it off
          </button>
          <button type="button" onClick={onConfirm} className="rounded-full bg-brand-gold px-4 py-2 font-semibold text-[#1a1300]">
            Turn it on
          </button>
        </div>
      </div>
    </div>
  )
}

function useToast() {
  const [message, setMessage] = useState(null)
  const timer = useRef(null)
  const show = useCallback((text) => {
    if (!text) return
    setMessage(text)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => setMessage(null), 2800)
  }, [])
  useEffect(() => () => clearTimeout(timer.current), [])
  return [message, show]
}

// What a pick did, in a few words.
function resultText(view, byId) {
  const r = view.result
  if (!r) return null
  if (r.finished === true) return "Finished! See how alike everyone's rankings are."
  if (r.bonusNow) return 'Rank All finished! Your daily PP and PP cap are doubled from now on.'
  if (r.finished === 'all') return 'Rank All finished!'
  if (r.finished === 'mcu') return 'Rank MCU finished! Compare is open.'
  if (r.inserted) return `${byId.get(r.inserted.id)?.title} goes in at #${r.inserted.at}`
  if (r.joined) return `${byId.get(r.joined)?.title} joins the films still to place`
  const placed = r.placed ?? []
  const at = (id) => view.ranking.indexOf(id) + 1
  if (placed.length === 1) return `${byId.get(placed[0])?.title} is your #${at(placed[0])}`
  if (placed.length > 1) return `#${at(placed[0])}–#${at(placed.at(-1))} placed`
  return null
}

function FavouritesDialog({ view, byId, onClose, onSaved }) {
  const top = view.ranking.slice(0, PICKER.topN).map((id) => byId.get(id))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const save = async () => {
    setSaving(true)
    try {
      const profile = await updateMe({ favouriteFilms: top.map(({ tmdbId, title, posterPath }) => ({ tmdbId, title, posterPath })) })
      onSaved(profile.favouriteFilms ?? top)
    } catch (e) {
      setError(e.message)
      setSaving(false)
    }
  }
  const Row = ({ film, i, changed }) => (
    <li className="grid grid-cols-[1rem_1.5rem_1fr] items-center gap-2 text-xs">
      <b className="text-white/50">{i + 1}</b>
      <Mini film={film} className="w-6" />
      <span className={`truncate ${changed ? 'text-brand-gold' : 'text-white/80'}`}>{film?.title ?? '—'}</span>
    </li>
  )
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/80 p-3 backdrop-blur-sm" role="dialog" aria-modal="true" aria-labelledby="favTitle">
      <div className="w-full max-w-md rounded-2xl border border-white/10 bg-ink-light p-5">
        <h3 id="favTitle" className="font-['Bebas_Neue'] text-3xl tracking-wide text-white">
          Update favourite films?
        </h3>
        <p className="mt-1 text-sm text-white/70">Your profile will show your top {top.length} in this order. Your ranking carries on either way.</p>
        <div className="mt-4 grid grid-cols-[1fr_auto_1fr] items-center gap-2">
          <div>
            <h4 className="mb-1 text-xs uppercase tracking-wider text-white/50">Now</h4>
            <ol className="grid gap-1">
              {Array.from({ length: PICKER.topN }, (_, i) => (
                <Row key={i} film={view.favourites[i]} i={i} />
              ))}
            </ol>
          </div>
          <span className="text-xl text-brand-gold">→</span>
          <div>
            <h4 className="mb-1 text-xs uppercase tracking-wider text-white/50">New</h4>
            <ol className="grid gap-1">
              {top.map((film, i) => (
                <Row key={film.tmdbId} film={film} i={i} changed={view.favourites[i]?.tmdbId !== film.tmdbId} />
              ))}
            </ol>
          </div>
        </div>
        {error && <p className="mt-3 text-sm text-red-300">{error}</p>}
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-full border border-white/20 px-4 py-2 font-semibold text-white">
            Cancel
          </button>
          <button type="button" onClick={save} disabled={saving} className="rounded-full bg-brand-gold px-4 py-2 font-semibold text-[#1a1300] disabled:opacity-50">
            Update favourites
          </button>
        </div>
      </div>
    </div>
  )
}

export default function FilmPickerPlay() {
  const { mode: rawMode, groupId } = useParams()
  const [params] = useSearchParams()
  // Rank With Friends: its page, to go back to.
  const friends = groupId ? `/games/favourite-film-picker/friends/${groupId}` : null
  const mode = friends ? 'friends' : isMode(rawMode) ? rawMode : 'all'
  const minStars = minStarsOf(params.get('min'))
  const { data: view, error: loadError, setData: setView, reload } = useApi(
    () => (friends ? openFriendRanking(groupId) : openPicker(mode, minStars)),
    [mode, minStars, groupId]
  )
  const error = loadError?.message
  const [chosen, setChosen] = useState(null)
  const [busy, setBusy] = useState(false)
  const [showAll, setShowAll] = useState(false)
  const [favOpen, setFavOpen] = useState(false)
  const [showRating, setShowRating] = useState(() => localStorage.getItem(RATING_KEY) === 'on')
  const [askRating, setAskRating] = useState(false)
  const [askAgain, setAskAgain] = useState(false)
  const saveShowRating = (on) => {
    setShowRating(on)
    setAskRating(false)
    try {
      localStorage.setItem(RATING_KEY, on ? 'on' : 'off')
    } catch {
      // Private browsing: it just isn't remembered.
    }
  }
  const [toast, showToast] = useToast()

  const byId = new Map((view?.films ?? []).map((film) => [film.tmdbId, film]))

  // Sends a pick or an undo. Another tab got there first: open again.
  const send = useCallback(
    async (request) => {
      setBusy(true)
      try {
        const next = await request()
        setView(next)
        return next
      } catch (e) {
        showToast(e.message)
        if (isStale(e)) reload()
        return null
      } finally {
        setBusy(false)
        setChosen(null)
      }
    },
    [reload, setView, showToast]
  )

  const tap = useCallback(
    async (id) => {
      if (busy || !view?.question) return
      const pair = view.question.pair
      setChosen(id)
      const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
      const [next] = await Promise.all([send(() => (friends ? pickInFriendRanking : pickFilm)(view, pair, id)), new Promise((r) => setTimeout(r, reduce ? 60 : FLASH_MS))])
      if (next) {
        const films = new Map(next.films.map((film) => [film.tmdbId, film]))
        showToast(resultText(next, films))
      }
    },
    [busy, view, send, showToast, friends]
  )

  // Rank Again: this mode's ranking, over from the first pick.
  const startAgain = async () => {
    setAskAgain(false)
    if (await send(() => (friends ? rankFriendRankingAgain(groupId) : rankAgain(mode, view.minStars)))) showToast('Starting over from the first pick')
  }

  // A film dragged to a new place in the ranking. Resolves to whether it
  // was saved.
  const move = async (id, to) => {
    const next = await send(() => (friends ? moveInFriendRanking : moveFilm)(view, id, to))
    if (next?.result?.moved) showToast(`${byId.get(id)?.title} moved to #${next.result.moved.at}`)
    return Boolean(next)
  }

  const undo = useCallback(async () => {
    if (busy || !view?.undo) return
    if (await send(() => (friends ? undoInFriendRanking : undoPick)(view))) showToast('Undone')
  }, [busy, view, send, showToast, friends])

  useEffect(() => {
    const onKey = (e) => {
      if (favOpen || askRating || askAgain || e.target.matches?.('input,select,textarea') || e.metaKey || e.ctrlKey || e.altKey) return
      const k = e.key.toLowerCase()
      const pair = view?.question?.pair
      if (pair && (k === '1' || k === 'arrowleft')) {
        e.preventDefault()
        tap(pair[0])
      } else if (pair && (k === '2' || k === 'arrowright')) {
        e.preventDefault()
        tap(pair[1])
      } else if (k === 'z' || k === 'backspace') {
        e.preventDefault()
        undo()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [view, tap, undo, favOpen, askRating, askAgain])

  if (error && !view) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-12">
        {friends ? <BackLink to={friends}>{FRIENDS.name}</BackLink> : <BackLink />}
        <p className="mt-6 text-red-300">{error}</p>
      </div>
    )
  }
  if (!view) return <p className="mx-auto max-w-5xl px-4 py-12 text-white/60">Loading…</p>

  const total = view.films.length
  const ranked = view.ranking.length
  const q = view.question
  const need = Math.min(PICKER.topN, total)
  const top = view.ranking.slice(0, need)
  const onProfile = !friends && top.length === need && top.every((id, i) => view.favourites[i]?.tmdbId === id)
  const modeName = friends ? view.group.title : mode === 'top' ? `${MODE_NAMES.top} · ★${view.minStars}+` : MODE_NAMES[mode]
  // Rank With Friends: the films of it they haven't rated or reviewed.
  const notSeen = friends ? view.group.films - total : 0

  return (
    <div className="mx-auto w-full max-w-5xl px-3 py-6 sm:px-4 sm:py-10">
      {friends ? <BackLink to={friends}>{FRIENDS.name}</BackLink> : <BackLink />}
      <div className="mt-3 flex flex-wrap items-end justify-between gap-2">
        <h1 className="font-['Bebas_Neue'] text-4xl leading-none tracking-wide text-white">{modeName}</h1>
        <span className="text-sm text-white/60">
          {ranked}/{total} ranked · {view.answered} picks made
          {notSeen > 0 && ` · ${notSeen} not seen`}
        </span>
      </div>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10" aria-hidden="true">
        <div className="h-full rounded-full bg-gradient-to-r from-brand-red to-brand-gold transition-[width] duration-300" style={{ width: `${total ? (ranked / total) * 100 : 0}%` }} />
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        {ranked > 0 || view.done ? (
          <button
            type="button"
            onClick={() => setAskAgain(true)}
            disabled={busy}
            className="rounded-full border border-white/15 px-3 py-1.5 text-sm font-semibold text-white/80 hover:border-brand-gold/60 hover:text-brand-gold"
          >
            ↻ Rank Again
          </button>
        ) : (
          <span />
        )}
        <button
          type="button"
          role="switch"
          aria-checked={showRating}
          onClick={() => (showRating ? saveShowRating(false) : setAskRating(true))}
          className="flex items-center gap-2 text-sm text-white/70 hover:text-white"
        >
          Show my rating
          <span className={`relative h-5 w-9 rounded-full transition-colors ${showRating ? 'bg-brand-gold' : 'bg-white/15'}`}>
            <span className={`absolute top-0.5 size-4 rounded-full bg-white shadow transition-[left] ${showRating ? 'left-[18px]' : 'left-0.5'}`} />
          </span>
        </button>
      </div>

      {view.again && (
        <p className="mt-3 rounded-xl border border-brand-orange/40 bg-brand-orange/10 px-3 py-2 text-sm text-orange-100">
          You&apos;re ranking this again from the first pick.
          {friends
            ? " Your last finished ranking still counts for everyone's pairs until you finish this one."
            : mode !== 'top' && ' Your last finished ranking still counts for Compare, your friends and the bonus until you finish this one.'}
        </p>
      )}

      {/* The stage */}
      <section className="mt-4 rounded-2xl border border-white/10 bg-ink-light p-3 sm:p-5" aria-live="polite">
        {total < 2 ? (
          <div className="py-10 text-center text-white/70">
            <p>
              {friends
                ? 'Rate or review at least 2 of these films first.'
                : mode === 'top'
                  ? 'Not enough films rated that high. Pick a lower minimum.'
                  : mode === 'mcu'
                    ? 'Rate or review at least 2 MCU films first.'
                    : 'Rate or review at least 2 films first.'}
            </p>
            <Link to={friends ?? '/games/favourite-film-picker'} className="mt-4 inline-block font-semibold text-brand-gold">
              {friends ? 'Back to the ranking' : 'Back to the modes'}
            </Link>
          </div>
        ) : q ? (
          <>
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
              <h2 className="font-['Bebas_Neue'] text-2xl tracking-wide text-white">Which do you like more?</h2>
              <span className="text-sm text-white/60">
                {q.insert ? 'Placing a new film' : `Deciding your #${q.place} · ${q.toGo} pick${q.toGo === 1 ? '' : 's'} to go`}
              </span>
            </div>
            {q.insert && (
              <p className="mt-1 text-sm">
                <span className="rounded-full bg-brand-gold/15 px-2 py-0.5 font-semibold text-brand-gold">New: {byId.get(q.insert.id)?.title}</span>{' '}
                <span className="rounded-full bg-plum px-2 py-0.5 font-semibold text-white/80">vs your #{q.insert.vsPlace}</span>
              </p>
            )}
            <div className="mx-auto mt-4 grid max-w-md grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-start gap-2 sm:gap-4">
              {q.pair.map((id, i) => {
                const film = byId.get(id)
                const badge = q.insert ? (id === q.insert.id ? 'NEW' : `#${q.insert.vsPlace}`) : null
                const state = chosen == null ? '' : chosen === id ? '-translate-y-1 scale-[1.03]' : 'scale-95 opacity-30 grayscale'
                const button = (
                  <button
                    key={id}
                    type="button"
                    disabled={busy}
                    onClick={() => tap(id)}
                    aria-label={`${film?.title}${film?.year ? ` (${film.year})` : ''}${showRating ? `, ${stars(film?.rating)}` : ''}`}
                    className={`group relative min-w-0 text-left transition duration-150 ${state}`}
                  >
                    <span className={`block rounded-lg ring-2 ring-offset-2 ring-offset-ink-light transition ${chosen === id ? 'ring-brand-gold shadow-[0_0_28px_rgb(250_188_63/0.45)]' : 'ring-transparent group-hover:ring-white/30'}`}>
                      <Poster film={film} />
                    </span>
                    <span className="absolute left-1.5 top-1.5 hidden size-6 place-items-center rounded-md bg-black/60 text-xs font-bold text-white [@media(hover:hover)]:grid">{i + 1}</span>
                    {badge && (
                      <span className={`absolute right-1.5 top-1.5 rounded-full px-2 py-1 text-xs font-bold ${badge === 'NEW' ? 'bg-brand-orange text-white' : 'bg-black/70 text-brand-gold'}`}>{badge}</span>
                    )}
                    {chosen === id && <span className="absolute right-1.5 top-1.5 grid size-7 place-items-center rounded-full bg-brand-gold font-black text-[#1a1300]">✓</span>}
                    <span className="mt-2 line-clamp-2 break-words text-sm font-semibold leading-tight text-white">{film?.title}</span>
                    <span className="mt-0.5 block text-xs text-white/50">
                      {film?.year ?? ''}
                      {showRating && (
                        <>
                          {' · '}
                          <span className="text-brand-gold">{stars(film?.rating)}</span>
                        </>
                      )}
                      {film?.reviewed ? ' · reviewed' : ''}
                    </span>
                  </button>
                )
                return i === 0 ? (
                  button
                ) : (
                  <span key="vs" className="contents">
                    <span className="self-center font-['Bebas_Neue'] text-xl text-white/40 sm:text-2xl" aria-hidden="true">
                      VS
                    </span>
                    {button}
                  </span>
                )
              })}
            </div>
            <div className="mt-4 flex items-center gap-3">
              <button
                type="button"
                onClick={undo}
                disabled={!view.undo || busy}
                className="rounded-full border border-white/15 bg-list px-4 py-2 text-sm font-semibold text-white disabled:opacity-40"
              >
                ↶ Undo{view.undo ? ` (${view.undo})` : ''}
              </button>
              <span className="ml-auto text-sm text-white/50">Tap the one you like more</span>
            </div>
            <p className="mt-2 hidden text-center text-xs text-white/40 [@media(hover:hover)]:block">
              Keys: <b>1</b>/<b>←</b> left · <b>2</b>/<b>→</b> right · <b>Z</b> undo
            </p>
          </>
        ) : (
          <div className="py-8 text-center">
            <h2 className="font-['Bebas_Neue'] text-4xl tracking-wide text-white">Everything&apos;s ranked! 🎬</h2>
            <p className="mx-auto mt-2 max-w-lg text-white/70">
              {ranked} films in order, from {view.answered} picks.{' '}
              {friends
                ? notSeen > 0
                  ? `Review any of the ${notSeen} you haven't seen and they'll show up here to be slotted in.`
                  : 'Rank them again as often as you like.'
                : "When you rate or review new films, they'll show up here to be slotted in."}
            </p>
            {mode === 'all' && (
              <p className="mt-3 text-sm text-brand-gold">
                {view.bonus.active
                  ? 'Your double daily PP and PP cap are on.'
                  : `Finish Rank All with ${view.bonus.need} films or more for double daily PP and PP cap (${view.bonus.films}/${view.bonus.need}).`}
              </p>
            )}
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              {view.undo > 0 && (
                <button type="button" onClick={undo} disabled={busy} className="rounded-full border border-white/15 px-4 py-2 text-sm font-semibold text-white">
                  ↶ Undo
                </button>
              )}
              <button type="button" onClick={() => setAskAgain(true)} disabled={busy} className="rounded-full border border-white/15 px-4 py-2 text-sm font-semibold text-white">
                ↻ Rank Again
              </button>
              {friends && (
                <Link to={friends} className="rounded-full bg-brand-gold px-5 py-2 text-sm font-semibold text-[#1a1300]">
                  See how alike you are
                </Link>
              )}
              {view.canCompare && (
                <Link to="/games/favourite-film-picker/compare" className="rounded-full bg-brand-gold px-5 py-2 text-sm font-semibold text-[#1a1300]">
                  Compare your ranking
                </Link>
              )}
            </div>
          </div>
        )}
      </section>

      {/* The ranking */}
      <section className="mt-5 rounded-2xl border border-white/10 bg-list p-4" aria-labelledby="rankTitle">
        <h2 id="rankTitle" className="font-semibold text-white">
          Your ranking
        </h2>
        <p className="mb-3 text-xs text-white/50">
          Every place is one you picked, and it&apos;s saved. Made a slip? Hold the grip on the right of a film and drag it up or down.
        </p>
        {!friends && (
          <div className="mb-3">
            {need > 0 && ranked >= need ? (
              onProfile ? (
                <span className="rounded-full bg-brand-gold/15 px-3 py-1 text-sm font-semibold text-brand-gold">✓ Your top {need} is on your profile</span>
              ) : (
                <button type="button" onClick={() => setFavOpen(true)} className="rounded-full bg-brand-gold px-4 py-2 text-sm font-semibold text-[#1a1300]">
                  Update favourite films
                </button>
              )
            ) : (
              <p className="text-sm text-white/50">
                Place your top {need} to put them on your profile ({ranked}/{need} placed).
              </p>
            )}
          </div>
        )}
        {ranked ? (
          <RankingList
            ranking={view.ranking}
            limit={showAll ? ranked : 10}
            byId={byId}
            need={need}
            mode={mode}
            showRating={showRating}
            disabled={busy}
            onMove={move}
          />
        ) : (
          <p className="rounded-lg bg-white/[0.02] p-3 text-sm text-white/50">Your #1 shows up here once it&apos;s decided.</p>
        )}
        {ranked > 10 && (
          <button type="button" onClick={() => setShowAll(!showAll)} className="mt-2 text-sm font-semibold text-brand-gold">
            {showAll ? 'Show top 10 only' : `Show all ${ranked}`}
          </button>
        )}
        {view.unplaced.length > 0 && (
          <>
            <p className="mb-1.5 mt-4 text-xs uppercase tracking-wider text-white/50">Still to place · {view.unplaced.length}</p>
            <div className="flex flex-wrap gap-1">
              {view.unplaced.slice(0, 120).map((id) => (
                <Mini key={id} film={byId.get(id)} className="w-5" />
              ))}
            </div>
          </>
        )}
      </section>

      {askAgain && (
        <ConfirmDialog title={friends ? 'Rank Again?' : `${MODE_NAMES[mode]} again?`} confirm="Rank Again" onConfirm={startAgain} onCancel={() => setAskAgain(false)}>
          {friends
            ? "Start this ranking over from the first pick. Your last finished one still counts for everyone's pairs until you finish the new one."
            : mode === 'top'
            ? 'Start this ranking over from the first pick.'
            : 'Start this ranking over from the first pick. Your last finished one still counts for Compare, your friends and the bonus until you finish the new one.'}
        </ConfirmDialog>
      )}

      {askRating && <RatingDialog onCancel={() => setAskRating(false)} onConfirm={() => saveShowRating(true)} />}

      {favOpen && (
        <FavouritesDialog
          view={view}
          byId={byId}
          onClose={() => setFavOpen(false)}
          onSaved={(favourites) => {
            setView({ ...view, favourites })
            setFavOpen(false)
            showToast('Favourite films updated on your profile ✓')
          }}
        />
      )}

      <div
        role="status"
        aria-live="polite"
        className={`pointer-events-none fixed bottom-6 left-1/2 z-50 max-w-[calc(100vw-2rem)] -translate-x-1/2 rounded-full bg-white px-4 py-2.5 text-center text-sm font-semibold text-[#120c1c] shadow-2xl transition duration-200 ${toast ? 'opacity-100' : 'translate-y-4 opacity-0'}`}
      >
        {toast}
      </div>
    </div>
  )
}
