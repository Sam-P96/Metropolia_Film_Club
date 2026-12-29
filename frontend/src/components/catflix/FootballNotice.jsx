import { Link } from 'react-router-dom'
import PetSprite from './PetSprite'
import { timeAgo } from '../../utils/timeAgo'

const BUTTON = 'inline-flex min-h-11 items-center gap-2 rounded-xl bg-brand-gold px-4 font-bold text-ink transition hover:brightness-110'
const CARD = 'relative overflow-hidden rounded-2xl border border-white/10 bg-plum/40 p-5 shadow-xl shadow-black/40 backdrop-blur-md sm:p-6'

// Catflix No Chill's Football Mode (backend/utils/notify.js
// noteFootballGoal): their cat's team scored. One notification each, not
// one a goal: it grows with every goal (`item.amount`: all the P-PP goals
// have paid them; `item.football`: the latest goal, and how many in all),
// and only comes back to the top once an hour. The cat plays its happy
// animation. `item.catflix`: { pet, petName, skinId }.
export default function FootballNotice({ item }) {
  const { petName, skinId } = item.catflix ?? {}
  const f = item.football ?? {}
  const goals = f.goals ?? 1
  const total = (item.amount ?? 0).toLocaleString('en-US')
  const last = (f.last ?? 0).toLocaleString('en-US')
  const score = Array.isArray(f.score) && f.score.length === 2 ? `${f.score[0]}–${f.score[1]}` : null

  return (
    <article className={`${CARD} shadow-[0_0_26px_rgba(110,231,183,0.25)]`}>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <h2 className="font-['Bebas_Neue'] text-xl tracking-[0.15em] text-brand-gold">Catflix No Chill: Football Mode</h2>
        <span className="text-xs text-white/45">{timeAgo(f.lastAt ?? item.at)}</span>
      </div>
      <div className="flex items-center gap-4">
        {skinId && <PetSprite skinId={skinId} state="love" size={88} label={`${petName}, happy`} className="shrink-0" />}
        <div className="min-w-0 flex-1">
          <p className="text-lg text-white/90">
            ⚽ {petName ? `${petName}’s` : 'Your cat’s'} team scored{f.map ? ` in the ${f.map}` : ''}
            {score ? `, ${score}` : ''}
            {f.scorer ? (f.own ? ` (an own goal by ${f.scorer})` : ` (${f.scorer} scored)`) : ''}.
          </p>
          {item.amount > 0 ? (
            <>
              <p className="font-['Bebas_Neue'] text-4xl leading-none tracking-wide text-[#9be564]">+{total} P-PP</p>
              <p className="mt-1 text-sm text-white/60">
                {goals === 1 ? 'From 1 goal' : `From ${goals.toLocaleString('en-US')} goals`}, the latest +{last} P-PP. Every goal your cat’s team scores pays you 1% of your daily
                PP for each member watching it, watching or not.
              </p>
            </>
          ) : (
            <p className="mt-1 text-sm text-white/60">
              Every goal pays the team 1% of their daily PP for each member watching. Write reviews to earn daily PP, and your cat’s goals are worth something too.
            </p>
          )}
          <Link to="/games/catflix#football" className={`${BUTTON} mt-4`}>
            Watch Football Mode
          </Link>
        </div>
      </div>
    </article>
  )
}
