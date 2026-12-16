import { useState } from 'react'
import MemberAvatar from '../profile/MemberAvatar'

// A list of pairs of members and how alike their rankings are, most alike
// first, PAGE at a time with "Show more" for the next PAGE. Compare
// (pages/FilmPickerCompare.jsx) pairs you with each member; Rank With
// Friends (pages/FilmPickerFriends.jsx) pairs every two players. Tapping a
// pair shows the two rankings side by side.
//   pairs     [{ key, a, b (members, `a` "You" if `youId` is theirs),
//             agreement (0 to 100, or null), shared (films in common) }],
//             in order
//   selected  the key of the pair being shown
//   onSelect  (pair)

const PAGE = 10

// The bar's colour, by how alike.
const tone = (score) => (score == null ? 'bg-white/20' : score >= 70 ? 'bg-brand-gold' : score >= 45 ? 'bg-brand-orange' : 'bg-brand-red')

function Name({ user, youId }) {
  const you = youId && user?._id === youId
  return <span className={`truncate font-semibold ${you ? 'text-brand-gold' : 'text-white'}`}>{you ? 'You' : (user?.username ?? 'A former member')}</span>
}

export default function PairList({ pairs, selected = null, onSelect, youId = null, title = 'Most alike', empty = 'No pairs yet.' }) {
  const [shown, setShown] = useState(PAGE)
  if (!pairs.length) return <p className="rounded-xl border border-white/10 bg-list p-4 text-sm text-white/60">{empty}</p>

  return (
    <section aria-label={title}>
      <h2 className="mb-2 font-['Bebas_Neue'] text-2xl tracking-wide text-white">{title}</h2>
      <ol className="grid gap-1.5">
        {pairs.slice(0, shown).map((pair, i) => {
          const active = pair.key === selected
          return (
            <li key={pair.key}>
              <button
                type="button"
                onClick={() => onSelect(pair)}
                aria-pressed={active}
                className={`grid w-full grid-cols-[1.75rem_auto_minmax(0,1fr)_auto] items-center gap-2 rounded-xl border px-2 py-2 text-left text-sm transition sm:gap-3 sm:px-3 ${
                  active ? 'border-brand-gold/70 bg-brand-gold/10' : 'border-white/10 bg-list hover:border-white/25'
                }`}
              >
                <span className="text-center font-['Bebas_Neue'] text-lg text-white/50">{i + 1}</span>
                <span className="flex -space-x-2" aria-hidden="true">
                  <MemberAvatar user={pair.a} size="sm" />
                  <MemberAvatar user={pair.b} size="sm" />
                </span>
                <span className="min-w-0">
                  <span className="flex min-w-0 items-center gap-1">
                    <Name user={pair.a} youId={youId} />
                    <span className="text-white/40">&amp;</span>
                    <Name user={pair.b} youId={youId} />
                  </span>
                  <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-white/10">
                    <span className={`block h-full rounded-full ${tone(pair.agreement)}`} style={{ width: `${pair.agreement ?? 0}%` }} />
                  </span>
                  <span className="mt-0.5 block text-xs text-white/50">
                    {pair.shared} {pair.shared === 1 ? 'film' : 'films'} in common
                  </span>
                </span>
                <span className="font-['Bebas_Neue'] text-3xl leading-none text-brand-gold">{pair.agreement == null ? '–' : `${pair.agreement}%`}</span>
              </button>
            </li>
          )
        })}
      </ol>
      {pairs.length > shown && (
        <button type="button" onClick={() => setShown(shown + PAGE)} className="mt-2 rounded-full border border-white/15 px-4 py-2 text-sm font-semibold text-white hover:border-brand-gold/60 hover:text-brand-gold">
          Show more ({Math.min(PAGE, pairs.length - shown)} of {pairs.length - shown})
        </button>
      )}
    </section>
  )
}
