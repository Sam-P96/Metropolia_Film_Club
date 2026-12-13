// Favourite Film Picker's small helpers, for its pages and pieces
// (PickerParts.jsx).

export const posterUrl = (path, size = 'w342') => (path ? `https://image.tmdb.org/t/p/${size}${path}` : null)

export const stars = (rating) => (rating == null ? 'no stars' : `★ ${rating}`)

// Place numbers in gold, silver, bronze and rose for the top 4.
export const PLACE_COLOURS = ['text-brand-gold', 'text-brand-silver', 'text-brand-bronze', 'text-[#e7a6b4]']
