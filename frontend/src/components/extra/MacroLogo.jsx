// Macro Log Kaverit's logo: a dumbbell made of chicken, on a green tile
// (Gym Kaverit's dumbbell is on red). The bar is a bone, the weights are two
// fried drumsticks, and the bone's knobs poke out at both ends. It is drawn
// level, left half then its mirror, and turned to the diagonal. No ids, so
// any number can share a page. `size`: lg for the Extra page's cards, sm for
// a notification's header.

const BONE = '#FFF4E0'
const BONE_EDGE = '#C9B08A'
const MEAT = '#D9822B'
const MEAT_EDGE = '#7A3E0E'
const SHINE = '#F7C46A'
const CRISP = '#A35A1A'

const SIZES = {
  lg: ['size-12 rounded-xl', 'size-9'],
  sm: ['size-6 rounded-md', 'size-5'],
}

function Drumstick({ mirror }) {
  return (
    <g transform={mirror ? 'matrix(-1 0 0 1 24 0)' : undefined}>
      <circle cx="2" cy="10.4" r="1.6" fill={BONE} stroke={BONE_EDGE} strokeWidth=".5" />
      <circle cx="2" cy="13.6" r="1.6" fill={BONE} stroke={BONE_EDGE} strokeWidth=".5" />
      <rect x="2" y="10.8" width="3" height="2.4" fill={BONE} />
      <path
        d="M10.6 10.9C9.7 9.8 9.4 7.6 7.5 7.6 5.5 7.6 4.2 9.6 4.2 12s1.3 4.4 3.3 4.4c1.9 0 2.2-2.2 3.1-3.3.2-.3.2-1.9 0-2.2z"
        fill={MEAT}
        stroke={MEAT_EDGE}
        strokeWidth=".7"
        strokeLinejoin="round"
      />
      <path d="M5.6 10.4c.3-.9.9-1.6 1.8-1.8" fill="none" stroke={SHINE} strokeWidth="1" strokeLinecap="round" />
      <circle cx="8.2" cy="11.1" r=".38" fill={CRISP} />
      <circle cx="6.3" cy="13.4" r=".38" fill={CRISP} />
      <circle cx="8.4" cy="14.4" r=".33" fill={CRISP} />
    </g>
  )
}

export default function MacroLogo({ size = 'lg' }) {
  const [tile, icon] = SIZES[size]
  return (
    <span className={`flex shrink-0 items-center justify-center bg-[#15803D] ${tile}`} aria-hidden="true">
      <svg viewBox="0 0 24 24" className={icon}>
        <g transform="rotate(-45 12 12) translate(12 12) scale(1.08) translate(-12 -12)">
          <rect x="9" y="10.8" width="6" height="2.4" fill={BONE} stroke={BONE_EDGE} strokeWidth=".5" />
          <Drumstick />
          <Drumstick mirror />
        </g>
      </svg>
    </span>
  )
}
