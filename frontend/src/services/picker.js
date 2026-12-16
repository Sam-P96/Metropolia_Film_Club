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

// The members to compare with: [{ user, shared, sharedMcu, scopes,
// agreement: { all, mcu } }].
export function getComparable() {
  return api('/picker/compare')
}

// Every two members whose ranking they can compare (themselves among
// them), most alike first: { scope, users, pairs: [{ a, b (ids),
// agreement, shared }] }.
export function getComparePairs(scope) {
  return api(`/picker/compare/pairs?scope=${scope === 'mcu' ? 'mcu' : 'all'}`)
}

// { scope, me, them, films, mine, theirs, agreement }: theirs next to
// `userId`'s, or with `andId`, `userId`'s (me) next to `andId`'s (them).
export function getComparison(userId, scope, andId = null) {
  return api(`/picker/compare/${userId}?scope=${scope === 'mcu' ? 'mcu' : 'all'}${andId ? `&and=${andId}` : ''}`)
}

// Another tab picked first: the page opens the mode again.
export const isStale = (error) => error?.data?.code === 'STALE'

// ---------- Rank With Friends (backend/utils/pickerFriends.js) ----------

// Their rankings: { current, past }, each [{ _id, title, owner, films,
// posters, players: { joined, invited, finished }, me: { status, started,
// finished, again }, createdAt, keptUntil }].
export function getFriendRankings() {
  return api('/picker/friends')
}

// Everyone who follows them: { users }.
export function getMyFollowers() {
  return api('/picker/friends/followers')
}

// New Ranking: { title, films: [TMDB id], players: [member id] }. Answers
// with the ranking, like getFriendRanking.
export function createFriendRanking(body) {
  return api('/picker/friends', { method: 'POST', body })
}

// One ranking: { _id, title, owner, createdAt, keptUntil, films (each
// `seen` or not), players, me: { status, owner, seen, started, placed,
// done, again, finished }, pairs, rankings } (pairs and rankings once
// they've finished, else null).
export function getFriendRanking(id) {
  return api(`/picker/friends/${id}`)
}

export function answerFriendRanking(id, accept) {
  return api(`/picker/friends/${id}/${accept ? 'accept' : 'decline'}`, { method: 'POST' })
}

// Ranking it. The answers are like openPicker's, with `group` { _id,
// title, films } in place of the mode.
export function openFriendRanking(id) {
  return api(`/picker/friends/${id}/open`, { method: 'POST' })
}
export function pickInFriendRanking(view, pair, winner) {
  return api(`/picker/friends/${view.group._id}/pick`, { method: 'POST', body: { rev: view.rev, pair, winner } })
}
export function moveInFriendRanking(view, id, to) {
  return api(`/picker/friends/${view.group._id}/move`, { method: 'POST', body: { rev: view.rev, id, to } })
}
export function undoInFriendRanking(view) {
  return api(`/picker/friends/${view.group._id}/undo`, { method: 'POST', body: { rev: view.rev } })
}
export function rankFriendRankingAgain(id) {
  return api(`/picker/friends/${id}/again`, { method: 'POST' })
}

// Deletes it for everyone if they made it, else takes it off their lists
// (leaving it): { deleted }.
export function deleteFriendRanking(id) {
  return api(`/picker/friends/${id}`, { method: 'DELETE' })
}
