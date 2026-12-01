import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import PetSprite from '../components/catflix/PetSprite'
import { favouriteCatflixCard, getCatflixCollection, getCatflixForms } from '../services/catflix'
import { CATFLIX, RARITY_COLORS } from '../../../shared/catflix/rules.js'

// Highest first: Legendary at the top.
const RARITIES = [...CATFLIX.rarities].reverse()
const rarityRank = (rarity) => {
  const at = RARITIES.indexOf(rarity)
  return at < 0 ? RARITIES.length : at
}
const rarityName = (rarity) => (rarity ? rarity[0].toUpperCase() + rarity.slice(1) : 'Common')

const SORTS = [
  { key: 'rarity', label: 'Rarity' },
  { key: 'type', label: 'Type' },
  { key: 'popularity', label: 'Popularity' },
]

const byName = (a, b) => a.name.localeCompare(b.name)

// /AllCats: every spell card in Catflix No Chill (backend/utils/catflix/
// collection.js), from the shop's Show All Skins. Sorted by rarity (highest
// first), by type (the base skin each is made from, the oldest base skin
// uploaded first, the newest last), or by popularity (a point for every
// member who's favourited it and every pet wearing it now). The ones you own
// (in your Spell Deck, or worn by your pet) are in gold. The heart
// favourites one. A darker page than the rest of the site.
export default function AllCats() {
  const [forms, setForms] = useState(null)
  const [collection, setCollection] = useState(null)
  const [error, setError] = useState(null)
  const [sort, setSort] = useState('rarity')
  const [busy, setBusy] = useState(null)

  useEffect(() => {
    let live = true
    Promise.all([getCatflixForms(), getCatflixCollection()]).then(
      ([looks, mine]) => {
        if (!live) return
        setForms(looks)
        setCollection(mine)
      },
      (failure) => live && setError(failure.message ?? 'Could not load the spell cards.')
    )
    return () => {
      live = false
    }
  }, [])

  const cards = useMemo(() => {
    if (!forms || !collection) return []
    const bases = forms.baseForms ?? {}
    const favourites = new Set(collection.favourites)
    return Object.entries(forms.registeredForms ?? {}).map(([id, form]) => {
      const base = bases[form.baseFormId]
      const pop = collection.popularity[id] ?? { favourites: 0, worn: 0 }
      return {
        id,
        name: form.name,
        rarity: form.rarity ?? 'common',
        base: base?.name ?? 'Unknown',
        baseAt: base?.createdAt ?? Number.MAX_SAFE_INTEGER,
        baseId: form.baseFormId,
        createdAt: form.createdAt ?? 0,
        favourites: pop.favourites,
        worn: pop.worn,
        points: pop.favourites + pop.worn,
        owned: collection.cards[id] ?? 0,
        wearing: collection.wearing === id,
        favourite: favourites.has(id),
      }
    })
  }, [forms, collection])

  // In order, and for Type, in groups: one per base skin.
  const groups = useMemo(() => {
    const list = [...cards]
    if (sort === 'rarity') return [{ key: 'all', cards: list.sort((a, b) => rarityRank(a.rarity) - rarityRank(b.rarity) || byName(a, b)) }]
    if (sort === 'popularity') return [{ key: 'all', cards: list.sort((a, b) => b.points - a.points || rarityRank(a.rarity) - rarityRank(b.rarity) || byName(a, b)) }]
    list.sort((a, b) => a.baseAt - b.baseAt || a.baseId.localeCompare(b.baseId) || rarityRank(a.rarity) - rarityRank(b.rarity) || byName(a, b))
    const out = []
    for (const card of list) {
      if (out.at(-1)?.key !== card.baseId) out.push({ key: card.baseId, title: card.base, cards: [] })
      out.at(-1).cards.push(card)
    }
    return out
  }, [cards, sort])

  const ownedCount = cards.filter((card) => card.owned > 0 || card.wearing).length

  async function toggleFavourite(card) {
    if (busy) return
    setBusy(card.id)
    try {
      setCollection(await favouriteCatflixCard(card.id, !card.favourite))
    } catch (failure) {
      setError(failure.message ?? 'Could not save that.')
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="relative min-h-full px-3 pb-12 pt-4 sm:px-6">
      {/* Darker than the rest of the site. */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10 bg-[#07060b]/90" />

      <div className="mx-auto w-full max-w-6xl">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            to="/games/catflix#shop"
            className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-4 font-semibold text-white transition hover:border-brand-gold/60 hover:bg-white/10"
          >
            ← Back to Shop
          </Link>
          {cards.length > 0 && (
            <p className="text-sm text-white/60">
              You own <b className="text-brand-gold">{ownedCount}</b> of {cards.length}
            </p>
          )}
        </div>

        <h1 className="mt-5 font-['Bebas_Neue'] text-4xl tracking-[0.12em] text-brand-gold sm:text-5xl">All Spell Cards</h1>
        <p className="mt-1 text-sm text-white/60">Every skin in Catflix No Chill. The ones you own shine gold. Tap the heart to favourite one.</p>

        <div role="group" aria-label="Sort by" className="mt-4 flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold uppercase tracking-[0.12em] text-white/45">Sort by</span>
          {SORTS.map((option) => (
            <button
              key={option.key}
              type="button"
              aria-pressed={sort === option.key}
              onClick={() => setSort(option.key)}
              className={`min-h-10 rounded-full border px-4 text-sm font-semibold transition ${
                sort === option.key ? 'border-brand-gold bg-brand-gold text-ink' : 'border-white/15 bg-white/5 text-white/80 hover:border-white/35'
              }`}
            >
              {option.label}
            </button>
          ))}
        </div>

        {error && <p className="mt-4 rounded-xl border border-red-400/40 bg-red-500/10 px-4 py-3 text-sm text-red-200">{error}</p>}
        {!error && !forms && <p className="mt-8 text-white/60">Loading the spell cards…</p>}
        {forms && cards.length === 0 && <p className="mt-8 text-white/60">No spell cards yet.</p>}

        {groups.map((group) => (
          <section key={group.key} className="mt-6">
            {group.title && <h2 className="mb-3 truncate font-['Bebas_Neue'] text-2xl tracking-[0.1em] text-white/85">{group.title}</h2>}
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
              {group.cards.map((card) => (
                <SpellCard key={card.id} card={card} sort={sort} busy={busy === card.id} onFavourite={() => toggleFavourite(card)} />
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  )
}

function SpellCard({ card, sort, busy, onFavourite }) {
  const owned = card.owned > 0 || card.wearing
  const color = RARITY_COLORS[card.rarity] ?? RARITY_COLORS.common
  return (
    <li
      className={`relative flex min-w-0 flex-col items-center gap-2 overflow-hidden rounded-2xl border p-3 ${
        owned ? 'border-brand-gold bg-brand-gold/10 shadow-[0_0_18px_rgba(250,188,63,0.35)]' : 'border-white/10 bg-white/[0.04]'
      }`}
    >
      <button
        type="button"
        onClick={onFavourite}
        disabled={busy}
        aria-pressed={card.favourite}
        aria-label={card.favourite ? `Unfavourite ${card.name}` : `Favourite ${card.name}`}
        className={`absolute right-1.5 top-1.5 grid h-9 w-9 place-items-center rounded-full text-lg transition disabled:opacity-50 ${
          card.favourite ? 'text-[#ff5a7a]' : 'text-white/35 hover:text-white/70'
        }`}
      >
        {card.favourite ? '♥' : '♡'}
      </button>
      {owned && (
        <span className="absolute left-2 top-2 max-w-[calc(100%-3rem)] truncate rounded-full bg-brand-gold px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-ink">
          {card.owned > 0 ? `Owned ×${card.owned}` : 'Wearing'}
        </span>
      )}
      <div className="mt-6 grid h-20 w-20 shrink-0 place-items-center">
        <PetSprite skinId={card.id} size={80} label={card.name} />
      </div>
      <p className={`w-full truncate text-center font-semibold ${owned ? 'text-brand-gold' : 'text-white'}`} title={card.name}>
        {card.name}
      </p>
      <p className="w-full truncate text-center text-xs font-semibold uppercase tracking-wide" style={{ color }}>
        {rarityName(card.rarity)}
      </p>
      <p className="w-full truncate text-center text-[11px] text-white/50">
        {sort === 'popularity' ? `${card.points} pts · ${card.favourites} ♥ · ${card.worn} worn` : card.base}
      </p>
    </li>
  )
}
