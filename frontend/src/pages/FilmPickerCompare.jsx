import { useSearchParams } from 'react-router-dom'
import useApi from '../hooks/useApi'
import { getComparable, getComparePairs, getComparison } from '../services/picker'
import { BackLink } from '../components/picker/PickerParts'
import Comparison from '../components/picker/Comparison'
import PairList from '../components/picker/PairList'
import { getCurrentUser } from '../utils/currentUser'

// Favourite Film Picker's Compare: your ranking next to another member's,
// over the films you've both ranked only (all of them, or the MCU's), with
// how alike they are: the share of pairs of films you both put in the same
// order. Open once you've finished Rank All or Rank MCU. A ranking only
// compares with a member who finished the same one (each row's `scopes`),
// and who lets you see their profile. Most alike first: every two of you
// (yours and other members' pairs), 10 at a time, for the ranking picked
// (Rank All or Rank MCU); tapping a pair compares the two right under it.
// ?with=<id>: you and that member; ?with=<id>&and=<id>: two others.

const SCOPES = [
  ['all', 'Rank All'],
  ['mcu', 'Rank MCU'],
]

export default function FilmPickerCompare() {
  const [params, setParams] = useSearchParams()
  const withId = params.get('with')
  const andId = params.get('and')
  const asked = params.get('scope') === 'mcu' ? 'mcu' : 'all'
  const members = useApi(() => getComparable(), [])
  // You and one member (?with=): a ranking you've both finished, the one
  // asked for if so, else the other.
  const chosen = andId ? null : members.data?.find((row) => row.user._id === withId)
  const scopes = chosen?.scopes ?? []
  const scope = scopes.includes(asked) ? asked : (scopes[0] ?? asked)
  const choose = (next) =>
    setParams({ ...(next.with && { with: next.with }), ...(next.and && { and: next.and }), ...(next.scope === 'mcu' && { scope: 'mcu' }) })

  // Every two of you who finished this ranking, most alike first. Yours
  // have "You" first, keyed by the other member; two others' by both.
  const me = getCurrentUser()
  const list = useApi(() => getComparePairs(scope), [scope], { enabled: Boolean(members.data?.length) })
  const userBy = new Map((list.data?.users ?? []).map((user) => [user._id, user]))
  const pairs = (list.data?.pairs ?? [])
    .filter((pair) => userBy.has(pair.a) && userBy.has(pair.b))
    .map((pair) => (pair.b === me?._id ? { ...pair, a: pair.b, b: pair.a } : pair))
    .map((pair) => ({ ...pair, key: pair.a === me?._id ? pair.b : `${pair.a}:${pair.b}`, ids: [pair.a, pair.b], a: userBy.get(pair.a), b: userBy.get(pair.b) }))
  const open = withId ? pairs.find((pair) => (andId ? pair.key === `${withId}:${andId}` || pair.key === `${andId}:${withId}` : pair.key === withId)) : null
  const others = Boolean(open && open.ids[0] !== me?._id)
  const comparison = useApi(() => (others ? getComparison(open.ids[0], scope, open.ids[1]) : getComparison(open.key, scope)), [open?.key, scope], {
    enabled: Boolean(open),
  })
  const tap = (pair) => {
    if (pair.key === open?.key) choose({ scope })
    else if (pair.ids[0] === me?._id) choose({ with: pair.key, scope })
    else choose({ with: pair.ids[0], and: pair.ids[1], scope })
  }

  const cmp = comparison.data
  const byId = new Map((cmp?.films ?? []).map((film) => [film.tmdbId, film]))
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
              value={(!andId && withId) || ''}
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
            {list.error ? (
              <p className="text-red-300">{list.error.message}</p>
            ) : !list.data ? (
              <p className="text-white/60">Loading…</p>
            ) : (
              <PairList
                key={scope}
                pairs={pairs}
                selected={open?.key ?? null}
                youId={me?._id}
                title={`Most alike · ${scopeName}`}
                empty={`Nobody else has finished ${scopeName} with you yet.`}
                onSelect={tap}
              >
                {comparison.error ? (
                  <p className="text-red-300">{comparison.error.message}</p>
                ) : !cmp ? (
                  <p className="py-2 text-white/60">Loading…</p>
                ) : (
                  <Comparison
                    a={cmp.me}
                    b={cmp.them}
                    orderA={cmp.mine}
                    orderB={cmp.theirs}
                    byId={byId}
                    agreement={cmp.agreement}
                    what={`shared ${scope === 'mcu' ? 'MCU ' : ''}films`}
                    className=""
                  />
                )}
              </PairList>
            )}
          </div>

          {withId && list.data && !open && (
            <p className="mt-6 text-white/60">{andId ? "Those two members' rankings aren't here to compare." : 'That member has no ranking you can compare with yet.'}</p>
          )}
        </>
      )}
    </div>
  )
}
