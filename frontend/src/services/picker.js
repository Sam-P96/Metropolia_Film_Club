import { api } from './api'

// Favourite Film Picker (backend/routes/pickerRouter.js).

// The landing page: { films, stars, minStars, answered, progress: { all,
// top, mcu: { films, placed, done } }, mcuDone, bonus, canCompare }.
export function getPicker() {
  return api('/picker')
}

// Opens a mode: { mode, minStars, rev, films, ranking, unplaced, question,
// answered, undo, done, favourites, bonus, canCompare }.
export function openPicker(mode, minStars) {
  return api('/picker/open', { method: 'POST', body: { mode, minStars } })
}

// The member liked `winner` more, of `pair`. The same answer as
// openPicker, with `result`: { placed, joined, inserted, finished, bonusNow }.
export function pickFilm(view, pair, winner) {
  return api('/picker/pick', { method: 'POST', body: { mode: view.mode, minStars: view.minStars, rev: view.rev, pair, winner } })
}

// Moves film `id` by hand to place `to` (0 is #1). Answers like pickFilm,
// with `result.moved`: { id, at }.
export function moveFilm(view, id, to) {
  return api('/picker/move', { method: 'POST', body: { mode: view.mode, minStars: view.minStars, rev: view.rev, id, to } })
}

export function undoPick(view) {
  return api('/picker/undo', { method: 'POST', body: { mode: view.mode, minStars: view.minStars, rev: view.rev } })
}

// Rank Again: starts `mode`'s ranking over from the first pick. Answers
// like openPicker.
export function rankAgain(mode, minStars) {
  return api('/picker/again', { method: 'POST', body: { mode, minStars } })
}

// Clears every ranking. Answers like getPicker.
export function resetPicker() {
  return api('/picker', { method: 'DELETE' })
}

// The members to compare with: [{ user, shared, sharedMcu, allDone, mcuDone }].
export function getComparable() {
  return api('/picker/compare')
}

// { scope, me, them, films, mine, theirs, agreement }.
export function getComparison(userId, scope) {
  return api(`/picker/compare/${userId}?scope=${scope === 'mcu' ? 'mcu' : 'all'}`)
}

// Another tab picked first: the page opens the mode again.
export const isStale = (error) => error?.data?.code === 'STALE'
