import { useEffect, useRef, useState } from 'react'
import { Reorder, useDragControls } from 'motion/react'
import { Mini } from './PickerParts'
import { PLACE_COLOURS, stars } from './pickerText'

// The play page's ranking (pages/FilmPickerPlay.jsx), in order. A slip can
// be fixed by hand: each row has a grip on the right to hold and drag it up
// or down, and the rows slide out of its way. Only the grip drags, so
// scrolling the list on a phone never moves a film; on a touch screen the
// grip also has to be held a moment first. The arrow keys move a focused
// grip one place.
//   ranking    the films, in order (#1 first); `limit` of them are shown
//   onMove     (id, to): a film was moved to place `to` (0 is #1).
//              Resolves to whether it was saved.

// How long a finger has to rest on the grip before the row comes loose.
const HOLD_MS = 180

function GripIcon() {
  return (
    <svg width="14" height="20" viewBox="0 0 14 20" aria-hidden="true" fill="currentColor">
      {[4, 10, 16].map((y) => (
        <g key={y}>
          <circle cx="4" cy={y} r="1.7" />
          <circle cx="10" cy={y} r="1.7" />
        </g>
      ))}
    </svg>
  )
}

function Row({ id, place, film, top, phase, showRating, disabled, onDrop, onStep }) {
  const controls = useDragControls()
  const timer = useRef(null)
  const [holding, setHolding] = useState(false)
  const [dragging, setDragging] = useState(false)
  useEffect(() => () => clearTimeout(timer.current), [])

  const grab = (e) => {
    if (disabled || e.button > 0) return
    if (e.pointerType === 'mouse') {
      controls.start(e)
      return
    }
    // A finger: hold first, so a quick swipe on the grip never moves it.
    const pointer = e.nativeEvent
    setHolding(true)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => controls.start(pointer), HOLD_MS)
  }
  const letGo = () => {
    clearTimeout(timer.current)
    setHolding(false)
  }
  const step = (e) => {
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return
    e.preventDefault()
    e.stopPropagation()
    if (!disabled) onStep(id, e.key === 'ArrowUp' ? -1 : 1)
  }

  return (
    <Reorder.Item
      value={id}
      dragListener={false}
      dragControls={controls}
      onDragStart={() => setDragging(true)}
      onDragEnd={() => {
        setDragging(false)
        setHolding(false)
        onDrop(id)
      }}
      layout="position"
      transition={{ type: 'spring', stiffness: 520, damping: 40 }}
      whileDrag={{ scale: 1.02, zIndex: 20 }}
      className={`relative grid grid-cols-[1.75rem_1.75rem_minmax(0,1fr)_auto] items-center gap-2 rounded-lg px-1 py-1 ${
        dragging ? 'bg-plum shadow-xl shadow-black/60 ring-1 ring-brand-gold/60' : top ? 'bg-[#2a2216] shadow-[inset_3px_0_0_var(--color-brand-gold)]' : 'bg-[#1d1828]'
      }`}
    >
      <span className={`text-center font-['Bebas_Neue'] text-lg ${PLACE_COLOURS[place] ?? 'text-white/50'}`}>{place + 1}</span>
      <Mini film={film} />
      <span className="min-w-0 text-sm font-semibold leading-tight text-white">
        <span className="block truncate">
          {phase && <span className="mr-1 rounded bg-plum px-1 text-[10px] font-bold text-violet-200">P{phase}</span>}
          {film?.title}
        </span>
        <small className="block font-normal text-white/50">
          {film?.year ?? ''}
          {showRating && ` · ${stars(film?.rating)}`}
        </small>
      </span>
      <button
        type="button"
        disabled={disabled}
        onPointerDown={grab}
        onPointerUp={letGo}
        onPointerCancel={letGo}
        onKeyDown={step}
        onContextMenu={(e) => e.preventDefault()}
        aria-label={`Move ${film?.title ?? 'this film'}, now #${place + 1}: hold and drag, or use the up and down arrow keys`}
        className={`grid h-10 w-9 cursor-grab touch-none select-none place-items-center [-webkit-touch-callout:none] rounded-md text-white/40 transition-colors hover:bg-white/10 hover:text-white active:cursor-grabbing disabled:cursor-default disabled:opacity-30 ${
          holding || dragging ? 'bg-brand-gold/20 text-brand-gold' : ''
        }`}
      >
        <GripIcon />
      </button>
    </Reorder.Item>
  )
}

export default function RankingList({ ranking, limit, byId, need, mode, showRating, disabled, onMove }) {
  // The order while a row is being dragged, and until the move is saved
  // (so the row doesn't jump back while it's on its way): kept only for
  // the `ranking` it was dragged from, so a new one from the server wins.
  const [dragged, setDragged] = useState(null)
  const full = dragged?.from === ranking ? dragged.order : ranking
  const shown = full.slice(0, limit)

  const reorder = (next) => setDragged({ from: ranking, order: [...next, ...full.slice(limit)] })
  const send = async (id, to) => {
    if (!(await onMove(id, to))) setDragged(null)
  }
  const drop = (id) => {
    const to = full.indexOf(id)
    if (to === ranking.indexOf(id)) setDragged(null)
    else send(id, to)
  }
  const step = (id, by) => {
    const to = ranking.indexOf(id) + by
    if (to >= 0 && to < ranking.length) send(id, to)
  }

  return (
    <Reorder.Group axis="y" values={shown} onReorder={reorder} className="grid gap-1">
      {shown.map((id, i) => {
        const film = byId.get(id)
        return (
          <Row
            key={id}
            id={id}
            place={i}
            film={film}
            top={i < need}
            phase={mode === 'mcu' ? film?.phase : null}
            showRating={showRating}
            disabled={disabled}
            onDrop={drop}
            onStep={step}
          />
        )
      })}
    </Reorder.Group>
  )
}
