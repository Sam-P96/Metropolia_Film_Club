import MemberAvatar from '../profile/MemberAvatar'
import { CARD, HEADING } from './SerpentChrome'

// The site's best runs, longest first, on the start page.
export default function Leaderboard({ entries }) {
  return (
    <section aria-labelledby="serpent-best" className={`${CARD} flex flex-col gap-3`}>
      <h2 id="serpent-best" className={HEADING}>
        Longest serpents
      </h2>
      {entries.length === 0 ? (
        <p className="text-sm text-white/60">Nobody&apos;s slithered through yet. The first run sets the record.</p>
      ) : (
        <ol className="flex flex-col gap-2">
          {entries.map((entry, index) => (
            <li key={entry.user._id} className="flex items-center gap-3">
              <span className={`w-5 text-right font-bold tabular-nums ${index === 0 ? 'text-brand-gold' : 'text-white/50'}`}>{index + 1}</span>
              <MemberAvatar user={entry.user} size="sm" />
              <span className="min-w-0 flex-1 truncate text-white">{entry.user.username}</span>
              <span className="font-semibold text-[#9fe8ff] tabular-nums">Length {entry.length}</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}
