import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { AnimatePresence } from 'motion/react'
import SerpentPage, { CARD } from '../components/serpent/SerpentChrome'
import HowToDialog from '../components/serpent/HowToDialog'
import { OrbLegend, PayLine } from '../components/serpent/HowTo'
import Leaderboard from '../components/serpent/Leaderboard'
import { devResetSerpentDay, getSerpent } from '../services/serpent'
import { SERPENT } from '../../../shared/serpent/rules.js'

const PLAY = "inline-flex min-h-14 flex-1 items-center justify-center rounded-2xl bg-brand-gold px-6 font-['Bebas_Neue'] text-3xl tracking-wide text-ink shadow-[0_0_30px_rgba(250,188,63,0.35)] transition hover:brightness-110"
const HOW = "inline-flex min-h-14 flex-1 cursor-pointer items-center justify-center rounded-2xl border-2 border-[#7b5cff] bg-[#1b1240] px-6 font-['Bebas_Neue'] text-3xl tracking-wide text-[#e6dcff] transition hover:border-[#4cc9ff] hover:text-white"
const PILL = 'rounded-full border border-white/15 bg-white/5 px-3 py-1'

// Developer tool: only in the Vite dev server (and the server only answers
// on your own computer: backend/middleware/devTools.js).
function DevReset({ onDone }) {
  const [said, setSaid] = useState('')
  return (
    <div className="flex flex-wrap items-center justify-center gap-2">
      <button
        type="button"
        onClick={() =>
          devResetSerpentDay()
            .then(({ status }) => {
              onDone(status)
              setSaid("Today's cash-outs are back.")
            })
            .catch((error) => setSaid(error.message))
        }
        className="rounded-lg border border-sky-400/50 bg-sky-950/40 px-3 py-1.5 text-sm font-semibold text-sky-200 hover:border-sky-300 hover:text-white"
      >
        Dev: reset today&apos;s cash-outs
      </button>
      {said && <span className="text-xs text-sky-200">{said}</span>}
    </div>
  )
}

// Wormhole Serpent's start page (Games → Wormhole Serpent): Play (the game,
// pages/WormholeSerpentPlay.jsx, on a screen of its own), How to Play, and
// the site's longest serpents. Laid out like Forrest Bounce's.
export default function WormholeSerpent() {
  const [status, setStatus] = useState(null)
  const [error, setError] = useState('')
  const [howTo, setHowTo] = useState(false)

  useEffect(() => {
    getSerpent()
      .then(({ status: loaded }) => setStatus(loaded))
      .catch((problem) => setError(problem.message))
  }, [])

  return (
    <SerpentPage
      subtitle="Slither through a field that folds back on itself. Eat the yellow orbs to grow, dodge the red ones, outrun the chasers. The longer you get, the more you win."
      aside={
        status && (
          <div className="flex flex-wrap justify-center gap-2 text-sm font-semibold text-white/85 tabular-nums">
            <span className={PILL}>
              💰 {status.pp} PP · {status.ppp} P-PP
            </span>
            <span className={PILL}>
              💸 {status.cashOutsLeft}/{SERPENT.cashOutsPerDay} cash-outs
            </span>
            <span className={PILL}>🏅 Longest {status.best}</span>
          </div>
        )
      }
    >
      <div className="flex flex-col gap-3 sm:flex-row">
        <Link to="/games/wormhole-serpent/play" className={PLAY}>
          Play
        </Link>
        <button type="button" onClick={() => setHowTo(true)} className={HOW}>
          How to Play
        </button>
      </div>
      {status?.waiting && (
        <p className={`${CARD} text-center text-[#e6dcff]`}>
          You&apos;ve a run of length {status.waiting.length} waiting:{' '}
          <Link to="/games/wormhole-serpent/play" className="font-semibold text-brand-gold underline underline-offset-4">
            cash it out or throw it away
          </Link>
          .
        </p>
      )}
      {error && (
        <p role="alert" className="text-center text-sm text-red-300">
          {error}
        </p>
      )}

      <section className={`${CARD} flex flex-col gap-3 text-center text-[#e6dcff]`}>
        <OrbLegend className="gap-4 text-base" />
        <PayLine className="text-sm text-white/70" />
      </section>
      {status && <Leaderboard entries={status.leaderboard} />}
      {import.meta.env.DEV && <DevReset onDone={setStatus} />}

      <AnimatePresence>{howTo && <HowToDialog onClose={() => setHowTo(false)} />}</AnimatePresence>
    </SerpentPage>
  )
}
