import '@fontsource/bebas-neue'
import { Link } from 'react-router-dom'
import { motion, useReducedMotion } from 'motion/react'
import GameBackdrop from '../GameBackdrop'

// Wormhole Serpent's look: deep space violet, a cyan rim of light where the
// field folds back on itself, and the serpent's neko pink.
export const SERPENT_BACKDROP = '#1A0B3D'
export const CARD = 'rounded-2xl border border-[#7b5cff]/35 bg-[#0d0820]/80 p-5 shadow-xl shadow-black/40 backdrop-blur-md sm:p-6'
export const HEADING = "font-['Bebas_Neue'] text-2xl tracking-wide text-[#9fe8ff]"
export const PINK = '#ff8fcf'
export const CYAN = '#4cc9ff'

// A glow over the page behind the game: violet and cyan pools that swirl
// slowly, like light bending round a wormhole. `className`: its stacking.
export function WormholeGlow({ className = '-z-10' }) {
  const reduce = useReducedMotion()
  return (
    <motion.div
      aria-hidden="true"
      className={`pointer-events-none fixed inset-0 ${className}`}
      style={{
        backgroundImage:
          'radial-gradient(ellipse 70% 50% at 50% 18%, rgba(123,92,255,0.42), transparent 70%), radial-gradient(ellipse 60% 55% at 8% 85%, rgba(76,201,255,0.32), transparent 70%), radial-gradient(ellipse 55% 50% at 94% 62%, rgba(255,143,207,0.26), transparent 70%)',
      }}
      initial={{ opacity: 0 }}
      animate={reduce ? { opacity: 0.85 } : { opacity: [0.6, 1, 0.6] }}
      transition={reduce ? { duration: 1.2 } : { duration: 9, repeat: Infinity, ease: 'easeInOut' }}
    />
  )
}

// A portal: a dark hole in a ring of cyan light, seen side on.
function Portal({ cx }) {
  return (
    <>
      <ellipse cx={cx} cy="20" rx="9" ry="17" fill="url(#serpent-hole)" />
      <ellipse cx={cx} cy="20" rx="7" ry="15" fill="none" stroke="#4cc9ff" strokeWidth="1.5" opacity="0.85" />
    </>
  )
}

// The logo: the serpent coming out of a portal on the left in a straight
// line, its arrow head heading for another portal on the right.
export function SerpentLogo({ size = 40 }) {
  const w = size * 2.4
  return (
    <svg width={w} height={size} viewBox="0 0 96 40" aria-hidden="true">
      <defs>
        <radialGradient id="serpent-hole" cx="50%" cy="50%" r="50%">
          <stop offset="0" stopColor="#000" />
          <stop offset="0.55" stopColor="#1a0b3d" />
          <stop offset="0.8" stopColor="#7b5cff" />
          <stop offset="1" stopColor="#4cc9ff" stopOpacity="0" />
        </radialGradient>
      </defs>
      <Portal cx={12} />
      <Portal cx={84} />
      {/* The tail, straight, the first orb still half in the left portal. */}
      {[16, 25, 34, 43, 52].map((cx) => (
        <circle key={cx} cx={cx} cy="20" r="3.2" fill="#f4f1ff" style={{ filter: 'drop-shadow(0 0 3px #f4f1ff)' }} />
      ))}
      <path d="M72 20 L59 12.5 L61.5 20 L59 27.5 Z" fill={PINK} stroke="#fff" strokeWidth="1" style={{ filter: `drop-shadow(0 0 4px ${PINK})` }} />
    </svg>
  )
}

// "Wormhole Serpent", "Serpent" in the club's gold.
export function SerpentTitle() {
  return (
    <>
      Wormhole <span className="text-brand-gold">Serpent</span>
    </>
  )
}

export default function SerpentPage({ subtitle, aside, children }) {
  return (
    <>
      <GameBackdrop to={SERPENT_BACKDROP} />
      <WormholeGlow />
      <div className="mx-auto flex w-full max-w-3xl animate-page-in flex-col gap-6 px-4 py-8 motion-reduce:animate-none sm:py-12">
        <Link to="/games" className="self-start text-sm text-white/60 hover:text-white">
          ← Games
        </Link>
        <header className="-mt-2 flex flex-col items-center gap-2 text-center">
          <SerpentLogo size={52} />
          <h1 className="font-['Bebas_Neue'] text-5xl leading-none tracking-wide text-white drop-shadow-[0_0_18px_rgba(76,201,255,0.4)]">
            <SerpentTitle />
          </h1>
          {subtitle && <p className="max-w-xl text-white/70">{subtitle}</p>}
          {aside}
        </header>
        {children}
      </div>
    </>
  )
}
