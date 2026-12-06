import { useState } from 'react'
import MemberAvatar from '../profile/MemberAvatar'
import { CARD, HEADING } from './SerpentChrome'
import { clockText, payoutText } from '../../../../shared/serpent/rules.js'

const TAB = 'cursor-pointer rounded-full px-3 py-1 text-sm font-semibold transition'
const ON = 'bg-[#4cc9ff]/20 text-[#9fe8ff] ring-1 ring-[#4cc9ff]/60'
const OFF = 'text-white/60 hover:text-white'

function Rows({ rows, detail }) {
  return (
    <ol className="flex flex-col gap-2">
      {rows.map((row, index) => (
        <li key={row.user._id} className="flex items-center gap-3">
          <span className={`w-5 text-right font-bold tabular-nums ${index === 0 ? 'text-brand-gold' : 'text-white/50'}`}>{index + 1}</span>
          <MemberAvatar user={row.user} size="sm" />
          <span className="min-w-0 flex-1 truncate text-white">{row.user.username}</span>
          <span className="font-semibold text-[#9fe8ff] tabular-nums">{detail(row)}</span>
        </li>
      ))}
    </ol>
  )
}

// The site's longest serpents on the start page, with a toggle: All time
// (normal runs, one a member) or Endurance (this round of Endurance Mode:
// its pot, when it pays, and its standings, where ties go to whoever got
// there sooner). `initialTab`: which it opens on ('all' or 'endurance').
export default function Leaderboard({ entries, endurance, initialTab = 'all' }) {
  const [tab, setTab] = useState(initialTab)
  const showing = endurance && tab === 'endurance' ? 'endurance' : 'all'
  return (
    <section aria-labelledby="serpent-best" className={`${CARD} flex flex-col gap-3`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="serpent-best" className={HEADING}>
          Longest serpents
        </h2>
        {endurance && (
          <div role="group" aria-label="Which runs" className="flex gap-1">
            {[
              ['all', 'All time'],
              ['endurance', 'Endurance'],
            ].map(([key, label]) => (
              <button key={key} type="button" aria-pressed={showing === key} onClick={() => setTab(key)} className={`${TAB} ${showing === key ? ON : OFF}`}>
                {label}
              </button>
            ))}
          </div>
        )}
      </div>

      {showing === 'all' ? (
        entries.length === 0 ? (
          <p className="text-sm text-white/60">Nobody&apos;s slithered through yet. The first run sets the record.</p>
        ) : (
          <Rows rows={entries} detail={(row) => `Length ${row.length}`} />
        )
      ) : (
        <>
          <p className="text-sm text-[#ffe8b0]">
            Pot <b className="text-brand-gold tabular-nums">{endurance.pot.toLocaleString('en-US')} PP</b> · the longest serpent takes it{' '}
            {payoutText(endurance.round)}. Tied lengths: whoever got there sooner.
          </p>
          {endurance.standings.length === 0 ? (
            <p className="text-sm text-white/60">No Endurance runs this round yet. The first one&apos;s in the lead.</p>
          ) : (
            <Rows rows={endurance.standings} detail={(row) => `Length ${row.length} · ${clockText(row.reachTicks)}`} />
          )}
          {endurance.mine && endurance.mine.rank > endurance.standings.length && (
            <p className="text-sm text-white/70 tabular-nums">
              You&apos;re #{endurance.mine.rank}: length {endurance.mine.length} in {clockText(endurance.mine.reachTicks)}.
            </p>
          )}
          {endurance.last && (
            <p className="text-xs text-white/50">
              Last round: {endurance.last.winner.username} took {endurance.last.pot.toLocaleString('en-US')} PP with length {endurance.last.length}.
            </p>
          )}
        </>
      )}
    </section>
  )
}
