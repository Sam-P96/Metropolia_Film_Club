import { Link } from 'react-router-dom'
import { timeAgo } from '../../utils/timeAgo'

const BUTTON = 'inline-flex min-h-11 items-center gap-2 rounded-xl bg-brand-gold px-4 font-bold text-ink transition hover:brightness-110'
const CARD = 'relative overflow-hidden rounded-2xl border border-white/10 bg-plum/40 p-5 shadow-xl shadow-black/40 backdrop-blur-md sm:p-6'

// "Saara", "Saara and Noora", "Saara, Noora and 2 others".
function nameList(names) {
  if (names.length <= 2) return names.join(' and ')
  const rest = names.length - 2
  return `${names.slice(0, 2).join(', ')} and ${rest} other${rest === 1 ? '' : 's'}`
}

// Catflix No Chill's Football Mode (backend/utils/notify.js
// noteFootballWatching): someone started watching, so come and watch with
// them: every goal pays its team 1% of their daily PP for each member
// watching it. One each, back to the top at most once an hour.
// `item.actors[0]`: the latest to start watching; `item.watching`: the
// names of everyone watching right now (not the reader; none once they've
// all gone); `item.share`: what a goal would pay with the reader there too.
export default function FootballWatchNotice({ item }) {
  const who = item.actors?.[0]?.username ?? 'Someone'
  const watching = item.watching ?? []
  const live = watching.length > 0
  const percent = Math.round((item.share ?? 0.01) * 100)

  return (
    <article className={`${CARD} ${live ? 'shadow-[0_0_26px_rgba(250,188,63,0.3)]' : ''}`}>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <h2 className="font-['Bebas_Neue'] text-xl tracking-[0.15em] text-brand-gold">Catflix No Chill: Football Mode</h2>
        {live && <span className="rounded-full bg-[#e5484d] px-2 py-0.5 text-[11px] font-bold tracking-wider text-white">LIVE</span>}
        <span className="text-xs text-white/45">{timeAgo(item.at)}</span>
      </div>
      <p className="text-lg text-white/90">
        <span aria-hidden="true">👀 </span>
        {live ? (
          <>
            <strong className="text-white">{nameList(watching)}</strong> {watching.length === 1 ? 'is' : 'are'} watching Football Mode right now.
          </>
        ) : (
          <>
            <strong className="text-white">{who}</strong> was watching Football Mode.
          </>
        )}
      </p>
      <p className="mt-1 text-sm text-white/60">
        {live
          ? `Come and watch together: every goal pays its team 1% of their daily PP for each member watching, so ${percent}% with you there.`
          : 'Nobody’s watching right now. Open it, and everyone else is asked to come and watch with you: every goal pays its team 1% of their daily PP for each member watching.'}
      </p>
      <Link to="/games/catflix#football" className={`${BUTTON} mt-4`}>
        {live ? 'Watch Together' : 'Watch Football Mode'}
      </Link>
    </article>
  )
}
