// Macro Log Kaverit's logo: a white fork and knife on a blue tile (the
// Ocean theme's blue; Gym Kaverit's dumbbell is on red). `size`: lg for the
// Extra page's cards, sm for a notification's header.

const SIZES = {
  lg: ['size-12 rounded-xl', 'size-7'],
  sm: ['size-6 rounded-md', 'size-4'],
}

export default function MacroLogo({ size = 'lg' }) {
  const [tile, icon] = SIZES[size]
  return (
    <span className={`flex shrink-0 items-center justify-center bg-[#2563EB] text-white ${tile}`} aria-hidden="true">
      <svg viewBox="0 0 24 24" className={icon} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M5 3v6a3 3 0 0 0 6 0V3M8 3v18" />
        <path d="M18 21V3c-2 1.5-3 4-3 7v4h3" />
      </svg>
    </span>
  )
}
