import { useEffect, useRef } from 'react'
import { K, MACROS } from '../../utils/macro/logic'

// Macro Log Kaverit's small parts (pages/MacroLogKaverit.jsx): icons,
// sheets, switches, boxes and the macro bars.

const PATHS = {
  back: <path d="M19 12H5M12 19l-7-7 7-7" />,
  left: <path d="m15 6-6 6 6 6" />,
  right: <path d="m9 6 6 6-6 6" />,
  tick: <path d="M20 6 9 17l-5-5" />,
  more: <path d="M5 12h.01M12 12h.01M19 12h.01" strokeWidth="3.5" />,
  x: <path d="M18 6 6 18M6 6l12 12" />,
  plus: <path d="M12 5v14M5 12h14" />,
  book: <path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3zM5 17a3 3 0 0 1 3-3h11M9 8h6" />,
  food: <path d="M4 11h16a8 8 0 0 1-5 7.5V20H9v-1.5A8 8 0 0 1 4 11zM9 7c0-1.5 1.5-1.5 1.5-3M14 7c0-1.5 1.5-1.5 1.5-3" />,
  line: <path d="M4 19V5M4 19h16M7 15l4-5 3 3 5-7" />,
  tune: <path d="M4 7h9M17 7h3M4 17h3M11 17h9M15 4v6M9 14v6" />,
  copy: (
    <>
      <rect x="9" y="9" width="11" height="11" rx="2" />
      <path d="M5 15V6a2 2 0 0 1 2-2h8" />
    </>
  ),
  bolt: <path d="M13 3 5 14h6l-1 7 8-11h-6z" />,
  save: <path d="M6 4h12v16l-6-4-6 4z" />,
  dl: <path d="M12 4v11M7.5 11l4.5 4.5 4.5-4.5M5 20h14" />,
  code: <path d="M9 5C7 5 7 6.5 7 8.5S6 12 4.5 12C6 12 7 13.5 7 15.5S7 19 9 19M15 5c2 0 2 1.5 2 3.5s1 3.5 2.5 3.5c-1.5 0-2.5 1.5-2.5 3.5S17 19 15 19" />,
}

export function Icon({ name }) {
  return (
    <svg className="i" viewBox="0 0 24 24" aria-hidden="true">
      {PATHS[name]}
    </svg>
  )
}

// A bottom sheet. Escape closes it (or goes back to the sheet before), and
// so does a tap beside it, for the ones where nothing typed would be lost.
export function Sheet({ title, label, onClose, closeOnBackdrop = false, tall = false, tight = false, children }) {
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
      className={tall ? 'tall' : undefined}
      aria-label={label ?? (typeof title === 'string' ? title : 'Options')}
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      onClick={(event) => {
        if (closeOnBackdrop && event.target === ref.current) onClose()
      }}
    >
      <div className={`sheet ${tight ? 'tight' : ''}`}>
        <div className="row sp">
          <h2>{title}</h2>
          <button type="button" className="ib" onClick={onClose} aria-label="Close" style={{ margin: '-6px -8px -6px 0' }}>
            <Icon name="x" />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}

// A row of buttons, one pressed: `options` [[value, label]].
export function Seg({ options, value, onChange, small = false, label }) {
  return (
    <div className={`seg ${small ? 'sml' : ''}`} role={label ? 'group' : undefined} aria-label={label}>
      {options.map(([key, text]) => (
        <button type="button" key={key} aria-pressed={String(key) === String(value)} onClick={() => onChange(key)}>
          {text}
        </button>
      ))}
    </div>
  )
}

export function Check({ on, onChange, title, sub }) {
  return (
    <button type="button" className="ck" role="checkbox" aria-checked={Boolean(on)} onClick={() => onChange(!on)}>
      <span className="bx">
        <Icon name="tick" />
      </span>
      <span>
        <b>{title}</b>
        {sub && (
          <>
            <br />
            <span className="dim sm">{sub}</span>
          </>
        )}
      </span>
    </button>
  )
}

// A number box with a label and its unit after it.
export function Field({ id, label, suffix, value, onChange, placeholder, inputMode = 'decimal', ...rest }) {
  const input = (
    <input
      className="in num"
      id={id}
      inputMode={inputMode}
      autoComplete="off"
      value={value ?? ''}
      placeholder={placeholder}
      onChange={(event) => onChange(event.target.value)}
      {...rest}
    />
  )
  return (
    <div>
      <label htmlFor={id}>{label}</label>
      {suffix ? (
        <div className="suf">
          {input}
          <span>{suffix}</span>
        </div>
      ) : (
        input
      )}
    </div>
  )
}

// Carbs, fat and protein, against the goal's grams (`goal`) if there's one.
export function Macros({ n, goal }) {
  return (
    <div className="mac">
      {MACROS.map(([k, label]) => (
        <div key={k} className={k}>
          <p className="sm dim">
            <span className={`dot ${k}`} />
            {label}
          </p>
          <p className="num">
            <b>{Math.round(n[k])}</b> <span className="dim sm">{goal ? `/ ${Math.round(goal[k])} g` : 'g'}</span>
          </p>
          {goal && (
            <div className="track">
              <i style={{ width: `${goal[k] ? Math.min(100, (n[k] / goal[k]) * 100) : 0}%` }} />
            </div>
          )}
        </div>
      ))}
    </div>
  )
}

export function NutBox({ n }) {
  return (
    <div className="card">
      <div className="kc md num">
        <strong>{K(n.k)}</strong>
        <span className="dim">kcal</span>
      </div>
      <Macros n={n} />
    </div>
  )
}

// The calories, carbs, fat and protein in one row, under the calculator.
export function NutRow({ n }) {
  return (
    <div className="nrow num">
      <p>
        <b>{K(n.k)}</b> <span className="dim sm">kcal</span>
      </p>
      {MACROS.map(([k, label]) => (
        <p key={k}>
          <span className="sm dim">
            <span className={`dot ${k}`} />
            {label}
          </span>
          <br />
          <b>{Math.round(n[k])}</b> <span className="dim sm">g</span>
        </p>
      ))}
    </div>
  )
}

// The four meals' names as buttons, one pressed.
export function MealChips({ meals, value, onChange }) {
  return (
    <div>
      <span className="lab">Meal</span>
      <div className="chips">
        {meals.map((name, i) => (
          <button type="button" key={name} className="chip" aria-pressed={value === i} onClick={() => onChange(i)}>
            {name}
          </button>
        ))}
      </div>
    </div>
  )
}
