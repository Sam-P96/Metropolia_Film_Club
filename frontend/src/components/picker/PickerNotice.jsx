import { Link } from 'react-router-dom'
import MemberAvatar from '../profile/MemberAvatar'
import { Mini, PickerLogo } from './PickerParts'
import { PLACE_COLOURS } from './pickerText'
import { timeAgo } from '../../utils/timeAgo'

// A Favourite Film Picker notification (backend/utils/notify.js
// notePickerDone): a friend finished their Rank All or Rank MCU.
// `item.picker`: { scope, films, shown, top }. Their ranking (their top 5)
// only shows if you've finished the same one ("ranking"); if not
// ("locked") it's hidden: finish yours and compare! "gone": their ranking
// isn't finished or open to you any more.

const NAMES = { all: 'Rank All', mcu: 'Rank MCU' }
const BUTTON = 'inline-flex min-h-11 items-center rounded-xl bg-brand-gold px-4 font-bold text-[#1a1300] transition hover:bg-white'

export default function PickerNotice({ item }) {
  const friend = item.actors[0]
  const { scope, films, shown, top } = item.picker
  const name = NAMES[scope] ?? NAMES.all
  const play = `/games/favourite-film-picker/play/${scope}`

  return (
    <article className="relative overflow-hidden rounded-2xl border-2 border-brand-gold/50 bg-[linear-gradient(150deg,#3a0f1c_0%,#1a1024_50%,#0f1f45_100%)] p-5 shadow-xl shadow-black/40 sm:p-6">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <PickerLogo size={22} />
        <h2 className="font-['Bebas_Neue'] text-xl tracking-[0.15em] text-brand-gold">Favourite Film Picker: {name} finished</h2>
        <span className="text-xs text-white/50">{timeAgo(item.at)}</span>
      </div>
      <div className="flex items-start gap-4">
        <Link to={`/users/${friend._id}`} className="shrink-0" aria-hidden="true" tabIndex={-1}>
          <MemberAvatar user={friend} size="lg" />
        </Link>
        <div className="min-w-0 flex-1">
          <p className="text-lg text-white">
            Your friend{' '}
            <Link to={`/users/${friend._id}`} className="font-semibold hover:text-brand-gold">
              {friend.username}
            </Link>{' '}
            finished their {name}
            {films > 0 ? `: ${films} films, ranked from #1 to last` : ''}!
          </p>

          {shown === 'ranking' && (
            <>
              <ol className="mt-3 flex gap-2" aria-label={`${friend.username}'s top ${top.length}`}>
                {top.map((film, i) => (
                  <li key={film.tmdbId} className="w-12 sm:w-14">
                    <Mini film={film} className="w-full" />
                    <span className={`mt-0.5 block text-center font-['Bebas_Neue'] text-base ${PLACE_COLOURS[i] ?? 'text-white/60'}`}>#{i + 1}</span>
                  </li>
                ))}
              </ol>
              <Link to={`/games/favourite-film-picker/compare?with=${friend._id}${scope === 'mcu' ? '&scope=mcu' : ''}`} className={`${BUTTON} mt-3`}>
                Compare your rankings
              </Link>
            </>
          )}

          {shown === 'locked' && (
            <>
              <div className="mt-3 flex gap-2" aria-hidden="true">
                {Array.from({ length: 5 }, (_, i) => (
                  <span key={i} className="grid aspect-[2/3] w-12 place-items-center rounded border border-dashed border-white/25 bg-[repeating-linear-gradient(45deg,#ffffff0d_0_4px,transparent_4px_8px)] text-sm sm:w-14">
                    🔒
                  </span>
                ))}
              </div>
              <p className="mt-2 text-sm text-white/70">
                Their ranking stays hidden until you finish your {name}. Complete yours and compare!
              </p>
              <Link to={play} className={`${BUTTON} mt-3`}>
                Finish your {name}
              </Link>
            </>
          )}

          {shown === 'gone' && <p className="mt-2 text-sm text-white/50">Their ranking isn&apos;t open to compare any more.</p>}
        </div>
      </div>
    </article>
  )
}
