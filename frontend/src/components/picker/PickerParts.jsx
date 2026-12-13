import '@fontsource/bebas-neue'
import { Link } from 'react-router-dom'
import { posterUrl } from './pickerText'

// Favourite Film Picker's pieces, shared by its pages
// (pages/FilmPicker*.jsx).


// The game's mark: two posters, one picked.
export function PickerLogo({ size = 48 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
      <rect x="4" y="9" width="18" height="27" rx="3" fill="#2D1B47" stroke="#ffffff40" />
      <rect x="26" y="6" width="18" height="27" rx="3" fill="#C7253E" stroke="#FABC3F" strokeWidth="2" />
      <circle cx="35" cy="38" r="7" fill="#FABC3F" />
      <path d="m31.5 38 2.5 2.5 4.5-5" fill="none" stroke="#1a1300" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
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
