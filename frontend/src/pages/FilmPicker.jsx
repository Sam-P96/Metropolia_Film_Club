import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import useApi from '../hooks/useApi'
import { getPicker, rankAgain, resetPicker } from '../services/picker'
import { ConfirmDialog, PickerLogo, PickerTitle } from '../components/picker/PickerParts'
import FriendsCard from '../components/picker/FriendsCard'
import { MODE_NAMES, PICKER } from '../../../shared/picker/rules.js'

// Favourite Film Picker's landing page: the modes (Rank All, Rank With
// Friends, Rank Top Movies with its minimum stars, Rank MCU), each a
// ranking of its own with Rank Again to start it over (Rank With Friends:
// its rankings, and New Ranking), how to play, the double PP bonus,
// Compare (open once Rank All or Rank MCU is finished), and a reset.

const STAR_STEPS = Array.from({ length: 10 }, (_, i) => (i + 1) / 2)

function Progress({ placed, films }) {
  const share = films ? Math.round((placed / films) * 100) : 0
  return (
    <div className="mt-auto">
      <div className="flex justify-between text-xs text-white/50">
        <span>
          {placed}/{films} ranked
        </span>
        <span>{share}%</span>
      </div>
      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-white/10">
        <div className="h-full rounded-full bg-gradient-to-r from-brand-red to-brand-gold transition-[width]" style={{ width: `${share}%` }} />
      </div>
    </div>
  )
}

// Where a mode stands, for its card's corner: finished, being ranked
// again, or finished before with new films to place.
function Status({ progress, tag }) {
  if (!progress) return tag ?? null
  const chip = 'rounded-full px-2 py-0.5 text-xs font-semibold'
  if (progress.again) return <span className={`${chip} bg-brand-orange/20 text-orange-200`}>Ranking again</span>
  if (progress.done) return <span className={`${chip} bg-brand-gold/15 text-brand-gold`}>✓ Finished</span>
  if (progress.finished && progress.placed) return <span className={`${chip} bg-brand-orange/20 text-orange-200`}>New films</span>
  return tag ?? null
}

// The main button's words for a mode, by where it stands.
function playLabel(p) {
  if (!p.placed && !p.finished && !p.again) return 'Start'
  if (p.again) return 'Carry on ranking again'
  if (p.done) return 'View ranking'
  const left = p.films - p.placed
  return p.finished && left > 0 ? `Place ${left} new film${left === 1 ? '' : 's'}` : 'Carry on'
}

const AGAIN = 'rounded-full border border-white/20 px-4 py-2 text-center text-sm font-semibold text-white transition hover:border-brand-gold/60 hover:text-brand-gold'

function ModeCard({ title, tag, children, progress, action }) {
  return (
    <div className={`flex flex-col gap-3 rounded-2xl border bg-plum/40 p-5 ${progress?.done && !progress.again ? 'border-brand-gold/60' : 'border-white/10'}`}>
      <div className="flex items-start justify-between gap-2">
        <h2 className="font-['Bebas_Neue'] text-3xl leading-none tracking-wide text-white">{title}</h2>
        <Status progress={progress} tag={tag} />
      </div>
      <div className="text-sm text-white/70">{children}</div>
      {progress && <Progress {...progress} />}
      {action}
    </div>
  )
}

const PLAY = 'rounded-full bg-brand-gold px-5 py-2.5 text-center font-semibold text-[#1a1300] transition hover:bg-white disabled:cursor-not-allowed disabled:opacity-40'

// Hold to reset: the last of the reset's steps.
function HoldButton({ onDone, children }) {
  const [holding, setHolding] = useState(false)
  const timer = useRef(null)
  const start = (e) => {
    if (e.type === 'keydown' && (e.repeat || (e.key !== 'Enter' && e.key !== ' '))) return
    e.preventDefault()
    setHolding(true)
    clearTimeout(timer.current)
    timer.current = setTimeout(onDone, 1500)
  }
  const stop = () => {
    setHolding(false)
    clearTimeout(timer.current)
  }
  useEffect(() => () => clearTimeout(timer.current), [])
  return (
    <button
      type="button"
      onPointerDown={start}
      onKeyDown={start}
      onPointerUp={stop}
      onPointerLeave={stop}
      onPointerCancel={stop}
      onKeyUp={stop}
      onBlur={stop}
      onContextMenu={(e) => e.preventDefault()}
      className="relative touch-none select-none overflow-hidden rounded-full bg-brand-red px-4 py-2 font-semibold text-white"
    >
      <span className={`absolute inset-0 origin-left bg-white/40 ${holding ? 'scale-x-100 transition-transform duration-[1500ms] ease-linear' : 'scale-x-0'}`} />
      <span className="relative">{children}</span>
    </button>
  )
}

function Reset({ summary, onReset }) {
  const [step, setStep] = useState(0)
  const [error, setError] = useState(null)
  const reset = async () => {
    try {
      onReset(await resetPicker())
      setStep(0)
    } catch (e) {
      setError(e.message)
    }
  }
  if (!summary.answered && !summary.progress.all.placed) return null
  return (
    <div className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-5 text-sm text-white/60">
      <p className="max-w-md">
        {step === 0 && 'Resetting clears your whole ranking. Your profile favourites stay as they are.'}
        {step === 1 && `Are you sure? It can't be undone. ${summary.bonus.active ? 'Your double PP bonus stops until you finish Rank All again.' : ''}`}
        {step === 2 && 'Last chance: hold the button to wipe your ranking and start over.'}
        {error && <span className="block text-red-300">{error}</span>}
      </p>
      <div className="flex gap-2">
        {step > 0 && (
          <button type="button" onClick={() => setStep(0)} className="rounded-full border border-white/20 px-4 py-2 font-semibold text-white">
            Keep my ranking
          </button>
        )}
        {step < 2 ? (
          <button type="button" onClick={() => setStep(step + 1)} className="rounded-full border border-brand-red/60 px-4 py-2 font-semibold text-red-300">
            {step === 0 ? 'Reset rankings' : 'Yes, reset'}
          </button>
        ) : (
          <HoldButton onDone={reset}>Hold to reset</HoldButton>
        )}
      </div>
    </div>
  )
}

export default function FilmPicker() {
  const navigate = useNavigate()
  const { data: summary, error, setData } = useApi(() => getPicker(), [])
  const [choosing, setChoosing] = useState(false)
  const [minStars, setMinStars] = useState(null)
  // Rank Again: the mode it's asking about, and how that's going.
  const [again, setAgain] = useState(null)
  const [againState, setAgainState] = useState({ busy: false, error: null })

  if (error) return <p className="mx-auto max-w-5xl px-4 py-12 text-red-300">{error.message}</p>
  if (!summary) return <p className="mx-auto max-w-5xl px-4 py-12 text-white/60">Loading…</p>

  const min = minStars ?? summary.minStars
  const { all, top, mcu } = summary.progress
  const { bonus } = summary
  const play = (mode, stars) => navigate(`/games/favourite-film-picker/play/${mode}${mode === 'top' ? `?min=${stars}` : ''}`)
  const startAgain = async () => {
    setAgainState({ busy: true, error: null })
    try {
      await rankAgain(again, summary.minStars)
      play(again, summary.minStars)
    } catch (e) {
      setAgainState({ busy: false, error: e.message })
    }
  }
  // Rank Again shows once a mode has anything to start over.
  const againButton = (mode, p) =>
    (p.placed > 0 || p.finished) && (
      <button type="button" className={AGAIN} onClick={() => setAgain(mode)}>
        ↻ Rank Again
      </button>
    )

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-8 sm:py-12">
      <Link to="/games" className="text-sm text-white/60 hover:text-white">
        ← Games
      </Link>
      <div className="mt-4 flex items-center gap-4">
        <PickerLogo size={56} />
        <div>
          <h1 className="text-4xl leading-none text-white sm:text-5xl">
            <PickerTitle />
          </h1>
          <p className="mt-1 text-white/60">Two films at a time. Pick the one you like more, from your #1 all the way to last place.</p>
        </div>
      </div>

      {/* The bonus */}
      <section className={`mt-6 rounded-2xl border p-5 ${bonus.active ? 'border-brand-gold/70 bg-brand-gold/10' : 'border-white/10 bg-list'}`}>
        <h2 className="font-semibold text-white">{bonus.active ? `✓ Double PP bonus is on` : `Double PP bonus`}</h2>
        <p className="mt-1 text-sm text-white/70">
          {bonus.active
            ? `Your finished Rank All of ${bonus.allDoneFilms} films doubles your daily PP and your PP cap. Rank All is the only mode that counts.`
            : `Rate or review ${bonus.need} films and finish Rank All to get ${bonus.times}× daily PP and a ${bonus.times}× PP cap. Only Rank All counts.`}
        </p>
        {!bonus.active && (
          <ul className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-sm">
            <li className={bonus.films >= bonus.need ? 'text-brand-gold' : 'text-white/60'}>
              {bonus.films >= bonus.need ? '✓' : '○'} {Math.min(bonus.films, bonus.need)}/{bonus.need} films rated or reviewed
            </li>
            <li className={bonus.allDone ? 'text-brand-gold' : 'text-white/60'}>
              {bonus.allDone ? '✓' : '○'} Rank All finished{bonus.allDone && bonus.allDoneFilms < bonus.need ? ` (with ${bonus.allDoneFilms} films: finish it again with ${bonus.need})` : ''}
            </li>
          </ul>
        )}
      </section>

      {/* The modes */}
      <div className="mt-6 grid gap-4 md:grid-cols-2">
        <ModeCard
          title="Rank All"
          tag={<span className="rounded-full bg-brand-red/20 px-2 py-0.5 text-xs font-semibold text-red-200">Bonus</span>}
          progress={all}
          action={
            <div className="flex flex-col gap-2">
              <button type="button" className={PLAY} disabled={all.films < 2} onClick={() => play('all')}>
                {playLabel(all)}
              </button>
              {againButton('all', all)}
            </div>
          }
        >
          Every film you've rated or reviewed ({all.films}), ranked from #1 to last. The only mode that counts for the double PP bonus.
        </ModeCard>

        <FriendsCard />

        <ModeCard
          title="Rank Top Movies"
          action={
            choosing ? (
              <div className="flex flex-col gap-3">
                <fieldset>
                  <legend className="text-xs text-white/60">Minimum stars: only films rated this or higher</legend>
                  <div className="mt-2 grid grid-cols-5 gap-1.5">
                    {STAR_STEPS.map((s) => (
                      <button
                        key={s}
                        type="button"
                        aria-pressed={s === min}
                        onClick={() => setMinStars(s)}
                        className={`rounded-lg px-1 py-1.5 text-sm font-semibold ${s === min ? 'bg-brand-gold text-[#1a1300]' : 'bg-white/5 text-white/80 hover:bg-white/10'}`}
                      >
                        ★{s}
                        <span className="block text-[10px] font-normal opacity-70">{summary.stars[s]}</span>
                      </button>
                    ))}
                  </div>
                </fieldset>
                <button type="button" className={PLAY} disabled={(summary.stars[min] ?? 0) < 2} onClick={() => play('top', min)}>
                  Rank {summary.stars[min]} films rated ★{min}+
                </button>
              </div>
            ) : top.placed > 0 || top.again ? (
              <div className="flex flex-col gap-2">
                <button type="button" className={PLAY} onClick={() => play('top', summary.minStars)}>
                  {playLabel(top)} · ★{summary.minStars}+
                </button>
                {againButton('top', top)}
                <button type="button" className="text-sm font-semibold text-white/60 hover:text-white" onClick={() => setChoosing(true)}>
                  Change minimum stars
                </button>
              </div>
            ) : (
              <button type="button" className={PLAY} disabled={summary.stars[0.5] < 2} onClick={() => setChoosing(true)}>
                Choose minimum stars
              </button>
            )
          }
          progress={choosing ? null : top}
        >
          Only the films you've rated at or above a minimum star rating. Films reviewed without stars are left out. Doesn't count for the bonus.
        </ModeCard>

        <ModeCard
          title="Rank MCU"
          progress={mcu}
          action={
            <div className="flex flex-col gap-2">
              <button type="button" className={PLAY} disabled={mcu.films < 2} onClick={() => play('mcu')}>
                {mcu.films < 2 ? 'Rate 2 MCU films first' : playLabel(mcu)}
              </button>
              {againButton('mcu', mcu)}
            </div>
          }
        >
          Just the Marvel Cinematic Universe films you've rated or reviewed ({mcu.films}). Finishing it opens Compare.
        </ModeCard>
      </div>

      {/* How to play */}
      <section className="mt-8 rounded-2xl border border-white/10 bg-list p-5">
        <h2 className="font-['Bebas_Neue'] text-3xl tracking-wide text-white">How to play</h2>
        <ol className="mt-3 grid gap-2 text-sm text-white/80">
          {[
            ["You're shown 2 films. Tap the one you like more.", "The next pair comes straight in. Misclicked? Undo takes back your last 10 picks."],
            ['Winners meet winners', 'until one film is left: your #1.'],
            ['Then #2, #3 and all the way to last place.', "Only films that lost to a film you've already placed come back, so each place after #1 takes just a few picks."],
            [`After your top ${PICKER.topN}`, 'you can put them on your profile as your favourite films. Stop whenever you like: your ranking is saved.'],
            ['Each mode is its own ranking.', 'Films you rate or review later (or new MCU films) are slotted in with the same question. Rank Again starts a mode over from the first pick whenever you like; your last finished ranking still counts until you finish the new one.'],
          ].map(([bold, rest], i) => (
            <li key={bold} className="grid grid-cols-[1.75rem_1fr] items-start gap-2 rounded-xl border border-white/10 bg-white/[0.03] p-3">
              <span className="grid size-7 place-items-center rounded-full bg-plum font-['Bebas_Neue'] text-lg text-brand-gold">{i + 1}</span>
              <span>
                <b className="text-white">{bold}</b> {rest}
              </span>
            </li>
          ))}
        </ol>
      </section>

      {/* Compare */}
      <div className="mt-8 flex flex-col items-center gap-2 text-center">
        {summary.canCompare ? (
          <Link to="/games/favourite-film-picker/compare" className={`${PLAY} px-8 py-3 text-lg`}>
            Compare your ranking
          </Link>
        ) : (
          <button type="button" disabled className={`${PLAY} px-8 py-3 text-lg`}>
            Compare your ranking
          </button>
        )}
        <p className="text-sm text-white/50">
          {summary.canCompare
            ? 'See how alike your ranking is to a member who finished the same one, over the films you’ve both ranked.'
            : 'Finish Rank All or Rank MCU to compare your ranking with other members.'}
        </p>
      </div>

      <Reset summary={summary} onReset={setData} />

      {again && (
        <ConfirmDialog
          title={`${MODE_NAMES[again]} again?`}
          confirm="Rank Again"
          busy={againState.busy}
          error={againState.error}
          onConfirm={startAgain}
          onCancel={() => {
            setAgain(null)
            setAgainState({ busy: false, error: null })
          }}
        >
          {again === 'top'
            ? `Start your ★${summary.minStars}+ ranking over from the first pick.`
            : 'Start this ranking over from the first pick. Your last finished one still counts for Compare, your friends and the bonus until you finish the new one.'}
        </ConfirmDialog>
      )}
    </div>
  )
}
