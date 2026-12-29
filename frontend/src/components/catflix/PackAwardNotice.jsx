import { useCallback, useState } from 'react'
import { Link } from 'react-router-dom'
import PackOpener from './PackOpener'
import { getCatflixMe } from '../../services/catflix'
import { timeAgo } from '../../utils/timeAgo'
import { CATFLIX } from '../../../../shared/catflix/rules.js'
import { ticketType } from '../../../../shared/scratch/tickets.js'

const GOLD = 'inline-flex min-h-11 items-center gap-2 rounded-xl bg-brand-gold px-4 font-bold text-ink transition hover:brightness-110 disabled:cursor-default disabled:opacity-50'
const QUIET = 'inline-flex min-h-11 items-center gap-2 rounded-xl border border-brand-gold/60 px-4 font-semibold text-brand-gold transition hover:bg-brand-gold/10'

// "Black & Gold Pack" -> "Black & Gold Spell Pack".
const packName = (kind) => (CATFLIX.packs[kind]?.name ?? 'Booster Pack').replace(/Pack$/, 'Spell Pack')

// The pack itself, in black and gold: foil, a gold ring, and how many cards.
function PackArt({ kind }) {
  const cards = CATFLIX.packs[kind]?.cards ?? 1
  // White & Gold is pale, so its gold is a deeper one.
  const light = kind === 'whiteGold'
  const foil = {
    blackGold: 'border-brand-gold bg-linear-to-br from-black via-[#2a2108] to-black',
    whiteGold: 'border-[#b8902e] bg-linear-to-br from-[#d8cfb8] via-[#f6f1e4] to-[#d8cfb8]',
    rainbow: 'border-brand-gold bg-[linear-gradient(135deg,#c2334d,#c98a1f,#a8b520,#2e9e5b,#2a7fc4,#7a3fc4)]',
    glitch: 'border-[#19e6ff] bg-[repeating-linear-gradient(180deg,#0c1022_0_2px,#151a38_2px_4px)] shadow-[-3px_0_14px_rgba(25,230,255,0.55),3px_0_14px_rgba(255,47,179,0.55)]',
  }
  // The Glitch Pack: white, with the Glitch username effect's cyan and magenta (components/cosmetics/cosmetics.css).
  const glitch = kind === 'glitch'
  const gold = glitch ? 'border-[#19e6ff] text-[#f2f6ff]' : light ? 'border-[#8a6a1a] text-[#8a6a1a]' : 'border-brand-gold text-brand-gold'
  const glitchText = (text) =>
    glitch ? { className: 'cos-name cos-n-glitch', 'data-text': text, style: { '--c1': '#f2f6ff', '--c2': '#19e6ff', '--c3': '#ff2fb3' } } : {}
  return (
    <div
      aria-hidden="true"
      className={`relative flex h-28 w-20 shrink-0 flex-col items-center justify-center gap-1 rounded-lg border-2 ${glitch ? '' : 'shadow-[0_0_24px_rgba(250,188,63,0.45)]'} ${
        foil[kind] ?? 'border-brand-gold/70 bg-linear-to-br from-[#3b2a63] via-[#24124a] to-[#3b2a63]'
      }`}
    >
      <span className={`flex size-9 items-center justify-center rounded-full border-2 text-lg ${gold}`}>✦</span>
      <span className={`font-['Bebas_Neue'] text-xs tracking-[0.2em] ${gold}`}>
        <span {...glitchText('SPELL PACK')}>SPELL PACK</span>
      </span>
      {cards > 1 && (
        <span className={`absolute top-1 right-1.5 font-['Bebas_Neue'] text-sm ${light ? 'text-[#5a3a0a]' : glitch ? 'text-[#f2f6ff]' : 'text-[#ffe9a8]'}`}>
          <span {...glitchText(`×${cards}`)}>×{cards}</span>
        </span>
      )}
    </div>
  )
}

// A Catflix No Chill booster pack an admin gave them (backend/utils/catflix/
// awards.js), for attending an event (`item.eventTitle`) or from the admin
// panel: Open Now opens one right here, the game's own way (PackOpener),
// while they have any of that kind left; Go To Pet Room is the game's Pet
// room. `item.pack`: { kind, unopened }. An event's award comes with more,
// all in this one box: `item.ppp` P-PP, and `item.freePlay`, the Box Office
// Scratch ticket it gave a FREE PLAY of (Go To Box Office Scratch plays
// it). Older awards had neither, and say it in one line as before. And
// Football Mode's watch streak (`item.type` "footballStreak"): the pack
// for watching it a while a day, days in a row, with Watch Football Mode
// in place of Go To Pet Room.
export default function PackAwardNotice({ item }) {
  const { kind } = item.pack
  const streak = item.type === 'footballStreak'
  const { minutes, days } = CATFLIX.football.watchStreak
  const [unopened, setUnopened] = useState(item.pack.unopened ?? 0)
  const [opening, setOpening] = useState(false)
  const admin = item.actors[0]
  const name = packName(kind)
  const freePlay = item.freePlay ? ticketType(item.freePlay) : null
  // An event's award with more than the pack: listed, one line each.
  const listed = Boolean(item.eventTitle) && (item.ppp > 0 || Boolean(freePlay))

  // Back from the pack: how many of that kind they have now.
  const closed = useCallback(() => {
    setOpening(false)
    getCatflixMe()
      .then((me) => setUnopened(me.player?.packs?.[kind] ?? 0))
      .catch(() => {})
  }, [kind])

  return (
    <article className="relative overflow-hidden rounded-2xl border-2 border-brand-gold bg-linear-to-br from-black via-[#17130a] to-black p-5 shadow-[0_0_30px_rgba(250,188,63,0.35)] sm:p-6">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <h2 className="font-['Bebas_Neue'] text-xl tracking-[0.15em] text-brand-gold">
          {streak ? `Football Mode: ${days} days in a row` : listed ? 'Your reward for attending' : 'Catflix No Chill: a present'}
        </h2>
        <span className="text-xs text-white/45">{timeAgo(item.at)}</span>
      </div>
      <div className="flex items-center gap-5">
        <PackArt kind={kind} />
        <div className="min-w-0 flex-1">
          {streak ? (
            <>
              <p className="text-lg text-white/90">
                You watched Football Mode {minutes} minutes a day, {days} days in a row: here’s a free <strong className="text-brand-gold">{name}</strong>.
              </p>
              <p className="mt-1 text-sm text-white/60">One a week: watch {days} days in a row again next week for another.</p>
            </>
          ) : listed ? (
            <>
              <p className="text-lg text-white/90">
                For attending <strong className="text-white">{item.eventTitle}</strong>, you have received:
              </p>
              <ul className="mt-2 flex flex-col gap-1 text-white/90">
                <li className="flex gap-2">
                  <span aria-hidden="true" className="text-brand-gold">✦</span>
                  <span>
                    A <strong className="text-brand-gold">{name}</strong> for Catflix No Chill
                  </span>
                </li>
                {item.ppp > 0 && (
                  <li className="flex gap-2">
                    <span aria-hidden="true" className="text-brand-gold">✦</span>
                    <strong className="text-brand-gold">{item.ppp.toLocaleString('en-US')} P-PP</strong>
                  </li>
                )}
                {freePlay && (
                  <li className="flex gap-2">
                    <span aria-hidden="true" className="text-brand-gold">✦</span>
                    <span>
                      A <strong className="text-brand-gold">FREE PLAY {freePlay.name} ticket</strong> for Box Office Scratch
                    </span>
                  </li>
                )}
              </ul>
            </>
          ) : (
            <p className="text-lg text-white/90">
              You have received a <strong className="text-brand-gold">{name}</strong>
              {item.eventTitle ? (
                <>
                  {' '}
                  for attending <strong className="text-white">{item.eventTitle}</strong>
                </>
              ) : (
                <> from {admin ? <span className="font-semibold text-white">{admin.username}</span> : 'an admin'}</>
              )}
              .
            </p>
          )}
          <div className="mt-4 flex flex-wrap gap-2">
            <button type="button" onClick={() => setOpening(true)} disabled={unopened < 1} className={GOLD} title={unopened < 1 ? 'Opened: no packs like it left' : undefined}>
              {unopened < 1 ? 'Opened' : 'Open Now'}
            </button>
            {streak ? (
              <Link to="/games/catflix#football" className={QUIET}>
                Watch Football Mode
              </Link>
            ) : (
              <Link to="/games/catflix#pet" className={QUIET}>
                Go To Pet Room
              </Link>
            )}
            {freePlay && (
              <Link to="/games/scratch" className={QUIET}>
                Go To Box Office Scratch
              </Link>
            )}
          </div>
        </div>
      </div>
      {opening && <PackOpener kind={kind} onClose={closed} />}
    </article>
  )
}
