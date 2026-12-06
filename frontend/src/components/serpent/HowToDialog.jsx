import { useEffect } from 'react'
import { motion } from 'motion/react'
import { SERPENT } from '../../../../shared/serpent/rules.js'
import { EnduranceList, HowToList, OrbLegend, PayLine } from './HowTo'

// The start page's How to Play: the controls, the orbs, and how bets,
// cash-outs and free play work. Escape, the close button or a tap outside
// closes it.
export default function HowToDialog({ onClose }) {
  useEffect(() => {
    const onKey = (event) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.2 }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <motion.section
        role="dialog"
        aria-modal="true"
        aria-labelledby="serpent-how-to"
        initial={{ scale: 0.96, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
        className="flex max-h-full w-full max-w-lg flex-col gap-4 overflow-y-auto rounded-2xl border-2 border-[#7b5cff] bg-[linear-gradient(160deg,#120a2e_0%,#1a0b3d_55%,#0b2440_100%)] p-5 text-white shadow-2xl shadow-black/60 sm:p-6"
      >
        <div className="flex items-center justify-between gap-3">
          <h2 id="serpent-how-to" className="font-['Bebas_Neue'] text-3xl tracking-wide text-[#9fe8ff]">
            How to play
          </h2>
          <button type="button" onClick={onClose} aria-label="Close" className="grid size-9 cursor-pointer place-items-center rounded-lg text-white/70 hover:bg-white/10 hover:text-white">
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <path d="m6 6 12 12M18 6 6 18" />
            </svg>
          </button>
        </div>
        <OrbLegend className="gap-4 text-base" />
        <HowToList className="text-[15px] leading-relaxed" />
        <h3 className="font-['Bebas_Neue'] text-2xl tracking-wide text-[#9fe8ff]">Bets and cash-outs</h3>
        <ul className="flex list-disc flex-col gap-1.5 pl-5 text-[15px] leading-relaxed text-[#ece6ff]/85">
          <li>
            Pick a bet: {SERPENT.bets.join(', ')} PP (PP first, then P-PP). The most you can bet is {SERPENT.maxBet} PP. Then press any key, or tap the game or
            an arrow, to begin.
          </li>
          <li>
            <PayLine />
          </li>
          <li>
            When the run ends, cash it out (your bet back in the coins you paid, the rest in P-PP) or throw it away to keep the cash-out for a better run.
          </li>
          <li>
            {SERPENT.cashOutsPerDay} cash-outs a day, from 12:00. Once they&apos;re used, free play until 12:00: just for fun.
          </li>
          <li>Leaving the game mid-run loses the bet. A run ends after 20 minutes of play at most.</li>
          <li>
            Your followers hear about your cash-outs, and every member does when one pays {SERPENT.bigWinTimes}× your bet or more. A new longest length
            (yours, or the site&apos;s) goes to every member.
          </li>
        </ul>
        <h3 className="font-['Bebas_Neue'] text-2xl tracking-wide text-[#ffd166]">Endurance Mode</h3>
        <EnduranceList className="text-[15px] leading-relaxed" />
      </motion.section>
    </motion.div>
  )
}
