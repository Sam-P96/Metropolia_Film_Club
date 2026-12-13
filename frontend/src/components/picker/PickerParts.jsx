import '@fontsource/bebas-neue'
import { Link } from 'react-router-dom'
import { posterUrl } from './pickerText'

// Favourite Film Picker's pieces, shared by its pages
// (pages/FilmPicker*.jsx).


// The game's mark: a red card against a blue card.
export function PickerLogo({ size = 48 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
      <g transform="rotate(-10 13 22)">
        <rect x="3" y="7" width="19" height="28" rx="3" fill="#C7253E" stroke="#ffffff66" strokeWidth="1.5" />
        <rect x="6" y="10" width="13" height="22" rx="1.5" fill="none" stroke="#ffffff40" />
      </g>
      <g transform="rotate(10 35 22)">
        <rect x="26" y="7" width="19" height="28" rx="3" fill="#2F6FDB" stroke="#ffffff66" strokeWidth="1.5" />
        <rect x="29" y="10" width="13" height="22" rx="1.5" fill="none" stroke="#ffffff40" />
      </g>
      <circle cx="24" cy="37" r="8.5" fill="#FABC3F" stroke="#0B0710" strokeWidth="2" />
      <text x="24" y="40.6" textAnchor="middle" fontFamily="'Bebas Neue', Impact, sans-serif" fontSize="11" fill="#1a1300">
        VS
      </text>
    </svg>
  )
}

export const PickerTitle = ({ className = '' }) => (
  <span className={`font-['Bebas_Neue'] tracking-wide ${className}`}>
    Favourite <span className="text-brand-gold">Film</span> Picker
  </span>
)

// A film's poster, or its title on a plain card when TMDB has none.
export function Poster({ film, className = '' }) {
  const src = posterUrl(film?.posterPath)
  return (
    <span className={`relative block aspect-[2/3] w-full overflow-hidden rounded-lg bg-gradient-to-br from-plum to-brand-maroon shadow-lg shadow-black/50 ${className}`}>
      {src ? (
        <img src={src} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover" />
      ) : (
        <span className="absolute inset-x-3 bottom-4 font-['Bebas_Neue'] text-2xl leading-none text-white">{film?.title}</span>
      )}
    </span>
  )
}

// A little poster, for lists.
export function Mini({ film, className = 'w-7' }) {
  const src = posterUrl(film?.posterPath, 'w92')
  return (
    <span title={film?.title} className={`block aspect-[2/3] flex-none overflow-hidden rounded bg-gradient-to-br from-plum to-brand-maroon shadow ${className}`}>
      {src && <img src={src} alt="" loading="lazy" className="h-full w-full object-cover" />}
    </span>
  )
}

export const BackLink = ({ to = '/games/favourite-film-picker', children = 'Favourite Film Picker' }) => (
  <Link to={to} className="text-sm text-white/60 hover:text-white">
    ← {children}
  </Link>
)

// A yes-or-no question over the page, like Rank Again's.
export function ConfirmDialog({ title, children, confirm, cancel = 'Cancel', onConfirm, onCancel, busy = false, error = null }) {
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/80 p-3 backdrop-blur-sm" role="dialog" aria-modal="true" aria-labelledby="pickerConfirmTitle">
      <div className="w-full max-w-sm rounded-2xl border border-white/10 bg-ink-light p-5">
        <h3 id="pickerConfirmTitle" className="font-['Bebas_Neue'] text-3xl tracking-wide text-white">
          {title}
        </h3>
        <div className="mt-1 text-sm text-white/70">{children}</div>
        {error && <p className="mt-2 text-sm text-red-300">{error}</p>}
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" autoFocus onClick={onCancel} className="rounded-full border border-white/20 px-4 py-2 font-semibold text-white">
            {cancel}
          </button>
          <button type="button" disabled={busy} onClick={onConfirm} className="rounded-full bg-brand-gold px-4 py-2 font-semibold text-[#1a1300] disabled:opacity-50">
            {confirm}
          </button>
        </div>
      </div>
    </div>
  )
}
