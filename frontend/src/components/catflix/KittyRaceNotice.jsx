import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import PetSprite from './PetSprite'
import useCountdown, { formatCountdown } from '../../hooks/useCountdown'
import { timeAgo } from '../../utils/timeAgo'

const BUTTON = 'inline-flex min-h-11 items-center gap-2 rounded-xl bg-brand-gold px-4 font-bold text-ink transition hover:brightness-110'
const CARD = 'relative overflow-hidden rounded-2xl border border-white/10 bg-plum/40 p-5 shadow-xl shadow-black/40 backdrop-blur-md sm:p-6'

// The cats get smaller on a phone, so five fit in a row.
const PHONE = '(max-width: 640px)'
function usePhone() {
  const [phone, setPhone] = useState(() => window.matchMedia?.(PHONE).matches ?? false)
  useEffect(() => {
    const query = window.matchMedia?.(PHONE)
    if (!query) return
    const change = () => setPhone(query.matches)
    query.addEventListener('change', change)
    return () => query.removeEventListener('change', change)
  }, [])
  return phone
}

// A Nekomusume: Kitty Race invite (backend/utils/notify.js
// noteKittyRaceInvite): `actors[0]` opened a race and every other member is
// asked to join. Two rows of five spots, one for each cat in the race: the
// members' cats in it so far, then the open spots. With what it pays now,
// and what it would with one more member in it. It's gone once the race
// starts or is called off. `item.race`: { id, entries: [{ user, username,
// name, skinId }], spots, joined, paysNow, paysIfJoined, startsAt }.
export default function KittyRaceNotice({ item }) {
  const host = item.actors[0]
  const { entries, spots, joined, paysNow, paysIfJoined, startsAt } = item.race
  const phone = usePhone()
  const left = useCountdown(startsAt)
  const full = entries.length >= spots
  const catSize = phone ? 36 : 60

  return (
    <article className={`${CARD} shadow-[0_0_26px_rgba(255,191,71,0.30)]`}>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <h2 className="font-['Bebas_Neue'] text-xl tracking-[0.15em] text-brand-gold">Kitty Race: you’re invited</h2>
        <span className="text-xs text-white/45">{timeAgo(item.at)}</span>
      </div>
      <p className="text-lg text-white/90">
        <Link to={`/users/${host._id}`} className="font-semibold text-white hover:text-brand-gold">
          {host.username}
        </Link>{' '}
        is hosting a Kitty Race. {joined ? 'You’re in it!' : full ? 'It’s full now.' : 'Join with your cat!'}
      </p>

      <ol className="mt-4 grid grid-cols-5 gap-1.5 sm:gap-2" aria-label={`${entries.length} of ${spots} cats in the race`}>
        {Array.from({ length: spots }, (_, i) => {
          const entry = entries[i]
          return (
            <li
              key={entry ? entry.user : `open-${i}`}
              className={`flex min-w-0 flex-col items-center justify-center gap-1 rounded-xl p-1 sm:p-2 ${
                entry ? 'border border-white/15 bg-black/25' : 'border border-dashed border-white/20 bg-black/10'
              }`}
            >
              {entry ? (
                <>
                  {entry.skinId ? (
                    <PetSprite skinId={entry.skinId} size={catSize} label={`${entry.name}, ${entry.username}’s cat`} />
                  ) : (
                    <span style={{ width: catSize, height: catSize }} className="grid place-items-center text-2xl" aria-hidden="true">
                      🐱
                    </span>
                  )}
                  <span className="w-full truncate text-center text-[10px] text-white/80 sm:text-xs">{entry.username}</span>
                </>
              ) : (
                <>
                  <span style={{ width: catSize, height: catSize }} className="grid place-items-center text-xl text-white/30" aria-hidden="true">
                    ?
                  </span>
                  <span className="w-full truncate text-center text-[10px] text-white/40 sm:text-xs">Open</span>
                </>
              )}
            </li>
          )
        })}
      </ol>

      <p className="mt-4 text-white/85">
        {joined || full ? (
          <>
            The winner gets <b className="text-brand-gold">{paysNow}×</b> their bet.
          </>
        ) : paysIfJoined > paysNow ? (
          <>
            Prize bonus: join and the winner gets <b className="text-[#9be564]">{paysIfJoined}×</b> their bet, up from {paysNow}×.
          </>
        ) : (
          <>
            Join and the winner gets <b className="text-[#9be564]">{paysIfJoined}×</b> their bet.
          </>
        )}
        {left !== null && left > 0 && <span className="text-white/55"> Starts in {formatCountdown(left)}.</span>}
      </p>

      <Link to="/games/catflix#race" className={`${BUTTON} mt-4`}>
        {joined ? 'Go to the race' : full ? 'Watch the race' : 'Join the race'}
      </Link>
    </article>
  )
}
