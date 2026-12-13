import '@fontsource/bebas-neue'
import '@fontsource/cinzel'
import { Link } from 'react-router-dom'
import Die from '../farkle/Die'
import StatusBadge from '../double/StatusBadge'
import useApi from '../../hooks/useApi'
import { getDoubleStatus } from '../../services/double'
import { GoldenTicketIcon, StarIcon } from '../scratch/TileFace'
import { BOT_MODE } from '../../../../shared/farkle/rules.js'
import { SCRATCH } from '../../../../shared/scratch/config.js'
import { TICKET_TYPES, describeHours, describeLimits, hasStars, priceShareText, ticketType } from '../../../../shared/scratch/tickets.js'
import SymbolArt from '../slots/SymbolArt'
import GameTitle from '../slots/GameTitle'
import { SLOTS } from '../../../../shared/slots/config.js'
import { SERPENT } from '../../../../shared/serpent/rules.js'
import StealLogo from '../steal/StealLogo'
import { getStealStatus } from '../../services/steal'
import PokerLogo from '../poker/PokerLogo'
import SharkBadge from '../loanShark/SharkBadge'
import Orca from '../orca/OrcaCard'
import { GomokuLogo, GomokuTitle } from '../gomoku/GomokuChrome'
import { PoolLogo, PoolTitle } from '../pool/PoolChrome'
import { CrashLogo, CrashTitle } from '../crash/CrashChrome'
import { ForrestLogo, ForrestTitle } from '../forrest/ForrestChrome'
import { SerpentLogo, SerpentTitle } from '../serpent/SerpentChrome'
import CatflixLogo from '../catflix/CatflixLogo'
import { getCatflixMe } from '../../services/catflix'
import { BLACK_FRIDAY } from '../../../../shared/events.js'
import { PickerLogo, PickerTitle } from '../picker/PickerParts'
import { PICKER } from '../../../../shared/picker/rules.js'

// Every game's card on the Games page (pages/Games.jsx), one component each.
// They all take { loggedIn, events }: events says which site events are on
// (shared/events.js). A card that needs the server asks for itself.

const CARD = 'group flex h-full flex-col gap-4 rounded-2xl border border-white/10 bg-plum/40 p-6 shadow-xl shadow-black/40 backdrop-blur-md transition-colors hover:border-brand-gold/60'
const BEBAS = "font-['Bebas_Neue'] text-3xl leading-none tracking-wide text-white"
const CINZEL = "font-['Cinzel'] text-2xl text-white"

// A card: its picture, its name, what it is, and the link at the bottom.
function GameCard({ to, logo, title, titleClass = BEBAS, cta, className = '', children }) {
  return (
    <Link to={to} className={`${CARD} ${className}`}>
      {logo}
      <h2 className={titleClass}>{title}</h2>
      {children}
      <span className="mt-auto font-semibold text-brand-gold transition-colors group-hover:text-white">{cta} →</span>
    </Link>
  )
}

const Blurb = ({ children }) => <p className="text-white/70">{children}</p>
const Gold = ({ children }) => <span className="text-brand-gold">{children}</span>

// Box Office Scratch's tickets for its blurb, from shared/scratch/config.js:
// "Standard, Premium, VIP and Gamma", the star tickets' prices (Gamma's
// moves with the jackpots), and the ones sold only at certain hours.
const SCRATCH_TICKETS = TICKET_TYPES.map((key) => ticketType(key))
const listed = (items) => (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`)
const SCRATCH_PRICES = SCRATCH_TICKETS.filter((type) => type.price != null).map((type) => type.price)
const SCRATCH_GAMMA = SCRATCH_TICKETS.filter((type) => !hasStars(type.key))
const SCRATCH_TIMED = SCRATCH_TICKETS.filter((type) => type.hours)

// ---------- Games ----------

// Favourite Film Picker, top of the page: rank your films two at a time.
export function FilmPickerCard() {
  return (
    <GameCard
      to="/games/favourite-film-picker"
      logo={<PickerLogo />}
      title={<PickerTitle />}
      cta="Rank your films"
      className="border-brand-gold/40"
    >
      <Blurb>
        Two films at a time: pick the one you like more, until your #1 to last place is ranked. Rank All, your top-rated films or the MCU, then compare
        with friends.
      </Blurb>
      <Blurb>
        Finish Rank All with {PICKER.bonusMinFilms}+ films for <Gold>{PICKER.bonusTimes}× daily PP</Gold> and a {PICKER.bonusTimes}× PP cap.
      </Blurb>
    </GameCard>
  )
}

// Shows your pet (none: no pet yet, or logged out). In the Black Friday Sale
// its aura crystals are half price, and it says so.
export function CatflixCard({ loggedIn, events }) {
  const catflix = useApi(() => getCatflixMe(), [loggedIn], { enabled: loggedIn })
  const myPet = loggedIn ? (catflix.error ? null : catflix.data?.pet) : null
  return (
    <GameCard
      to="/games/catflix"
      logo={<CatflixLogo pet={myPet} />}
      title={
        <>
          Catflix <Gold>No Chill</Gold>
        </>
      }
      cta="Play Catflix No Chill"
      className={events.blackFriday ? 'border-white/60 shadow-[0_0_24px_rgb(255_255_255/0.18)]' : ''}
    >
      {events.blackFriday && (
        <p className="-mt-2 self-start rounded bg-white px-1.5 text-sm font-bold text-black">
          Black Friday: aura crystals {BLACK_FRIDAY.discount * 100}% off
        </p>
      )}
      <Blurb>
        Hatch a magical egg cat and look after it: feed it, brush it, scoop its poop. Then go exploring with it to play with, pet or bully the cats
        of other members.
      </Blurb>
    </GameCard>
  )
}

export function GomokuCard() {
  return (
    <GameCard to="/games/gomoku" logo={<GomokuLogo size={30} />} title={<GomokuTitle />} titleClass={CINZEL} cta="Play Infinite Gomoku">
      <Blurb>Five in a row wins. Play a friend on this device or any member online, for fun or for PP, and land every piece with a shockwave.</Blurb>
    </GameCard>
  )
}

export function PoolCard() {
  return (
    <GameCard
      to="/games/pool"
      logo={
        <div className="self-start">
          <PoolLogo size={30} />
        </div>
      }
      title={<PoolTitle gold />}
      cta="Play 8 Ball Pool"
    >
      <Blurb>
        Pot your group, then the 8. Play Clanker on Easy or Hard, or any member online for fun or for PP, and watch and bet on games the members you
        follow are playing.
      </Blurb>
    </GameCard>
  )
}

export function ForrestCard() {
  return (
    <GameCard
      to="/games/forrest-bounce"
      logo={
        <div className="self-start">
          <ForrestLogo size={40} />
        </div>
      }
      title={<ForrestTitle />}
      cta="Play Forrest Bounce"
    >
      <Blurb>
        Bounce two buddies on a seesaw between the trees, through the fruit and past the shurikens. Pick an entry, then cash out your best runs,
        three a day.
      </Blurb>
    </GameCard>
  )
}

export function SerpentCard() {
  return (
    <GameCard
      to="/games/wormhole-serpent"
      logo={
        <div className="self-start">
          <SerpentLogo size={40} />
        </div>
      }
      title={<SerpentTitle />}
      cta="Play Wormhole Serpent"
    >
      <Blurb>
        Steer a glowing serpent through a field that loops at every edge. Eat orbs to grow, dodge the chasers, and get paid on your longest length.
        Bet up to {SERPENT.maxBet.toLocaleString('en-US')} PP, cash out three a day.
      </Blurb>
    </GameCard>
  )
}

// ---------- Casino ----------

export function FarkleCard() {
  return (
    <GameCard
      to="/games/farkle"
      logo={
        <div className="flex gap-2" aria-hidden="true">
          {[1, 5, 5, 1].map((face, i) => (
            <Die key={i} value={face} size="small" />
          ))}
        </div>
      }
      title={
        <>
          Kino <Gold>Farkle</Gold>
        </>
      }
      titleClass={CINZEL}
      cta="Play Farkle"
    >
      <Blurb>The push-your-luck dice game. Play {BOT_MODE} any time, or challenge another member and take turns by notification.</Blurb>
    </GameCard>
  )
}

// Double Prize Weekend: a rainbow edge and glow, and the logo breathing a
// rainbow glow (index.css).
export function ScratchCard({ events }) {
  const doubled = events.doublePrizes
  return (
    <GameCard
      to="/games/scratch"
      className={doubled ? 'rainbow-card' : ''}
      logo={
        <div className={`flex items-center gap-2 self-start rounded-lg bg-ticket/80 px-2 py-1.5 ${doubled ? 'rainbow-breathe' : ''}`} aria-hidden="true">
          {[0, 1, 2].map((i) => (
            <StarIcon key={i} className="size-7" />
          ))}
          <GoldenTicketIcon className="w-9" />
        </div>
      }
      title={
        <>
          Box Office <Gold>Scratch</Gold>
        </>
      }
      cta="Play Box Office Scratch"
    >
      {doubled && <p className="rainbow-text -mt-2 text-sm font-bold">Double Prize Weekend: prizes doubled</p>}
      <Blurb>
        {listed(SCRATCH_TICKETS.map((type) => type.name))} scratch cards, from {Math.min(...SCRATCH_PRICES)} to {Math.max(...SCRATCH_PRICES)} points.
        Find {SCRATCH.starsToWin} stars in {SCRATCH.scratches} scratches to win P-PP, and hunt for the Golden Ticket and your ticket&apos;s jackpot.
        {SCRATCH_TIMED.map((type) => ` ${type.name} is on sale ${describeHours(type.hours)}.`).join('')}
        {SCRATCH_GAMMA.map((type) => ` ${type.name} costs ${priceShareText(type.key)} of the biggest jackpot and has no stars: find its Golden Ticket to win that jackpot, but don't touch the radioactive tile. Up to ${describeLimits(type.key)}.`).join('')}
      </Blurb>
    </GameCard>
  )
}

export function CrashCard() {
  return (
    <GameCard
      to="/games/crash"
      logo={
        <div className="self-start">
          <CrashLogo size={40} />
        </div>
      }
      title={<CrashTitle />}
      cta="Play Box Office Crash"
    >
      <Blurb>
        The multiplier climbs and dips like a stock chart until it crashes: cash out before it does. Play alone, or in a room of up to 30 for more
        rounds a day and, with 5 or more, half of every loss back.
      </Blurb>
    </GameCard>
  )
}

export function SlotsCard() {
  return (
    <GameCard
      to="/games/slots"
      logo={
        <div className="flex gap-1.5 self-start" aria-hidden="true">
          {['logo', 'gauntlet', 'ring'].map((key) => (
            <span key={key} className="grid size-10 place-items-center rounded-lg bg-dice-ivory">
              <SymbolArt symbolKey={key} size={30} />
            </span>
          ))}
        </div>
      }
      title={<GameTitle />}
      cta={`Play ${SLOTS.name}`}
    >
      <Blurb>Five reels, {SLOTS.paylines.length} lines. Load it with points, pull the lever, and line up five Kino Kaveri logos for the jackpot.</Blurb>
    </GameCard>
  )
}

export function PokerCard() {
  return (
    <GameCard
      to="/games/poker"
      logo={<PokerLogo />}
      title={
        <>
          Kino <Gold>Poker</Gold>
        </>
      }
      cta="Play Kino Poker"
    >
      <Blurb>5-Card Draw at one live table for up to six. Take on the house bots, or fill the seats with other members. Winnings pay in P-PP.</Blurb>
    </GameCard>
  )
}

// Its picture is the member's standing in it, which logged-out visitors
// always see as AVAILABLE.
export function DoubleCard({ loggedIn }) {
  const double = useApi(() => getDoubleStatus(), [loggedIn], { enabled: loggedIn })
  const status = loggedIn ? (double.data?.status ?? (double.error ? 'AVAILABLE' : null)) : 'AVAILABLE'
  return (
    <GameCard
      to="/games/double-or-nothing"
      logo={
        <div className="self-start">
          <span className="sr-only">Your status: </span>
          <StatusBadge status={status} />
        </div>
      }
      title={
        <>
          Double <Gold>or Nothing</Gold>
        </>
      }
      cta="Play Double or Nothing"
    >
      <Blurb>
        Double it, give it to the next person! Match the bet and win 2 of 3 throws of rock, paper, scissors to double it. Lose, and the pot doubles
        for the next player.
      </Blurb>
    </GameCard>
  )
}

// ---------- PP Laundering & Crime ----------

export function LoanSharkCard() {
  return (
    <GameCard
      to="/games/loan-shark"
      logo={<SharkBadge />}
      title={
        <>
          Loan <Gold>Shark</Gold>
        </>
      }
      cta="Visit Loan Shark"
    >
      <Blurb>Borrow P-PP from King Loan Shark, or lend your PP to other members for interest. Pay on time, or the bunny comes.</Blurb>
    </GameCard>
  )
}

export function OrcaCard({ loggedIn }) {
  return <Orca className={CARD} loggedIn={loggedIn} />
}

// Its picture says "Requires PvP" until the member's PvP is on.
export function StealCard({ loggedIn }) {
  const steal = useApi(() => getStealStatus(), [loggedIn], { enabled: loggedIn })
  return (
    <GameCard
      to="/games/steal-and-defend"
      logo={
        steal.data?.pvp ? (
          <StealLogo />
        ) : (
          <span className="self-start rounded-lg border border-brand-red/60 bg-brand-red/15 px-3 py-1.5 font-['Bebas_Neue'] text-2xl leading-none tracking-wide text-white">
            Requires PvP
          </span>
        )
      }
      title={
        <>
          Steal and <Gold>Defend</Gold>
        </>
      }
      cta="Play Steal and Defend"
    >
      <Blurb>Follow a member, win a quiz about them, and steal a slice of their points. Defend your own with items from the daily shop.</Blurb>
    </GameCard>
  )
}
