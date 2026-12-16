import MemberAvatar from '../profile/MemberAvatar'
import { Mini } from './PickerParts'
import { PLACE_COLOURS } from './pickerText'

// Two members' rankings side by side, over the films both have ranked,
// with how alike they are: the share of pairs of films they both put in the
// same order. Compare (pages/FilmPickerCompare.jsx) and Rank With Friends
// (pages/FilmPickerFriends.jsx) both show it.
//   a, b          the members
//   orderA/B      their orders of the films in common, #1 first
//   byId          the films, by TMDB id
//   agreement     0 to 100, or null with fewer than 2 films in common
//   what          the films, in a few words ("shared MCU films")
//   className     its spacing

function verdict(score) {
  if (score == null) return 'Not enough films in common yet.'
  if (score >= 85) return 'Practically the same taste.'
  if (score >= 70) return 'Very alike.'
  if (score >= 55) return 'More alike than not.'
  if (score >= 45) return 'A coin flip.'
  if (score >= 30) return 'Mostly different.'
  return 'Opposites.'
}

function Column({ who, order, byId, otherAt }) {
  return (
    <div className="min-w-0">
      <div className="mb-2 flex items-center gap-2">
        <MemberAvatar user={who} size="sm" />
        <span className="truncate font-semibold text-white">{who?.username}</span>
      </div>
      <ol className="grid gap-1">
        {order.map((id, i) => {
          const film = byId.get(id)
          const diff = otherAt.get(id) - i
          return (
            <li key={id} className="grid grid-cols-[1.5rem_1.5rem_1fr_auto] items-center gap-1.5 rounded-lg bg-white/[0.03] px-1 py-1 text-xs sm:text-sm">
              <span className={`text-center font-['Bebas_Neue'] text-base ${PLACE_COLOURS[i] ?? 'text-white/50'}`}>{i + 1}</span>
              <Mini film={film} className="w-6" />
              <span className="truncate text-white/90">{film?.title}</span>
              <span className={`text-[11px] ${diff === 0 ? 'text-emerald-300' : 'text-white/40'}`} title="Their place for it">
                {diff === 0 ? '=' : `#${otherAt.get(id) + 1}`}
              </span>
            </li>
          )
        })}
      </ol>
    </div>
  )
}

const placesOf = (order) => new Map(order.map((id, i) => [id, i]))

export default function Comparison({ a, b, orderA, orderB, byId, agreement, what = 'shared films', className = 'mt-6' }) {
  return (
    <section className={className}>
      <div className="flex flex-wrap items-center gap-4 rounded-2xl border border-brand-gold/40 bg-brand-gold/[0.07] p-5">
        <span className="font-['Bebas_Neue'] text-6xl leading-none text-brand-gold">{agreement == null ? '–' : `${agreement}%`}</span>
        <div>
          <p className="font-semibold text-white">{verdict(agreement)}</p>
          <p className="text-sm text-white/60">
            Of every pair among the {orderA.length} {what}, the share both put in the same order.
          </p>
        </div>
      </div>
      {orderA.length > 0 && (
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <Column who={a} order={orderA} byId={byId} otherAt={placesOf(orderB)} />
          <Column who={b} order={orderB} byId={byId} otherAt={placesOf(orderA)} />
        </div>
      )}
    </section>
  )
}
