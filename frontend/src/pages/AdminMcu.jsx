import '@fontsource/bebas-neue'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import useApi from '../hooks/useApi'
import FilmTitleInput from '../components/events/FilmTitleInput'
import { Mini } from '../components/picker/PickerParts'
import { addMcuFilm, getMcuFilms, removeMcuFilm, setMcuPhase } from '../services/admin'
import { getCurrentUser } from '../utils/currentUser'
import { hasAtLeast } from '../utils/permissions'
import { MCU_PHASES } from '../../../shared/picker/rules.js'

// The admin panel's MCU films page: the list Favourite Film Picker's Rank
// MCU uses (backend/utils/pickerMcu.js). Admins add films from a TMDB
// search, change their phase, and take them off. Members only ever see the
// films on it they've rated or reviewed.

const CARD = 'rounded-2xl border border-white/10 bg-white/5 p-5 backdrop-blur-sm sm:p-6'
const GOLD = 'cursor-pointer rounded-lg bg-brand-gold px-4 py-2 font-bold text-ink transition hover:brightness-110 disabled:cursor-default disabled:opacity-50'
const SELECT = 'rounded-lg border border-white/15 bg-ink-light px-2 py-1.5 text-sm text-white'

function PhaseSelect({ id, value, onChange, disabled }) {
  return (
    <select id={id} value={value ?? ''} disabled={disabled} onChange={(e) => onChange(e.target.value === '' ? null : Number(e.target.value))} className={SELECT}>
      <option value="">No phase</option>
      {MCU_PHASES.map((phase) => (
        <option key={phase} value={phase}>
          Phase {phase}
        </option>
      ))}
    </select>
  )
}

function AddFilm({ onList }) {
  const [text, setText] = useState('')
  const [film, setFilm] = useState(null)
  const [phase, setPhase] = useState(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState(null)

  const add = async (e) => {
    e.preventDefault()
    if (!film) return
    setBusy(true)
    setMessage(null)
    try {
      onList((await addMcuFilm(film.tmdbId, phase)).films)
      setMessage({ ok: true, text: `${film.title} is on the MCU list.` })
      setText('')
      setFilm(null)
    } catch (error) {
      setMessage({ ok: false, text: error.message })
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={add} className="flex flex-col gap-3">
      <label htmlFor="mcuFilm" className="text-sm text-white/70">
        Search TMDB for a film
      </label>
      <FilmTitleInput
        id="mcuFilm"
        value={text}
        onChange={(value) => {
          setText(value)
          setFilm(null)
        }}
        onPick={(picked) => {
          setFilm(picked)
          setText(picked.title)
        }}
        className="w-full rounded-lg border border-white/15 bg-ink-light px-3 py-2 text-white"
      />
      <div className="flex flex-wrap items-center gap-3">
        <label htmlFor="mcuPhase" className="sr-only">
          Phase
        </label>
        <PhaseSelect id="mcuPhase" value={phase} onChange={setPhase} />
        <button type="submit" disabled={!film || busy} className={GOLD}>
          {film ? `Add ${film.title}${film.year ? ` (${film.year})` : ''}` : 'Pick a film to add'}
        </button>
      </div>
      {message && <p className={`text-sm ${message.ok ? 'text-emerald-300' : 'text-red-300'}`}>{message.text}</p>}
    </form>
  )
}

function FilmRow({ film, onList }) {
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const run = async (request) => {
    setBusy(true)
    setError(null)
    try {
      onList((await request()).films)
    } catch (e) {
      setError(e.message)
      setBusy(false)
    }
  }
  return (
    <li className="grid grid-cols-[2rem_minmax(0,1fr)_auto] items-center gap-3 rounded-xl bg-white/[0.03] px-2 py-2 sm:grid-cols-[2rem_minmax(0,1fr)_auto_auto]">
      <Mini film={film} className="w-8" />
      <span className="min-w-0">
        <span className="block truncate font-semibold text-white">{film.title}</span>
        <span className="text-xs text-white/50">
          {film.year ?? 'Year unknown'} · TMDB {film.tmdbId}
        </span>
        {error && <span className="block text-xs text-red-300">{error}</span>}
      </span>
      <span className="col-span-3 col-start-2 sm:col-span-1 sm:col-start-auto">
        <label htmlFor={`phase-${film.tmdbId}`} className="sr-only">
          Phase of {film.title}
        </label>
        <PhaseSelect id={`phase-${film.tmdbId}`} value={film.phase} disabled={busy} onChange={(phase) => run(() => setMcuPhase(film.tmdbId, phase)).then(() => setBusy(false))} />
      </span>
      <span className="col-start-3 row-start-1 flex gap-1 sm:col-start-auto sm:row-start-auto">
        {confirming ? (
          <>
            <button type="button" onClick={() => setConfirming(false)} className="rounded-lg px-2 py-1.5 text-sm text-white/70 hover:text-white">
              Keep
            </button>
            <button type="button" disabled={busy} onClick={() => run(() => removeMcuFilm(film.tmdbId))} className="rounded-lg bg-brand-red px-3 py-1.5 text-sm font-semibold text-white">
              Remove
            </button>
          </>
        ) : (
          <button type="button" onClick={() => setConfirming(true)} className="rounded-lg border border-brand-red/50 px-3 py-1.5 text-sm text-red-300 hover:bg-brand-red/10">
            Remove
          </button>
        )}
      </span>
    </li>
  )
}

export default function AdminMcu() {
  const admin = hasAtLeast(getCurrentUser(), 'admin')
  const { data, error, setData } = useApi(() => getMcuFilms(), [], { enabled: admin })
  const setList = (films) => setData({ films })

  if (!admin) {
    return <section className="mx-auto w-full max-w-3xl px-4 py-12 text-center text-white/70">This page is for admins only.</section>
  }

  return (
    <section className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-8 text-white sm:py-12">
      <header>
        <Link to="/admin" className="text-sm text-white/60 hover:text-white">
          ← Admin panel
        </Link>
        <h1 className="mt-3 font-['Bebas_Neue'] text-5xl leading-none tracking-wide">
          MCU <span className="text-brand-gold">films</span>
        </h1>
        <p className="mt-2 text-white/60">
          The films Favourite Film Picker&apos;s Rank MCU uses. Each member only sees the ones they&apos;ve rated or reviewed, so a film they haven&apos;t
          seen never shows up. Taking a film off keeps it in members&apos; rankings; it just leaves Rank MCU.
        </p>
      </header>

      {/* Above the list card, so the search's suggestions drop down over
          it: each card's blur makes it a layer of its own. */}
      <div className={`${CARD} relative z-10`}>
        <h2 className="mb-3 font-['Bebas_Neue'] text-3xl leading-none tracking-wide">Add a film</h2>
        <AddFilm onList={setList} />
      </div>

      <div className={CARD}>
        <h2 className="font-['Bebas_Neue'] text-3xl leading-none tracking-wide">
          On the list {data && <span className="text-brand-gold">· {data.films.length}</span>}
        </h2>
        {error ? (
          <p className="mt-3 text-red-300">{error.message}</p>
        ) : !data ? (
          <p className="mt-3 text-white/60">Loading…</p>
        ) : !data.films.length ? (
          <p className="mt-3 text-white/60">No films yet. Rank MCU stays empty until some are added.</p>
        ) : (
          <ul className="mt-4 grid gap-2">
            {data.films.map((film) => (
              <FilmRow key={film.tmdbId} film={film} onList={setList} />
            ))}
          </ul>
        )}
      </div>
    </section>
  )
}
