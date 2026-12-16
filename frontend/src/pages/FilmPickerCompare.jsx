import { useSearchParams } from 'react-router-dom'
import useApi from '../hooks/useApi'
import { getComparable, getComparison } from '../services/picker'
import { BackLink } from '../components/picker/PickerParts'
import Comparison from '../components/picker/Comparison'
import PairList from '../components/picker/PairList'
import { getCurrentUser } from '../utils/currentUser'
import { byAgreement } from '../../../shared/picker/rules.js'

// Favourite Film Picker's Compare: your ranking next to another member's,
// over the films you've both ranked only (all of them, or the MCU's), with
// how alike they are: the share of pairs of films you both put in the same
// order. Open once you've finished Rank All or Rank MCU. A ranking only
// compares with a member who finished the same one (each row's `scopes`),
// and who lets you see their profile. Most alike first: you paired with
// each of them, 10 at a time, for the ranking picked (Rank All or Rank
// MCU); tapping a pair compares the two.

const SCOPES = [
  ['all', 'Rank All'],
  ['mcu', 'Rank MCU'],
]

export default function FilmPickerCompare() {
  const [params, setParams] = useSearchParams()
  const withId = params.get('with')
  const asked = params.get('scope') === 'mcu' ? 'mcu' : 'all'
  const members = useApi(() => getComparable(), [])
  const chosen = members.data?.find((row) => row.user._id === withId)
  // A ranking you've both finished: the one asked for if so, else the other.
  const scopes = chosen?.scopes ?? []
  const scope = scopes.includes(asked) ? asked : (scopes[0] ?? asked)
  const comparison = useApi(() => getComparison(withId, scope), [withId, scope], { enabled: Boolean(chosen) })
  const choose = (next) => setParams({ ...(next.with && { with: next.with }), ...(next.scope === 'mcu' && { scope: 'mcu' }) })

  const cmp = comparison.data
  const byId = new Map((cmp?.films ?? []).map((film) => [film.tmdbId, film]))
  const me = getCurrentUser()
  // You and each member who finished this ranking with you, most alike first.
  const pairs = (members.data ?? [])
    .filter((row) => row.scopes.includes(scope))
    .map((row) => ({ key: row.user._id, a: cmp?.me ?? me, b: row.user, agreement: row.agreement?.[scope] ?? null, shared: scope === 'mcu' ? row.sharedMcu : row.shared }))
    .sort(byAgreement)
  const scopeName = scope === 'mcu' ? 'Rank MCU' : 'Rank All'

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-8 sm:py-12">
      <BackLink />
      <h1 className="mt-3 font-['Bebas_Neue'] text-4xl tracking-wide text-white sm:text-5xl">Compare your ranking</h1>
      <p className="mt-1 max-w-2xl text-white/60">
        Compare a ranking you&apos;ve both finished: Rank All or Rank MCU. Only films you&apos;ve both ranked count, and each list is that member&apos;s
        order for just those films.
      </p>

      {members.error ? (
        <p className="mt-6 text-red-300">{members.error.message}</p>
      ) : !members.data ? (
        <p className="mt-6 text-white/60">Loading…</p>
      ) : !members.data.length ? (
        <p className="mt-6 rounded-xl border border-white/10 bg-list p-4 text-white/70">
          Nobody else has finished the same ranking as you yet. Check back once someone has.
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
                  {row.user.username} · {row.scopes.map((key) => SCOPES.find(([k]) => k === key)[1]).join(' & ')} · {row.shared} films in common
                </option>
              ))}
            </select>
            <div className="inline-flex rounded-full border border-white/10 bg-list p-1" role="group" aria-label="Which ranking">
              {SCOPES.map(([key, label]) => {
                const open = !chosen || scopes.includes(key)
                return (
                  <button
                    key={key}
                    type="button"
                    disabled={!open}
                    aria-pressed={scope === key}
                    title={open ? undefined : `You both need to finish ${label} to compare it.`}
                    onClick={() => choose({ with: withId, scope: key })}
                    className={`rounded-full px-4 py-1.5 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-35 ${scope === key ? 'bg-brand-red text-white' : 'text-white/60'}`}
                  >
                    {label}
                  </button>
                )
              })}
            </div>
          </div>

          <div className="mt-6">
            <PairList
              key={scope}
              pairs={pairs}
              selected={chosen ? withId : null}
              youId={me?._id}
              title={`Most alike · ${scopeName}`}
              empty={`Nobody else has finished ${scopeName} with you yet.`}
              onSelect={(pair) => choose({ with: pair.key, scope })}
            />
          </div>

          {withId && !chosen && <p className="mt-6 text-white/60">That member has no ranking you can compare with yet.</p>}
          {chosen &&
            (comparison.error ? (
              <p className="mt-6 text-red-300">{comparison.error.message}</p>
            ) : !cmp ? (
              <p className="mt-6 text-white/60">Loading…</p>
            ) : (
              <Comparison
                a={cmp.me}
                b={cmp.them}
                orderA={cmp.mine}
                orderB={cmp.theirs}
                byId={byId}
                agreement={cmp.agreement}
                what={`shared ${scope === 'mcu' ? 'MCU ' : ''}films`}
              />
            ))}
        </>
      )}
    </div>
  )
}
