// The arrows under the game, like Ruin Run's buttons: as wide as the game,
// left and right side by side on the left, up over down on the right.
// `onPress` gets 0 to 3 (up, right, down, left) the moment a finger or the
// mouse goes down, so a turn is never late, and `onRelease` the same when
// it lifts (held down the way the serpent's going, it speeds up). `style`:
// its width and height.
const BUTTON =
  'grid min-h-0 min-w-0 flex-1 cursor-pointer touch-none place-items-center rounded-2xl border border-[#7b5cff]/45 bg-[#1b1240]/90 text-[#e6dcff] shadow-[inset_0_-3px_0_rgba(0,0,0,0.35)] transition-colors select-none [-webkit-tap-highlight-color:transparent] [-webkit-touch-callout:none] active:border-[#4cc9ff] active:bg-[#2b1f63] active:text-white'

// A solid triangle pointing `d` (0 to 3: up, right, down, left).
function Triangle({ d }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="size-[clamp(22px,6vw,34px)] drop-shadow-[0_0_6px_rgba(76,201,255,0.45)]" style={{ transform: `rotate(${d * 90}deg)` }}>
      <path d="M12 4 21 19H3Z" fill="currentColor" strokeLinejoin="round" stroke="currentColor" strokeWidth="2" />
    </svg>
  )
}

function Arrow({ d, label, onPress, onRelease }) {
  return (
    <button
      type="button"
      tabIndex={-1}
      aria-label={label}
      onPointerDown={(event) => {
        event.preventDefault()
        // Kept until it lifts, even if the finger slides off the button.
        event.currentTarget.setPointerCapture?.(event.pointerId)
        onPress(d)
      }}
      onPointerUp={() => onRelease(d)}
      onPointerCancel={() => onRelease(d)}
      onContextMenu={(event) => event.preventDefault()}
      className={BUTTON}
    >
      <Triangle d={d} />
    </button>
  )
}

export default function DirectionPad({ onPress, onRelease, style }) {
  return (
    <div role="group" aria-label="Steering arrows" className="flex shrink-0 items-stretch justify-between gap-3" style={style}>
      <div className="flex w-[44%] gap-2">
        <Arrow d={3} label="Left" onPress={onPress} onRelease={onRelease} />
        <Arrow d={1} label="Right" onPress={onPress} onRelease={onRelease} />
      </div>
      <div className="flex w-[30%] flex-col gap-2">
        <Arrow d={0} label="Up" onPress={onPress} onRelease={onRelease} />
        <Arrow d={2} label="Down" onPress={onPress} onRelease={onRelease} />
      </div>
    </div>
  )
}
