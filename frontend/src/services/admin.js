import { api } from './api'

// The admin Send P-PP tool (backend/routes/adminRouter.js), admins only:
// in the admin panel and, for admins, the Wallet.

// Every send by every admin, newest first, 20 at a time:
// { grants: [{ _id, to, by, amount, note, at }], hasMore }. `before` is
// the last send already shown, for the next page.
export function getGrants(before = null) {
  return api(`/admin/grants${before ? `?before=${encodeURIComponent(before)}` : ''}`)
}

// Sends `amount` P-PP to `userId` (an admin can be sending it to
// themselves), with an optional note: { sent }.
export function sendPpp({ userId, amount, note }) {
  return api('/admin/grants', { method: 'POST', body: { userId, amount, note } })
}

// Award booster packs: every member, A to Z, 30 at a time ({ members,
// hasMore }), narrowed to usernames containing `q`; `skip` is how many are
// already shown.
export function getMembers(q = '', skip = 0) {
  const params = new URLSearchParams({ ...(q && { q }), ...(skip && { skip: String(skip) }) })
  return api(`/admin/members${params.size ? `?${params}` : ''}`)
}

// A Catflix No Chill booster pack (`kind`: 'single', 'triple', 'rainbow', 'whiteGold', 'glitch' or
// 'blackGold') for `userId`: { awarded }.
export function awardPack(userId, kind) {
  return api('/admin/packs', { method: 'POST', body: { userId, kind } })
}

// Runs today's 12:00 PP payout now, for everyone not paid today yet.
export function runPayoutNow() {
  return api('/wallet/payout', { method: 'POST' })
}

// Favourite Film Picker's MCU list (/admin/mcu). Each resolves to the
// whole list: { films: [{ tmdbId, title, year, posterPath, phase }] },
// oldest first.
export function getMcuFilms() {
  return api('/admin/mcu')
}

// Adds a film by TMDB id; `phase` 1 to 7, or null for none.
export function addMcuFilm(tmdbId, phase) {
  return api('/admin/mcu', { method: 'POST', body: { tmdbId, phase } })
}

export function setMcuPhase(tmdbId, phase) {
  return api(`/admin/mcu/${tmdbId}`, { method: 'PATCH', body: { phase } })
}

export function removeMcuFilm(tmdbId) {
  return api(`/admin/mcu/${tmdbId}`, { method: 'DELETE' })
}

// The Admin Event Page (/admin/events). Each resolves to everything the
// page shows: { goldenRush, vipAllDay, slots, crash }
// (backend/utils/adminEvents.js eventsView).
export function getAdminEvents() {
  return api('/admin/events')
}

// Starts a Golden Rush, telling `notify` (['nobody'], ['everyone'], or
// 'random' and/or 'someone', the member `someone`).
export function startGoldenRush(notify, someone = null) {
  return api('/admin/events/golden-rush', { method: 'POST', body: { notify, someone } })
}

export function endGoldenRush() {
  return api('/admin/events/golden-rush', { method: 'DELETE' })
}

// VIP scratch tickets on sale all day (`on`), or only in their hours.
export function setVipAllDay(on) {
  return api('/admin/events/vip', { method: 'PUT', body: { on } })
}

// Kino Kasino's RTPs in whole percent: any of { richestRtp, poorestRtp,
// soloRtp, inactiveRtp }. resetSlotRtps: Reset to Traditional.
export function setSlotRtps(values) {
  return api('/admin/events/slots', { method: 'PATCH', body: values })
}

export function resetSlotRtps() {
  return api('/admin/events/slots', { method: 'DELETE' })
}

// Box Office Crash: any of { rtp (whole percent, null for the traditional
// one), dailyLimits, protectAll }.
export function setCrashEvents(values) {
  return api('/admin/events/crash', { method: 'PATCH', body: values })
}
