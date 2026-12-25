import { api } from './api'

// Macro Log Kaverit (backend/routes/macroRouter.js), only for admins and the
// members they invite.

// Opening it: { access, log: { rev, data }, days: { [date]: { rev, entries } } },
// their diary from `from` (YYYY-MM-DD, their own day) on. Anyone who can't
// gets a 403 or 404 with a code (INVITED, REMOVED, NOT_FOUND, EXTRA_OFF).
export function openMacro(from) {
  return api(`/extra/macro?from=${from}`)
}

// Saves the log over version `rev`: { rev }. Out of step: a 409 (code
// STALE) with the newer { rev, data }.
export function saveMacroLog(rev, data) {
  return api('/extra/macro/log', { method: 'PUT', body: { rev, data } })
}

// Days `from` to `to`: { days }.
export function getMacroDays(from, to) {
  return api(`/extra/macro/days?from=${from}&to=${to}`)
}

// Saves one day over its version `rev`: { rev }. Out of step: a 409 STALE
// with the newer { rev, entries }.
export function saveMacroDay(date, rev, entries) {
  return api(`/extra/macro/days/${date}`, { method: 'PUT', body: { rev, entries } })
}

// What everyone else shared: { items: [{ owner, kind, item }] }.
export function getMacroShared() {
  return api('/extra/macro/shared')
}

// Everything they've saved, { log, diary }, even once they can't use it.
export function exportMacro() {
  return api('/extra/macro/export')
}

export function deleteMacroData() {
  return api('/extra/macro/data', { method: 'DELETE' })
}

// Their invitation: { extra, macro }, their settings after.
export function acceptMacroInvite() {
  return api('/extra/macro/invite/accept', { method: 'POST' })
}

export function declineMacroInvite() {
  return api('/extra/macro/invite/decline', { method: 'POST' })
}

// Admins: everyone who can use it and everyone invited, { people }.
export function getMacroPeople() {
  return api('/extra/macro/access')
}

// Admins: members they could invite, by name, { users }.
export function searchMacroMembers(q) {
  return api(`/extra/macro/access/search?q=${encodeURIComponent(q)}`)
}

// Admins: { person }.
export function inviteToMacro(userId) {
  return api('/extra/macro/access', { method: 'POST', body: { user: userId } })
}

// Admins: takes their access away, or calls their invitation off.
export function removeMacroAccess(userId) {
  return api(`/extra/macro/access/${userId}`, { method: 'DELETE' })
}
