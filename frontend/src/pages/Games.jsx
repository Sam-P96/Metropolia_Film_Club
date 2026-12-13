import { Suspense, lazy, useState } from 'react'
import { getCurrentUser } from '../utils/currentUser'
import useSiteEvent from '../hooks/useSiteEvent'
import { blackFridaySale, doublePrizeWeekend } from '../../../shared/events.js'
import PpLeaderboard from '../components/wallet/PpLeaderboard'

// The cards' code (components/games/GameCards.jsx) loads after the page
// itself, so the page stays light. Until it's in, each card has a
// shimmering stand-in.
const card = (name) => lazy(() => import('../components/games/GameCards').then((cards) => ({ default: cards[name] })))

// Every game on the site, as a card each, in this order: Favourite Film
// Picker first, then Loan Shark, Farkle, Box Office Scratch, Catflix No Chill, Infinite Gomoku, 8 Ball
// Pool, Box Office Crash, Forrest Bounce, Wormhole Serpent, Kino Kasino, Kino
// Poker, Double or Nothing, Lord Gang Orca, and Steal and Defend last.
const GAMES = [
  ['picker', card('FilmPickerCard')],
  ['loanShark', card('LoanSharkCard')],
  ['farkle', card('FarkleCard')],
  ['scratch', card('ScratchCard')],
  ['catflix', card('CatflixCard')],
  ['gomoku', card('GomokuCard')],
  ['pool', card('PoolCard')],
  ['crash', card('CrashCard')],
  ['forrest', card('ForrestCard')],
  ['serpent', card('SerpentCard')],
  ['slots', card('SlotsCard')],
  ['poker', card('PokerCard')],
  ['double', card('DoubleCard')],
  ['orca', card('OrcaCard')],
  ['steal', card('StealCard')],
]

// A card's stand-in while the cards' code loads: its shape, shimmering.
function CardSkeleton() {
  const bar = 'games-skeleton-bar rounded-md'
  return (
    <div aria-hidden="true" className="games-card-in flex h-full min-h-64 flex-col gap-4 rounded-2xl border border-white/10 bg-plum/30 p-6">
      <div className={`${bar} size-12 rounded-xl`} />
      <div className={`${bar} h-7 w-3/5`} />
      <div className="flex flex-col gap-2">
        <div className={`${bar} h-3.5 w-full`} />
        <div className={`${bar} h-3.5 w-11/12`} />
        <div className={`${bar} h-3.5 w-2/3`} />
      </div>
      <div className={`${bar} mt-auto h-4 w-2/5`} />
    </div>
  )
}

// Every game on the site, behind "Games" in the nav, in one grid. Every row
// is as tall as the tallest card, so the cards are all one size. They drop
// in one after another, fading in with a sheen of light (index.css), with
// shimmering stand-ins until their code is in. Site events change their
// game's card: the Black Friday Sale (Catflix No Chill's aura crystals) and
// the Double Prize Weekend (Box Office Scratch). Below them, the PP
// Leaderboard, like the Critics Leaderboard under Movie Reviews. Anyone can
// look; playing needs a login, since games are played for points.
export default function Games() {
  const [loggedIn] = useState(() => Boolean(getCurrentUser()))
  const events = {
    blackFriday: useSiteEvent(blackFridaySale),
    doublePrizes: useSiteEvent(doublePrizeWeekend),
  }

  return (
    <>
      <div className="mx-auto w-full max-w-5xl px-4 py-8 sm:py-12">
        <h1 className="text-3xl font-bold text-white">Games</h1>
        <p className="mt-2 max-w-2xl text-white/60">
          Play for PP and P-PP. Points can't be bought or cashed out: they're only for fun on the site, like badges and trophies.
        </p>

        <ul className="mt-8 grid auto-rows-fr gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {GAMES.map(([key, Card], i) => (
            <li key={key} style={{ '--i': i }}>
              <Suspense fallback={<CardSkeleton />}>
                <div className="games-card-in games-card-sheen">
                  <Card loggedIn={loggedIn} events={events} />
                </div>
              </Suspense>
            </li>
          ))}
        </ul>
      </div>

      <PpLeaderboard />
    </>
  )
}
