import { useEffect, useRef, useState } from 'react'

import Die from '../components/farkle/Die'
import Board from '../components/gomoku/Board'
import GomokuPage, { CARD, HEADING } from '../components/gomoku/GomokuChrome'
import PlayersBar from '../components/gomoku/PlayersBar'
import ReplayView from '../components/gomoku/ReplayView'
import SoundToggle from '../components/gomoku/SoundToggle'
import ClassicToggle from '../components/gomoku/ClassicToggle'
import { HAPTIC, haptic, wakeAudio } from '../components/gomoku/feedback'
import { GOLD_BUTTON, QUIET_BUTTON } from '../components/steal/style'
import CoinIcon from '../components/wallet/CoinIcon'
import useApi from '../hooks/useApi'
import { getGomokuClankerGame, getGomokuShop, giveUpGomokuClankerGame, sendGomokuClankerMove, startGomokuClankerGame } from '../services/gomoku'
import { getUser } from '../services/users'
import { walletChanged } from '../services/wallet'
import { getCurrentUserId } from '../utils/currentUser'
import { DEFAULTS, pieceAgainst } from '../../../shared/gomoku/catalogue.js'
import { CLANKER_NAME } from '../../../shared/gomoku/clanker.js'
import { CLANKER_PICTURE } from '../components/clankerPicture'
import { CLANKER_STARTS_UP_TO, botPrize } from '../../../shared/farkle/rules.js'
import { CLANKER_QUICK_STAKES, CLANKER_STAKE, formatPoints, pointName } from '../../../shared/gomoku/rules.js'

const CLANKER_USER = { _id: null, username: CLANKER_NAME, avatarUrl: CLANKER_PICTURE, reviewCardBanner: null }
const BACK = { to: '/games/gomoku', label: 'Infinite Gomoku' }
const BOARD_SIZE = 'mx-auto w-full lg:w-4/5'

// The die for who starts (the server rolled it): how long it tumbles, and
// how long the result shows before the board.
const TUMBLE_MS = 700
const SHOW_MS = 1400
// Clanker takes at least this long over a move, so it doesn't land on top of yours.
const THINK_MS = 650

const choiceClasses = (on) =>
  `cursor-pointer rounded-xl border px-3 py-2 text-sm tabular-nums transition-colors disabled:cursor-default disabled:opacity-40 ${
    on ? 'border-brand-gold bg-brand-gold font-bold text-ink' : 'border-white/15 bg-white/5 text-white/80 hover:bg-white/10'
  }`

// Before a game: the stake, and what a win pays both ways the die can go.
function StakePicker({ points, onStart }) {
  const [stakeText, setStakeText] = useState('100')
  const [starting, setStarting] = useState(false)
  const [error, setError] = useState('')
  const max = points === null ? CLANKER_STAKE.max : Math.min(CLANKER_STAKE.max, points)
  const stake = Number(stakeText)
  const whole = stakeText !== '' && Number.isInteger(stake)
  const valid = whole && stake >= CLANKER_STAKE.min && stake <= max

  let hint = ''
  if (!whole) hint = 'A stake is a whole number of points.'
  else if (stake < CLANKER_STAKE.min) hint = `The smallest stake is ${CLANKER_STAKE.min}.`
  else if (stake > CLANKER_STAKE.max) hint = `Stakes against ${CLANKER_NAME} go up to ${formatPoints(CLANKER_STAKE.max)}.`
  else if (points !== null && stake > points) hint = `You have ${formatPoints(points)} points.`

  const start = async () => {
    setStarting(true)
    setError('')
    try {
      await onStart(stake)
    } catch (startError) {
      setError(startError.message)
      setStarting(false)
    }
  }

  return (
    <section className={`${CARD} text-left`} aria-labelledby="clanker-stake">
      <h2 id="clanker-stake" className={HEADING}>
        Play {CLANKER_NAME} for PP
      </h2>
      <fieldset className="mt-4">
        <legend className="mb-2 text-xs tracking-widest text-white/60 uppercase">Stake</legend>
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="number"
            inputMode="numeric"
            min={CLANKER_STAKE.min}
            max={max}
            step={1}
            value={stakeText}
            onChange={(event) => setStakeText(event.target.value)}
            aria-label="Stake in points"
            aria-describedby="clanker-stake-hint"
            className="w-32 rounded-xl border border-white/20 bg-ink/60 px-3 py-2 text-lg font-bold text-white tabular-nums focus-visible:outline-2 focus-visible:outline-brand-gold"
          />
          {CLANKER_QUICK_STAKES.map((amount) => (
            <button key={amount} type="button" disabled={amount > max} aria-pressed={stake === amount} onClick={() => setStakeText(String(amount))} className={choiceClasses(stake === amount)}>
              {formatPoints(amount)}
            </button>
          ))}
        </div>
        <p id="clanker-stake-hint" className="mt-2 min-h-5 text-sm text-red-300">
          {hint}
        </p>
      </fieldset>

      {valid && (
        <div className="mt-2 rounded-xl border border-white/10 bg-white/5 p-4 text-sm">
          <div className="text-xs tracking-widest text-white/60 uppercase">If you win</div>
          <div className="mt-1 flex flex-wrap items-center gap-x-1.5 text-lg font-bold text-brand-gold tabular-nums">
            <CoinIcon kind="ppp" /> {formatPoints(botPrize(stake))} P-PP <span className="text-sm font-medium text-white/60">if you start (150%)</span>
          </div>
          <div className="flex flex-wrap items-center gap-x-1.5 text-lg font-bold text-brand-gold tabular-nums">
            <CoinIcon kind="ppp" /> {formatPoints(botPrize(stake, true))} P-PP <span className="text-sm font-medium text-white/60">if {CLANKER_NAME} starts (200%)</span>
          </div>
          <div className="mt-1 text-white/60">PP first, then P-PP. If you lose, it&apos;s gone; a draw gives it back.</div>
        </div>
      )}

      <ul className="mt-4 flex list-disc flex-col gap-1 pl-5 text-sm text-white/70">
        <li>
          A die decides who starts: 1 to {CLANKER_STARTS_UP_TO}, {CLANKER_NAME} (and a win pays double); {CLANKER_STARTS_UP_TO + 1} to 6, you.
        </li>
        <li>{CLANKER_NAME} plays as hard as in Play For Fun. Three days without a move and you lose the game.</li>
      </ul>

      {error && (
        <p role="alert" className="mt-4 text-sm text-red-300">
          {error}
        </p>
      )}
      <button type="button" onClick={start} disabled={!valid || starting} className={`${GOLD_BUTTON} mt-5 min-h-14 w-full text-center text-lg`}>
        {starting ? 'Starting…' : valid ? `Play for ${formatPoints(stake)}` : 'Play'}
      </button>
    </section>
  )
}

// vs Clanker for PP, from Play for PP: the server holds the game, rolls the
// die for who starts and plays Clanker's moves (backend/utils/gomokuClanker.js).
export default function GomokuClankerPP() {
  const shop = useApi(() => getGomokuShop(), [])
  const profile = useApi(() => getUser(getCurrentUserId()), [])
  const look = shop.data?.equipped ?? DEFAULTS

  const [loaded, setLoaded] = useState(false)
  const [game, setGame] = useState(null)
  const [points, setPoints] = useState(null)
  const [opening, setOpening] = useState(null)
  const [selected, setSelected] = useState(null)
  const [pending, setPending] = useState(null)
  const [impact, setImpact] = useState(null)
  const [error, setError] = useState('')
  const [replaying, setReplaying] = useState(false)
  const impacts = useRef(0)

  useEffect(() => {
    getGomokuClankerGame()
      .then(({ game: going, points: have }) => {
        setGame(going)
        setPoints(have)
      })
      .catch((loadError) => setError(loadError.message))
      .finally(() => setLoaded(true))
  }, [])

  // The die tumbles, lands on the server's roll, then the board.
  useEffect(() => {
    if (!opening) return
    const timer = setTimeout(
      () => {
        if (opening.step === 'rolling') {
          haptic(HAPTIC.land)
          setOpening({ ...opening, step: 'shown' })
        } else setOpening(null)
      },
      opening.step === 'rolling' ? TUMBLE_MS : SHOW_MS
    )
    return () => clearTimeout(timer)
  }, [opening])

  const hit = (x, y, wave, confirmed) => {
    impacts.current += 1
    setImpact({ x, y, wave, key: impacts.current, confirmed })
  }

  const start = async (stake) => {
    const answer = await startGomokuClankerGame(stake)
    walletChanged()
    setPoints(answer.points)
    setGame(answer.game)
    setReplaying(false)
    setSelected(null)
    setImpact(null)
    haptic(HAPTIC.pick)
    setOpening({ step: 'rolling', face: answer.game.firstRoll })
  }

  const mySeat = game?.mySeat ?? 1
  const clankerSeat = 1 - mySeat
  const clankerFirst = clankerSeat === 0
  const clankerPiece = pieceAgainst(look.piece, game?.clankerLook?.piece ?? 'piece.white')
  const myPiece = { id: look.piece, invert: false }
  const pieces = clankerFirst ? [clankerPiece, myPiece] : [myPiece, clankerPiece]
  const waves = clankerFirst ? [game?.clankerLook?.shockwave ?? DEFAULTS.shockwave, look.shockwave] : [look.shockwave, game?.clankerLook?.shockwave ?? DEFAULTS.shockwave]
  const over = game?.status === 'over'
  const moves = pending ? [...(game?.moves ?? []), pending] : (game?.moves ?? [])
  const myTurn = Boolean(game) && !over && !opening && !pending && game.current === mySeat

  const place = async () => {
    if (!myTurn || !selected) return
    const { x, y } = selected
    const sent = Date.now()
    setPending({ x, y, seat: mySeat })
    setSelected(null)
    hit(x, y, look.shockwave, true)
    try {
      const answer = await sendGomokuClankerMove({ x, y, version: game.version })
      const theirs = answer.game?.moves.length > game.moves.length + 1 ? answer.game.moves.at(-1) : null
      if (theirs) {
        const left = THINK_MS - (Date.now() - sent)
        if (left > 0) await new Promise((resolve) => setTimeout(resolve, left))
      }
      setGame(answer.game)
      setPoints(answer.points)
      if (theirs) hit(theirs.x, theirs.y, waves[clankerSeat])
      if (answer.game?.status === 'over') walletChanged()
    } catch (moveError) {
      setError(moveError.message)
      getGomokuClankerGame()
        .then(({ game: now }) => now && setGame(now))
        .catch(() => {})
    } finally {
      setPending(null)
    }
  }

  const giveUp = async () => {
    if (!window.confirm(`Give up? ${CLANKER_NAME} wins and your ${formatPoints(game.stake)} stake is gone.`)) return
    try {
      const answer = await giveUpGomokuClankerGame()
      setGame(answer.game)
      setPoints(answer.points)
      walletChanged()
    } catch (giveUpError) {
      setError(giveUpError.message)
    }
  }

  const again = () => {
    setGame(null)
    setReplaying(false)
    setError('')
  }

  const names = clankerFirst ? [CLANKER_NAME, 'You'] : ['You', CLANKER_NAME]
  let status = ''
  if (opening) status = opening.step === 'rolling' ? 'Rolling…' : clankerFirst ? `You rolled a ${opening.face}: ${CLANKER_NAME} starts. A win pays double!` : `You rolled a ${opening.face}: you start!`
  else if (game && over) {
    if (game.outcome === 'won') status = `You beat ${CLANKER_NAME}! +${formatPoints(game.prize)} P-PP`
    else if (game.outcome === 'draw') status = `The board is full: a draw. Your ${formatPoints(game.stake)} is back.`
    else status = game.endedBy === 'resign' ? `You gave up: ${CLANKER_NAME} wins.` : game.endedBy === 'forfeit' ? `Three days without a move: ${CLANKER_NAME} wins.` : `${CLANKER_NAME} wins with five in a row.`
  } else if (game) {
    if (pending) status = `${CLANKER_NAME} is thinking…`
    else if (selected) status = `${pointName(game.size, selected.x, selected.y)}: press Place piece, or pick another point.`
    else status = `Your turn. Tap a point to pick it. ${formatPoints(game.stake)} on it: a win pays ${formatPoints(game.prize)} P-PP.`
  }

  const result = !over
    ? null
    : game.outcome === 'draw'
      ? { title: 'Draw', detail: 'Your stake is back.', tone: 'draw' }
      : { title: `${names[game.winner]} wins!`, detail: game.outcome === 'won' ? `+${formatPoints(game.prize)} P-PP` : 'Five in a row.', tone: 'win' }

  const side = (seat) => (seat === null || seat === undefined ? null : seat === mySeat ? 0 : 1)
  const players = [
    { name: 'You', user: profile.data ?? null, piece: myPiece, first: Boolean(game) && !clankerFirst },
    { name: CLANKER_NAME, user: CLANKER_USER, piece: clankerPiece, first: Boolean(game) && clankerFirst },
  ]

  return (
    <GomokuPage back={BACK} subtitle={`vs ${CLANKER_NAME}, for PP. Win 150% of your stake, or 200% if ${CLANKER_NAME} starts.`} aside={<div className="flex flex-wrap items-center justify-center gap-2"><ClassicToggle /><SoundToggle /></div>}>
      {!loaded && <p className="text-center text-white/70">Loading…</p>}
      {error && (
        <p role="alert" className="text-center text-red-300">
          {error}
        </p>
      )}

      {loaded && !game && <StakePicker points={points} onStart={start} />}

      {game && (
        <>
          <PlayersBar players={players} current={opening || over ? null : side(pending ? clankerSeat : game.current)} winner={side(game.winner)} over={over} />

          {opening ? (
            <section className="flex flex-col items-center gap-3 rounded-2xl border border-white/10 bg-ink/50 p-5 text-center" aria-label="Who starts">
              <p className="text-sm font-semibold tracking-widest text-white/60 uppercase">Who starts?</p>
              <Die value={opening.face} rolling={opening.step === 'rolling'} />
            </section>
          ) : replaying ? (
            <ReplayView
              size={game.size}
              moves={game.moves}
              pieceFor={(seat) => pieces[seat]}
              boardId={look.board}
              gridId={look.grid}
              winLine={game.winLine}
              waveFor={(seat) => waves[seat]}
              names={names}
              onClose={() => setReplaying(false)}
              boardClassName={BOARD_SIZE}
            />
          ) : (
            <div className={BOARD_SIZE}>
              <Board
                size={game.size}
                moves={moves}
                pieceFor={(seat) => pieces[seat]}
                boardId={look.board}
                gridId={look.grid}
                ghost={pieces[mySeat]}
                selected={selected}
                onSelect={(x, y) => myTurn && setSelected({ x, y })}
                canPlay={myTurn}
                winLine={game.winLine}
                impact={impact}
                result={result}
                label="The board, 15 by 15"
              />
            </div>
          )}

          {!replaying && (
            <p className={`-mt-2 min-h-6 text-center text-lg font-semibold ${game.outcome === 'won' ? 'text-brand-gold' : 'text-white'}`} aria-live="polite">
              {status}
            </p>
          )}

          {over
            ? !replaying && (
                <div className="flex flex-col items-center gap-3 sm:flex-row sm:justify-center">
                  <button type="button" onClick={again} className={`${GOLD_BUTTON} min-h-14 w-full text-center text-lg sm:w-60`}>
                    Play again
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      wakeAudio()
                      setReplaying(true)
                    }}
                    className={`${QUIET_BUTTON} min-h-14 w-full text-center text-lg sm:w-60`}
                  >
                    ▶ Watch the replay
                  </button>
                </div>
              )
            : !opening && (
                <>
                  <button type="button" onClick={place} disabled={!selected || !myTurn} className={`${GOLD_BUTTON} min-h-14 w-full text-center text-lg sm:mx-auto sm:w-80`}>
                    Place piece
                  </button>
                  <button type="button" onClick={giveUp} disabled={Boolean(pending)} className={`${QUIET_BUTTON} self-center text-center`}>
                    Give up
                  </button>
                </>
              )}
        </>
      )}
    </GomokuPage>
  )
}
