import '@fontsource/bebas-neue'
import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { AnimatePresence, MotionConfig, motion } from 'motion/react'

import AnimatedNumber from '../components/AnimatedNumber'
import CardShine from '../components/CardShine'
import GameBackdrop from '../components/GameBackdrop'
import CoinIcon from '../components/wallet/CoinIcon'
import HowToPlay from '../components/scratch/HowToPlay'
import ScratchTicket, { TicketSkeleton } from '../components/scratch/ScratchTicket'
import { Skeleton } from '../components/scratch/Marquee'
import { GoldenTicketIcon } from '../components/scratch/TileFace'
import { ticketTheme } from '../components/scratch/ticketThemes'
import useJackpot from '../hooks/useJackpot'
import useScratchCard from '../hooks/useScratchCard'
import useTicketHours from '../hooks/useTicketHours'
import useWeekendLimits from '../hooks/useWeekendLimits'
import useWallet from '../hooks/useWallet'
import { askTiltPermission } from '../utils/tilt'
import { timeAgo } from '../utils/timeAgo'
import { SCRATCH } from '../../../shared/scratch/config.js'
import {
  DEFAULT_TICKET_TYPE,
  POOL_TYPES,
  STAR_TICKET_TYPES,
  TICKET_TYPES,
  biggestPool,
  cardRules,
  describeHours,
  describeLimits,
  hasPool,
  priceOf,
  priceShareText,
  pricedByJackpot,
  ticketType,
  ticketTypeOf,
} from '../../../shared/scratch/tickets.js'
import { doublePrizeWeekend } from '../../../shared/events.js'
import { CATFLIX } from '../../../shared/catflix/rules.js'
import DoublePrizeBanner from '../components/scratch/DoublePrizeBanner'
import useSiteEvent from '../hooks/useSiteEvent'

const GLASS = 'rounded-2xl border border-white/10 bg-black/40 shadow-xl shadow-black/40 backdrop-blur-md'
const EASE = [0.22, 1, 0.36, 1]
const fade = { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 }, transition: { duration: 0.25 } }

// The ticket types sold only at certain hours (VIP), and the ones without
// stars (Gamma), listed apart under the star tickets.
const TIMED = TICKET_TYPES.map((key) => ticketType(key)).filter((type) => type.hours)
const NO_STARS = TICKET_TYPES.filter((key) => !STAR_TICKET_TYPES.includes(key))

// The ticket an event's award gives a FREE PLAY of (Gamma).
const EVENT_FREE_PLAY = CATFLIX.eventAward.freePlay

// The pool a ticket's jackpot is: its own, or for Gamma, the biggest.
const poolFor = (type, amounts) => (hasPool(type) ? type : biggestPool(amounts)?.type ?? null)

// Their PP and P-PP, counting up and down as tickets are bought and won.
function BalancePanel({ wallet }) {
  return (
    <section className={`${GLASS} min-h-24 p-4`} aria-label="Your points">
      <p className="text-xs uppercase tracking-widest text-white/50">Your points</p>
      <AnimatePresence mode="wait" initial={false}>
        {wallet ? (
          <motion.div key="wallet" {...fade} className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xl font-bold text-white">
            <span className="flex items-center gap-1.5">
              <CoinIcon kind="pp" size={20} /> <AnimatedNumber value={wallet.pp} />
            </span>
            <span className="flex items-center gap-1.5">
              <CoinIcon kind="ppp" size={20} /> <AnimatedNumber value={wallet.ppp} />
            </span>
          </motion.div>
        ) : (
          <motion.div key="loading" {...fade} className="mt-2 flex gap-4">
            <Skeleton className="h-7 w-16" />
            <Skeleton className="h-7 w-16" />
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  )
}

// A ticket type's name, in its colour.
function TicketName({ type, prefix = '' }) {
  return <span style={{ color: ticketTheme(type).tag }}>{prefix}{ticketType(type).name}</span>
}

// The jackpots: big, the pool of the ticket type being looked at or played
// (`viewType`), ticking up live (for Gamma, the biggest pool, which is its
// jackpot); under it, every pool, each a button to look at that one
// (`onLook`); and who won them lately, whichever the ticket. Its height
// never changes, loading or loaded, whichever type it shows, so the ticket
// below it never moves.
function JackpotPanel({ jackpot, viewType, onLook }) {
  const shownPool = jackpot ? poolFor(viewType, jackpot.amounts) : null
  return (
    <section className={`${GLASS} min-h-24 border-brand-gold/30 p-4`} aria-label="Jackpots">
      <p className="flex items-center gap-1.5 text-xs uppercase tracking-widest text-brand-gold/80">
        <GoldenTicketIcon className="w-5" /> Jackpot
        <span className="relative">
          <AnimatePresence initial={false} mode="popLayout">
            <motion.span
              key={viewType}
              className="inline-block"
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 4 }}
              transition={{ duration: 0.2 }}
            >
              <TicketName type={viewType} prefix="· " />
            </motion.span>
          </AnimatePresence>
        </span>
      </p>
      <AnimatePresence mode="wait" initial={false}>
        {jackpot ? (
          <motion.div key="pool" {...fade}>
            <div className="relative mt-1 h-9">
              <AnimatePresence initial={false} mode="popLayout">
                <motion.p
                  key={viewType}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.25, ease: EASE }}
                  className="flex items-center gap-1.5 font-['Bebas_Neue'] text-4xl leading-none tracking-wide text-brand-gold drop-shadow-[0_0_10px_rgba(250,188,63,0.4)]"
                >
                  <AnimatedNumber value={jackpot.amounts[shownPool]} /> <span className="text-xl">P-PP</span>
                  {shownPool !== viewType && (
                    <span className="ml-1 font-sans text-xs font-semibold tracking-normal">
                      = <TicketName type={shownPool} />&apos;s pool
                    </span>
                  )}
                </motion.p>
              </AnimatePresence>
            </div>

            <div className="mt-2 grid grid-cols-3 gap-1.5" role="group" aria-label="Each ticket's jackpot">
              {POOL_TYPES.map((type) => (
                <button
                  key={type}
                  type="button"
                  aria-pressed={type === shownPool}
                  onClick={() => onLook(type)}
                  className={`flex min-h-11 min-w-0 cursor-pointer flex-col items-start justify-center rounded-lg border px-2 text-left transition-colors duration-300 ${
                    type === shownPool ? 'border-white/25 bg-white/10' : 'border-white/10 bg-transparent hover:bg-white/5'
                  }`}
                >
                  <span className="text-[10px] font-bold tracking-widest uppercase">
                    <TicketName type={type} />
                  </span>
                  <span className="truncate text-sm font-semibold text-white/85">
                    <AnimatedNumber value={jackpot.amounts[type]} />
                  </span>
                </button>
              ))}
            </div>

            {/* Always three lines tall, whatever's in it: the ticket sits
                below this panel, and a new jackpot (anyone's) must never
                push it down mid-scratch. New winners slide in sideways. */}
            <ul className="mt-2 flex h-16 flex-col gap-0.5 overflow-hidden text-xs leading-5 text-white/60" aria-label="Recent jackpots">
              <AnimatePresence initial={false} mode="popLayout">
                {jackpot.recent.length === 0 ? (
                  <motion.li key="none" {...fade} className="text-white/40">
                    Nobody has won one yet. It could be you.
                  </motion.li>
                ) : (
                  jackpot.recent.slice(0, 3).map((win) => (
                    <motion.li
                      key={`${win.username}-${win.at}`}
                      layout
                      initial={{ opacity: 0, x: -16 }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={{ opacity: 0, x: 16 }}
                      transition={{ duration: 0.3, ease: EASE }}
                      className="truncate"
                    >
                      <span className="text-white/80">{win.username}</span> won {win.amount.toLocaleString('en-US')} on{' '}
                      <TicketName type={ticketTypeOf(win)} /> · {timeAgo(win.at)}
                    </motion.li>
                  ))
                )}
              </AnimatePresence>
            </ul>
          </motion.div>
        ) : (
          <motion.div key="loading" {...fade} className="mt-1 flex flex-col gap-2">
            <Skeleton className="h-9 w-32" />
            <Skeleton className="h-11" />
            <div className="flex h-16 flex-col gap-2 pt-1">
              <Skeleton className="h-3 w-48" />
              <Skeleton className="h-3 w-40" />
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  )
}

// One ticket type's Buy button: its name and price, and which coins pay
// (PP first), in its type's colours (ticketThemes.js): Standard gold as it
// always was, Premium red, VIP sparkly gold like its ticket (the same
// gold, sweeping light and glitter: bodyClass) in a purple aura (the friend
// glow from the review cards, CardShine). Dimmed and off while it can't be bought: not
// enough points, a ticket printing, or for VIP, out of its hours ("Opens at
// 16:00"), which `sale` (from the server) says; it switches on by itself
// when the hours start. In a Double Prize Weekend, `left` is how many
// doubled cards of this ticket they have left today (any more pay normal
// prizes). Pointing at it or focusing it shows its jackpot (`onLook`).
// Gamma's price is 33% of the biggest jackpot (`amounts`, live), so it
// moves: off until the pools load, and the price shown is the most it'll
// charge. `cap`, for a ticket with buying limits (Gamma: 1 a day, 3 a
// week), how many they've had and can still buy; off once none are left.
function BuyButton({ type, wallet, buying, sale, amounts, left = null, cap = null, onBuy, onLook }) {
  const kind = ticketType(type)
  const theme = ticketTheme(type)
  const price = priceOf(type, amounts)
  const moving = pricedByJackpot(type)
  const total = wallet ? wallet.pp + wallet.ppp : null
  const fromPp = wallet && price !== null ? Math.min(wallet.pp, price) : 0
  const short = total !== null && price !== null && total < price
  // A ticket sold at certain hours stays off until the server says it's on.
  const closed = Boolean(kind.hours) && !sale?.open
  const usedUp = cap?.left === 0
  const weekLeft = cap ? cap.perWeek - cap.thisWeek : null
  const disabled = Boolean(buying) || short || !wallet || closed || usedUp || price === null

  let detail = null
  if (kind.hours && sale && !sale.open) detail = `Opens at ${kind.hours.opens}`
  else if (usedUp) detail = weekLeft > 0 ? `Today's used · ${weekLeft} left this week` : `This week's ${cap.perWeek} used · more on Monday`
  else if (moving && short) detail = `${priceShareText(type)} of the biggest jackpot`
  else if (!buying && wallet && !short && !closed && price !== null) {
    const paying = [fromPp && `${fromPp} PP`, price - fromPp && `${price - fromPp} P-PP`].filter(Boolean).join(' + ')
    detail = left === null ? paying : left > 0 ? `${paying} · ${left} doubled left today` : `${paying} · normal prizes`
    if (cap) detail = `${detail} · ${weekLeft} left this week`
  }

  // An iPhone only lets a page ask for the phone's tilt from inside a tap,
  // so the VIP button asks now, before anything is waited on.
  const tap = () => {
    if (theme.liveStars) askTiltPermission()
    onBuy(type, moving ? price : undefined)
  }

  return (
    <div className="flex w-full max-w-xs flex-col items-center gap-1.5" style={theme.vars} onPointerEnter={() => onLook(type)}>
      <motion.div
        className="relative w-full"
        initial={false}
        animate={{ opacity: disabled ? 0.4 : 1 }}
        transition={{ duration: 0.35, ease: 'easeOut' }}
        whileHover={disabled ? undefined : { scale: 1.02 }}
        whileTap={disabled ? undefined : { scale: 0.95 }}
      >
        <button
          type="button"
          onClick={tap}
          onFocus={() => onLook(type)}
          disabled={disabled}
          className={`flex min-h-14 w-full cursor-pointer flex-col items-center justify-center rounded-xl [background:var(--tk-buy)] px-6 text-lg font-bold text-(--tk-buy-text) shadow-[0_0_24px_var(--tk-buy-glow)] transition-[filter] hover:brightness-110 disabled:cursor-default ${theme.bodyClass}`}
        >
          {buying === type ? (
            'Printing your ticket…'
          ) : (
            <span>
              {kind.name} ticket · {price === null ? '…' : moving ? <AnimatedNumber value={price} /> : price}
            </span>
          )}
          <AnimatePresence initial={false} mode="wait">
            {detail && (
              <motion.small key={detail} {...fade} className="text-xs font-medium">
                {/* Its strength on an inner span: the fade sets the outer one's. */}
                <span className="opacity-(--tk-buy-detail)">{detail}</span>
              </motion.small>
            )}
          </AnimatePresence>
        </button>
        {theme.aura && <CardShine tone={theme.aura} shape="button" />}
      </motion.div>
      <AnimatePresence initial={false}>
        {short && (
          <motion.p
            key="short"
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.25, ease: EASE }}
            className="overflow-hidden text-sm text-red-300"
          >
            A {kind.name} ticket is {price?.toLocaleString('en-US')} points, and you have {total.toLocaleString('en-US')}.
          </motion.p>
        )}
      </AnimatePresence>
    </div>
  )
}

// A FREE PLAY ticket (`type`, Gamma), given for attending an event. Held
// (`held`: { eventTitle, at }), a gold button plays it for nothing, and the
// page says they don't stack: one at a time, so another award adds nothing
// until this one's played. Without one, a line saying how to get one.
function FreePlay({ type, held, buying, onBuy, onLook }) {
  const kind = ticketType(type)
  const limits = describeLimits(type)
  if (!held) {
    return (
      <p className="max-w-sm text-xs text-white/50">
        Attend a club event to be awarded a FREE PLAY {kind.name} ticket. You can hold one at a time: they don't stack.
      </p>
    )
  }
  return (
    <div className="flex w-full max-w-xs flex-col items-center gap-1.5" onPointerEnter={() => onLook(type)}>
      <motion.div className="relative w-full" whileHover={buying ? undefined : { scale: 1.02 }} whileTap={buying ? undefined : { scale: 0.95 }}>
        <button
          type="button"
          onClick={() => onBuy(type, undefined, true)}
          onFocus={() => onLook(type)}
          disabled={Boolean(buying)}
          className="flex min-h-14 w-full cursor-pointer flex-col items-center justify-center rounded-xl bg-brand-gold px-6 text-lg font-bold text-ink shadow-[0_0_24px_rgba(250,188,63,0.55)] transition-[filter] hover:brightness-110 disabled:cursor-default disabled:opacity-50"
        >
          {buying === `free:${type}` ? 'Printing your ticket…' : <span>FREE PLAY · {kind.name} ticket</span>}
          <small className="text-xs font-medium opacity-75">{held.eventTitle ? `For attending ${held.eventTitle}` : 'Yours to play, for nothing'}</small>
        </button>
      </motion.div>
      <p className="text-xs text-white/60">
        FREE PLAY tickets don't stack: you can hold one at a time, so another event award won't give you a second until you've played
        this one.{limits && ` It doesn't count towards the ${limits}.`}
      </p>
    </div>
  )
}

// Buying a ticket: a button for each star ticket, cheapest first, then
// Gamma on its own, with what makes it different. `hours` is whether each
// is on sale (useTicketHours); `limits`, in a Double Prize Weekend, how many
// doubled cards of each they have left today (useWeekendLimits), and
// always how many Gamma tickets they can still buy (`capped`) and the FREE
// PLAY tickets they hold (`freePlays`, played from FreePlay);
// `amounts`, the pools, for Gamma's price.
function BuyPanel({ wallet, buying, hours, limits, amounts, onBuy, onLook, again }) {
  const biggest = biggestPool(amounts)
  const freePlay = (type) =>
    type === EVENT_FREE_PLAY && limits ? (
      <FreePlay key={`free-${type}`} type={type} held={limits.freePlays?.[type] ?? null} buying={buying} onBuy={onBuy} onLook={onLook} />
    ) : null
  const button = (type) => (
    <BuyButton
      key={type}
      type={type}
      wallet={wallet}
      buying={buying}
      sale={hours?.[type] ?? null}
      amounts={amounts}
      left={limits?.on ? limits.left[type] : null}
      cap={limits?.capped?.[type] ?? null}
      onBuy={onBuy}
      onLook={onLook}
    />
  )

  return (
    <motion.section
      initial={{ opacity: 0, y: 16, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: -12, scale: 0.98 }}
      transition={{ duration: 0.3, ease: EASE }}
      className={`${GLASS} flex flex-col items-center gap-3 p-6 text-center`}
    >
      <h2 className="font-['Bebas_Neue'] text-3xl tracking-wide text-white">{again ? 'Another showing?' : 'Get your ticket'}</h2>
      <p className="max-w-sm text-sm text-white/70">
        {SCRATCH.scratches} scratches, {SCRATCH.stars} stars hidden on the card. Find {SCRATCH.starsToWin} to win, and keep an eye out for the
        Golden Ticket. Pricier tickets pay bigger prizes, and each has its own jackpot.
      </p>
      <div className="flex w-full flex-col items-center gap-3">{STAR_TICKET_TYPES.map(button)}</div>
      {NO_STARS.length > 0 && (
        <div className="mt-2 flex w-full flex-col items-center gap-2 border-t border-white/10 pt-4">
          <p className="max-w-sm text-sm text-white/70">
            Guaranteed Golden Ticket · {SCRATCH.scratches} scratches · {cardRules(NO_STARS[0]).radioactive} radioactive tile
          </p>
          {/* What the Golden Ticket wins: the whole of the biggest pool, live. */}
          {biggest && (
            <p className="flex items-center gap-1.5 text-sm text-white/70">
              Win
              <span className="font-['Bebas_Neue'] text-2xl leading-none tracking-wide text-brand-gold drop-shadow-[0_0_8px_rgba(250,188,63,0.4)]">
                <AnimatedNumber value={biggest.amount} /> P-PP
              </span>
              <span className="text-xs text-white/50">
                (the <TicketName type={biggest.type} /> jackpot)
              </span>
            </p>
          )}
          {NO_STARS.map((type) => (limits?.freePlays?.[type] ? freePlay(type) : null))}
          {NO_STARS.map(button)}
          {NO_STARS.map((type) => (limits?.freePlays?.[type] ? null : freePlay(type)))}
        </div>
      )}
      {TIMED.map((type) => (
        <p key={type.key} className="text-xs text-white/50">
          <TicketName type={type.key} /> tickets are on sale {describeHours(type.hours)}.
        </p>
      ))}
    </motion.section>
  )
}

// Box Office Scratch: a scratch card game for points (backend/utils/scratch.js).
// Your balance and the jackpots up top, your ticket (or the way to buy one:
// Standard, Premium, VIP, or Gamma), and how to play. Coming back mid-card picks it
// up where you left it. The jackpot and the prize table follow the ticket
// you're looking at (pointing at a Buy button, or tapping a jackpot) or
// playing. Everything moves into place rather than snapping; with reduced
// motion, movement becomes simple fades (MotionConfig). Behind it all, the
// club's purple runs into blue.
export default function ScratchGame() {
  const wallet = useWallet()
  const jackpot = useJackpot()
  const { hours, refresh: refreshHours } = useTicketHours()
  const game = useScratchCard()
  const { card, loading, buying, error, buy, clearError, uncovered } = game
  const [looking, setLooking] = useState(null)
  // Double Prize Weekend (shared/events.js): the banner and the doubled
  // prize table. What a card actually pays comes from the server.
  const doubled = useSiteEvent(doublePrizeWeekend)
  // In one, the doubled cards of each ticket left today: asked again with
  // each new card, and as the weekend starts or ends. The prize table only
  // shows doubled prizes for a ticket that still has some.
  const limits = useWeekendLimits(`${card?._id ?? ''}|${doubled}`)

  const viewType = looking ?? (card ? ticketTypeOf(card) : DEFAULT_TICKET_TYPE)

  const buyTicket = useCallback(
    (type, maxPrice, freePlay = false) => {
      setLooking(type)
      buy(type, maxPrice, freePlay)
    },
    [buy]
  )

  // An error shows for a few seconds, then fades. A refused ticket may be
  // VIP closing that very moment, so the hours are checked again too.
  useEffect(() => {
    if (!error) return
    refreshHours()
    const timer = setTimeout(clearError, 4500)
    return () => clearTimeout(timer)
  }, [error, clearError, refreshHours])

  const lastTile = card?.scratched[card.scratched.length - 1]
  const finished = card?.status === 'complete' && (lastTile === undefined || uncovered.has(lastTile))

  return (
    <MotionConfig reducedMotion="user">
      {/* Outside the sliding wrapper: a moving parent would carry a fixed
          background along with it. */}
      <GameBackdrop to="#1E3A8A" />
      <motion.div
        initial={{ opacity: 0, y: 18, scale: 0.99 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.45, ease: EASE }}
        className="mx-auto flex w-full max-w-5xl flex-col gap-5 px-4 py-8 sm:py-12"
      >
        <header>
          <Link to="/games" className="text-sm text-white/60 hover:text-white">
            ← Games
          </Link>
          <h1 className="mt-2 font-['Bebas_Neue'] text-5xl leading-none tracking-wide text-white">
            Box Office <span className="text-brand-gold">Scratch</span>
          </h1>
          <p className="mt-1 text-white/60">Scratch for stars. The sooner the third one shows, the bigger the hit.</p>
        </header>

        {doubled && <DoublePrizeBanner />}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <BalancePanel wallet={wallet} />
          <JackpotPanel jackpot={jackpot} viewType={viewType} onLook={setLooking} />
        </div>

        <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,26rem)_1fr]">
          <div className="flex min-w-0 flex-col gap-4">
            {/* The ticket's room is kept from the start, so nothing below
                jumps as it loads or as one card gives way to the next. */}
            <div className="relative min-h-148 perspective-distant">
              <AnimatePresence mode="wait">
                {loading ? (
                  <motion.div key="skeleton" {...fade}>
                    <TicketSkeleton />
                  </motion.div>
                ) : card ? (
                  <ScratchTicket key={card._id} game={game} />
                ) : (
                  <BuyPanel
                    key="buy"
                    wallet={wallet}
                    buying={buying}
                    hours={hours}
                    limits={limits}
                    amounts={jackpot?.amounts ?? null}
                    onBuy={buyTicket}
                    onLook={setLooking}
                  />
                )}
              </AnimatePresence>
            </div>

            <AnimatePresence>
              {finished && (
                <BuyPanel
                  key="again"
                  wallet={wallet}
                  buying={buying}
                  hours={hours}
                  limits={limits}
                  amounts={jackpot?.amounts ?? null}
                  onBuy={buyTicket}
                  onLook={setLooking}
                  again
                />
              )}
            </AnimatePresence>

            <AnimatePresence>
              {error && (
                <motion.p
                  key={error}
                  role="alert"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 10 }}
                  transition={{ duration: 0.25 }}
                  className="rounded-xl border border-red-400/40 bg-red-500/15 px-4 py-3 text-center text-sm text-red-200 backdrop-blur-md"
                >
                  {error}
                </motion.p>
              )}
            </AnimatePresence>
          </div>

          <HowToPlay jackpots={jackpot?.amounts ?? null} viewType={viewType} hours={hours} doublePrizes={doubled && !(limits?.on && limits.left[viewType] === 0)} />
        </div>
      </motion.div>
    </MotionConfig>
  )
}
