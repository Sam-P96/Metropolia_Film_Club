import { useEffect, useRef, useState } from 'react'
import { INC, n2, parseKg } from '../../utils/gym/logic'
import { buzz } from '../../utils/extra/haptics'

// Gym Kaverit's small parts (pages/GymKaverit.jsx): icons, sheets, steppers,
// the weight picker and the drag-to-reorder list.

const PATHS = {
  back: <path d="M19 12H5M12 19l-7-7 7-7" />,
  tick: <path d="M20 6 9 17l-5-5" />,
  more: <path d="M5 12h.01M12 12h.01M19 12h.01" strokeWidth="3.5" />,
  x: <path d="M18 6 6 18M6 6l12 12" />,
  plus: <path d="M12 5v14M5 12h14" />,
  tune: <path d="M4 7h9M17 7h3M4 17h3M11 17h9M15 4v6M9 14v6" />,
  note: <path d="M20 14V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h9zM14 20v-6h6M8 9h8M8 13h3" />,
  gym: <path d="M6 6v12M18 6v12M3 9v6M21 9v6M6 12h12" />,
  line: <path d="M4 19V5M4 19h16M7 15l4-5 3 3 5-7" />,
  clock: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </>
  ),
  share: <path d="M12 15V3M7.5 7.5 12 3l4.5 4.5M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7" />,
  swap: <path d="M7 4 3 8l4 4M3 8h14M17 12l4 4-4 4M21 16H7" />,
  lock: (
    <>
      <rect x="5" y="11" width="14" height="10" rx="2" />
      <path d="M8 11V7a4 4 0 0 1 8 0v4" />
    </>
  ),
  next: <path d="M5 12h14M13 6l6 6-6 6" />,
  gear: (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
    </>
  ),
}

export function Icon({ name }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      {PATHS[name]}
    </svg>
  )
}

// The site's mark, for the rest alert.
export function Logo() {
  return (
    <span className="logo">
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M4 2.5v19a1 1 0 0 0 1.5.9l16.5-9.5a1 1 0 0 0 0-1.8L5.5 1.6A1 1 0 0 0 4 2.5z" />
      </svg>
    </span>
  )
}

// A bottom sheet. Escape closes it (or goes back to the sheet before), and
// so does a tap beside it, for the ones where nothing typed would be lost.
export function Sheet({ title, label, onClose, closeOnBackdrop = false, children }) {
  const ref = useRef(null)
  useEffect(() => {
    const dialog = ref.current
    if (!dialog.open) dialog.showModal()
    return () => {
      if (dialog.open) dialog.close()
    }
  }, [])
  return (
    <dialog
      ref={ref}
      aria-label={label ?? (typeof title === 'string' ? title : 'Options')}
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      onClick={(event) => {
        if (closeOnBackdrop && event.target === ref.current) onClose()
      }}
    >
      <div className="sheet">
        {title !== undefined && (
          <div className="row sp">
            <h2>{title}</h2>
            <button type="button" className="ib" onClick={onClose} aria-label="Close">
              <Icon name="x" />
            </button>
          </div>
        )}
        {children}
      </div>
    </dialog>
  )
}

// − value +, within `min` and `max`. From 1, + goes straight to `by`.
export function Stepper({ label, value, shown = value, by, min, max, onChange }) {
  return (
    <div>
      <span className="lab">{label}</span>
      <div className="step">
        <button type="button" className="ib" aria-label={`Less: ${label}`} onClick={() => onChange(Math.max(min, value - by))}>
          −
        </button>
        <b className="num">{shown}</b>
        <button type="button" className="ib" aria-label={`More: ${label}`} onClick={() => onChange(Math.min(max, value === 1 && by > 1 ? by : value + by))}>
          +
        </button>
      </div>
    </div>
  )
}

// The weight: typed, or nudged with the buttons. What's typed counts as
// it's typed. Give it a new key when the weight changes some other way.
export function WeightPicker({ weight, type, onChange }) {
  const [text, setText] = useState(() => n2(weight))
  const nudge = (by) => {
    const next = Math.max(0, Math.round((weight + by) * 100) / 100)
    setText(n2(next))
    onChange(next)
  }
  return (
    <div>
      <div className="big">
        <input
          inputMode="decimal"
          autoComplete="off"
          value={text}
          aria-label="Weight in kg"
          onChange={(event) => {
            setText(event.target.value)
            onChange(parseKg(event.target.value))
          }}
          onBlur={() => setText(n2(weight))}
        />
        {type === 'dumbbell' ? 'kg each' : 'kg'}
      </div>
      <div className="inc" style={{ marginTop: 14 }}>
        {INC.map((x) => (
          <button type="button" key={`+${x}`} className="up" onClick={() => nudge(x)}>
            +{x}
          </button>
        ))}
        {INC.map((x) => (
          <button type="button" key={`-${x}`} onClick={() => nudge(-x)}>
            −{x}
          </button>
        ))}
      </div>
    </div>
  )
}

export function Chips({ label, children }) {
  return (
    <div>
      {label && <span className="lab">{label}</span>}
      <div className="chips">{children}</div>
    </div>
  )
}

export function Chip({ on, onClick, children, className = '' }) {
  return (
    <button type="button" className={`chip ${className}`} aria-pressed={on} onClick={onClick}>
      {children}
    </button>
  )
}

export function Segments({ options, value, onChange, style }) {
  return (
    <div className="seg" style={style}>
      {options.map(([key, text]) => (
        <button type="button" key={String(key)} aria-pressed={value === key} onClick={() => onChange(key)}>
          {text}
        </button>
      ))}
    </div>
  )
}

export function Grip({ index, count, name }) {
  return (
    <button
      type="button"
      className="grip"
      data-grip={index}
      hidden={count < 2}
      aria-label={`Move ${name}, now ${index + 1} of ${count}: hold and drag, or use the up and down arrow keys`}
    >
      <svg width="14" height="20" viewBox="0 0 14 20" aria-hidden="true" fill="currentColor">
        {[4, 10, 16].map((y) => (
          <g key={y}>
            <circle cx="4" cy={y} r="1.7" />
            <circle cx="10" cy={y} r="1.7" />
          </g>
        ))}
      </svg>
    </button>
  )
}

// As the Favourite Film Picker's RankingList.jsx: a finger holds first, so
// a quick swipe never moves a row.
const HOLD_MS = 180

// A list whose rows (data-row) move by their grip (Grip): held and dragged,
// scrolling along near an edge, or with the arrow keys. `onMove(from, to)`.
export function Sortable({ onMove, className = '', style, children }) {
  const listRef = useRef(null)
  const moveRef = useRef(onMove)
  useEffect(() => {
    moveRef.current = onMove
  })

  useEffect(() => {
    const list = listRef.current
    let d = null

    const rowsOf = () => [...list.querySelectorAll(':scope > [data-row]')]
    const reset = () => {
      list.classList.remove('sorting')
      for (const row of rowsOf()) {
        row.style.transform = ''
        row.classList.remove('drag', 'drop')
      }
    }

    function lift() {
      if (!d?.g.isConnected) {
        d = null
        return
      }
      d.row = d.g.closest('[data-row]')
      d.rows = rowsOf()
      d.from = d.to = d.rows.indexOf(d.row)
      if (d.from < 0) {
        d = null
        return
      }
      d.box = d.rows.map((row) => {
        const box = row.getBoundingClientRect()
        return { a: box.top, b: box.bottom }
      })
      const dialog = list.closest('dialog')
      d.sc = dialog ?? document.scrollingElement
      d.s0 = d.sc.scrollTop
      d.max = d.sc.scrollHeight - d.sc.clientHeight
      d.y0 = d.y
      const gap = d.rows[d.from + 1] ? d.box[d.from + 1].a - d.box[d.from].b : d.from > 0 ? d.box[d.from].a - d.box[d.from - 1].b : 0
      d.gap = d.box[d.from].b - d.box[d.from].a + gap
      d.on = true
      list.classList.add('sorting')
      d.row.classList.add('drag')
      buzz('lift')
      frame()
    }

    function frame() {
      if (!d?.on) return
      if (!d.row.isConnected) {
        d = null
        return
      }
      const view = d.sc === document.scrollingElement ? { top: 0, bottom: innerHeight } : d.sc.getBoundingClientRect()
      const top = view.top + 90 - d.y
      const bottom = d.y - (view.bottom - 130)
      if (top > 0) d.sc.scrollTop = Math.max(0, d.sc.scrollTop - Math.min(12, top / 6))
      else if (bottom > 0) d.sc.scrollTop = Math.min(d.max, d.sc.scrollTop + Math.min(12, bottom / 6))
      const { box, from } = d
      const me = box[from]
      const dy = Math.min(box.at(-1).b - me.b, Math.max(box[0].a - me.a, d.y - d.y0 + d.sc.scrollTop - d.s0))
      let to = from
      box.forEach((b, j) => {
        const mid = (b.a + b.b) / 2
        if (j > from && me.b + dy > mid) to = j
        if (j < from && me.a + dy < mid) to = Math.min(to, j)
      })
      if (to !== d.to) buzz('tick')
      d.to = to
      d.row.style.transform = `translateY(${dy}px)`
      d.rows.forEach((row, j) => {
        if (j !== from) row.style.transform = j > from && j <= to ? `translateY(${-d.gap}px)` : j < from && j >= to ? `translateY(${d.gap}px)` : ''
      })
      d.raf = requestAnimationFrame(frame)
    }

    function letGo(event, cancel) {
      if (!d || event.pointerId !== d.id) return
      clearTimeout(d.t)
      d.g.classList.remove('held')
      if (!d.on) {
        d = null
        return
      }
      cancelAnimationFrame(d.raf)
      d.on = false
      const { box, from, row } = d
      const to = cancel ? from : d.to
      buzz('drop')
      row.classList.add('drop')
      row.style.transform = `translateY(${to > from ? box[to].b - box[from].b : box[to].a - box[from].a}px)`
      if (cancel) d.rows.forEach((other, j) => j !== from && (other.style.transform = ''))
      setTimeout(() => {
        d = null
        reset()
        if (to !== from) moveRef.current(from, to)
      }, 150)
    }

    const down = (event) => {
      const g = event.target.closest('[data-grip]')
      if (!g || g.closest('[data-sortable]') !== list || event.button > 0 || d) return
      d = { g, id: event.pointerId, y: event.clientY, on: false }
      try {
        g.setPointerCapture(event.pointerId)
      } catch {
        // Still works without it, just less smoothly.
      }
      if (event.pointerType === 'mouse') lift()
      else {
        g.classList.add('held')
        d.t = setTimeout(lift, HOLD_MS)
      }
    }
    const move = (event) => {
      if (d && event.pointerId === d.id) d.y = event.clientY
    }
    const up = (event) => letGo(event, false)
    const cancel = (event) => letGo(event, true)
    const menu = (event) => {
      if (event.target.closest('[data-grip]')) event.preventDefault()
    }
    const key = (event) => {
      const g = event.target.closest?.('[data-grip]')
      if (!g || g.closest('[data-sortable]') !== list || d || !['ArrowUp', 'ArrowDown'].includes(event.key)) return
      event.preventDefault()
      const i = Number(g.dataset.grip)
      const j = i + (event.key === 'ArrowUp' ? -1 : 1)
      if (j < 0 || j >= rowsOf().length) return
      moveRef.current(i, j)
      requestAnimationFrame(() => list.querySelector(`[data-grip="${j}"]`)?.focus())
    }

    list.addEventListener('pointerdown', down)
    list.addEventListener('contextmenu', menu)
    list.addEventListener('keydown', key)
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', cancel)
    return () => {
      list.removeEventListener('pointerdown', down)
      list.removeEventListener('contextmenu', menu)
      list.removeEventListener('keydown', key)
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', cancel)
      if (d) cancelAnimationFrame(d.raf)
    }
  }, [])

  return (
    <div ref={listRef} data-sortable="" className={className} style={style}>
      {children}
    </div>
  )
}
