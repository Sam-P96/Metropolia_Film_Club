import { useSearchParams } from 'react-router-dom'
import useApi from '../hooks/useApi'
import { getComparable, getComparison } from '../services/picker'
import MemberAvatar from '../components/profile/MemberAvatar'
import { BackLink, Mini } from '../components/picker/PickerParts'
import { PLACE_COLOURS } from '../components/picker/pickerText'

// Favourite Film Picker's Compare: your ranking next to another member's,
// over the films you've both ranked only (all of them, or the MCU's), with
// how alike they are: the share of pairs of films you both put in the same
// order. Open once you've finished Rank All or Rank MCU; the members listed
// have too, and let you see their profile.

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

export default function FilmPickerCompare() {
  const [params, setParams] = useSearchParams()
  const withId = params.get('with')
  const scope = params.get('scope') === 'mcu' ? 'mcu' : 'all'
  const members = useApi(() => getComparable(), [])
  const comparison = useApi(() => getComparison(withId, scope), [withId, scope], { enabled: Boolean(withId) })
  const choose = (next) => setParams({ ...(next.with && { with: next.with }), ...(next.scope === 'mcu' && { scope: 'mcu' }) })

  const cmp = comparison.data
  const byId = new Map((cmp?.films ?? []).map((film) => [film.tmdbId, film]))
  const at = (order) => new Map(order.map((id, i) => [id, i]))

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-8 sm:py-12">
      <BackLink />
      <h1 className="mt-3 font-['Bebas_Neue'] text-4xl tracking-wide text-white sm:text-5xl">Compare your ranking</h1>
      <p className="mt-1 max-w-2xl text-white/60">Only films you&apos;ve both ranked count. Each list is that member&apos;s order for just those films.</p>

      {members.error ? (
        <p className="mt-6 text-red-300">{members.error.message}</p>
      ) : !members.data ? (
        <p className="mt-6 text-white/60">Loading…</p>
      ) : !members.data.length ? (
        <p className="mt-6 rounded-xl border border-white/10 bg-list p-4 text-white/70">
          Nobody else has finished Rank All or Rank MCU yet. Check back once someone has.
        </p>
      ) : (
        <>
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <label htmlFor="cmpWith" className="text-sm text-white/70">
              Compare with
            </label>
            <select
              id="cmpWith"
              value={withId ?? ''}
              onChange={(e) => choose({ with: e.target.value, scope })}
              className="rounded-lg border border-white/15 bg-list px-3 py-2 text-white"
            >
              <option value="" disabled>
                Pick a member
              </option>
              {members.data.map((row) => (
                <option key={row.user._id} value={row.user._id}>
                  {row.user.username} · {row.shared} films in common
                </option>
              ))}
            </select>
            <div className="inline-flex rounded-full border border-white/10 bg-list p-1" role="group" aria-label="Which films">
              {[
                ['all', 'All films'],
                ['mcu', 'MCU only'],
              ].map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  aria-pressed={scope === key}
                  onClick={() => choose({ with: withId, scope: key })}
                  className={`rounded-full px-4 py-1.5 text-sm font-semibold ${scope === key ? 'bg-brand-red text-white' : 'text-white/60'}`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {withId &&
            (comparison.error ? (
              <p className="mt-6 text-red-300">{comparison.error.message}</p>
            ) : !cmp ? (
              <p className="mt-6 text-white/60">Loading…</p>
            ) : (
              <section className="mt-6">
                <div className="flex flex-wrap items-center gap-4 rounded-2xl border border-brand-gold/40 bg-brand-gold/[0.07] p-5">
                  <span className="font-['Bebas_Neue'] text-6xl leading-none text-brand-gold">{cmp.agreement == null ? '–' : `${cmp.agreement}%`}</span>
                  <div>
                    <p className="font-semibold text-white">{verdict(cmp.agreement)}</p>
                    <p className="text-sm text-white/60">
                      Of every pair among your {cmp.mine.length} shared {scope === 'mcu' ? 'MCU ' : ''}films, the share you both put in the same order.
                    </p>
                  </div>
                </div>
                {cmp.mine.length > 0 && (
                  <div className="mt-5 grid gap-4 sm:grid-cols-2">
                    <Column who={cmp.me} order={cmp.mine} byId={byId} otherAt={at(cmp.theirs)} />
                    <Column who={cmp.them} order={cmp.theirs} byId={byId} otherAt={at(cmp.mine)} />
                  </div>
                )}
              </section>
            ))}
        </>
      )}
    </div>
  )
}
