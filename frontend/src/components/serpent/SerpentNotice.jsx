import { Link } from 'react-router-dom'
import MemberAvatar from '../profile/MemberAvatar'
import { SerpentLogo } from './SerpentChrome'
import { timeAgo } from '../../utils/timeAgo'

const BUTTON = 'inline-flex min-h-11 items-center gap-2 rounded-xl border border-[#7b5cff] bg-[#2b1f63] px-4 font-bold text-[#e6dcff] transition hover:bg-[#3a2b80]'
// Deep space: violet into night blue, with a faint field of stars.
const SPACE =
  'relative overflow-hidden rounded-2xl border-2 border-[#7b5cff] bg-[linear-gradient(160deg,#120a2e_0%,#1a0b3d_50%,#0b2440_100%)] p-5 shadow-xl shadow-black/40 sm:p-6 before:pointer-events-none before:absolute before:inset-0 before:bg-[radial-gradient(circle,rgba(255,255,255,0.18)_1px,transparent_1.5px)] before:bg-[length:22px_22px] before:opacity-40 before:content-[""]'

// A Wormhole Serpent notification (backend/utils/notify.js), like Forrest
// Bounce's:
//   serpentCashOut  someone you follow cashed a run out: what they won or lost
//   serpentBigWin   someone cashed out 5 times their bet or more (to
//                   everyone, glowing)
//   serpentBest     someone beat their own longest length (to everyone)
//   serpentRecord   someone beat the site's longest (to everyone)
//   serpentEndurance  someone won an Endurance Mode round's pot (`item.amount`,
//                   to everyone, glowing)
// `item.serpent`: { bet, length, net, previous, players (Endurance) }.
export default function SerpentNotice({ item }) {
  const player = item.actors[0]
  const { bet, length, net, previous } = item.serpent
  const name = (
    <Link to={`/users/${player._id}`} className="font-semibold text-white hover:text-[#9fe8ff]">
      {player.username}
    </Link>
  )
  const record = item.type === 'serpentRecord'
  const cashOut = item.type === 'serpentCashOut' || item.type === 'serpentBigWin'
  const endurance = item.type === 'serpentEndurance'
  const glowing = record || endurance || item.type === 'serpentBigWin'

  let heading
  let line
  let big = null
  if (cashOut) {
    heading = item.type === 'serpentBigWin' ? 'Wormhole Serpent: big win' : 'Wormhole Serpent: cashed out'
    const verb = net > 0 ? `and won ${net} PP` : net < 0 ? `and lost ${0 - net} PP` : 'and broke even'
    line = (
      <>
        {name} cashed out a {bet} PP run {verb}.
      </>
    )
    big = (
      <p className={`font-['Bebas_Neue'] text-4xl leading-none tracking-wide ${net >= 0 ? 'text-[#9fe8ff]' : 'text-[#ffb36b]'}`}>
        {net > 0 ? `+${net}` : net < 0 ? `−${0 - net}` : '±0'}
      </p>
    )
  } else if (endurance) {
    const players = item.serpent.players ?? 0
    heading = 'Wormhole Serpent: Endurance Mode pot won'
    line = (
      <>
        {name} grew the longest serpent of the round{players > 1 ? `, ahead of ${players - 1} other${players === 2 ? '' : 's'}` : ''}, and took the pot!
      </>
    )
    big = <p className="font-['Bebas_Neue'] text-4xl leading-none tracking-wide text-brand-gold">+{(item.amount ?? 0).toLocaleString('en-US')} P-PP</p>
  } else if (record) {
    heading = 'Wormhole Serpent: new site record'
    line = (
      <>
        {name} grew the longest serpent on the site: length {length}
        {previous > 0 ? `, beating their old best of ${previous}` : ''}!
      </>
    )
  } else {
    heading = 'Wormhole Serpent: new personal best'
    line = (
      <>
        {name} beat their best: length {length}, up from {previous}.
      </>
    )
  }

  return (
    <article className={`${SPACE} ${glowing ? 'shadow-[0_0_28px_rgba(76,201,255,0.45)]' : ''}`}>
      <div className="relative">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <SerpentLogo size={20} />
          <h2 className={`font-['Bebas_Neue'] text-xl tracking-[0.15em] ${glowing ? 'text-brand-gold' : 'text-[#9fe8ff]'}`}>{heading}</h2>
          <span className="text-xs text-[#c9bfff]/60">{timeAgo(item.at)}</span>
        </div>
        <div className="flex items-start gap-4">
          <Link to={`/users/${player._id}`} className="shrink-0" aria-hidden="true" tabIndex={-1}>
            <MemberAvatar user={player} size="lg" />
          </Link>
          <div className="min-w-0 flex-1">
            <p className="text-lg text-[#ece6ff]">{line}</p>
            {big}
            <p className="mt-1 text-sm text-[#c9bfff]/75">
              Longest length {length}
              {cashOut && ` · ${item.amount ?? 0} PP back`}
            </p>
            <Link to="/games/wormhole-serpent" className={`${BUTTON} mt-4`}>
              Play Wormhole Serpent
            </Link>
          </div>
        </div>
      </div>
    </article>
  )
}
