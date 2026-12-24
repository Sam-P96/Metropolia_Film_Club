import { api } from './api'

// Gym Kaverit (backend/routes/gymRouter.js), for members with Kino Kaverit
// Extra on.

// Their whole log: { rev, data }.
export function getGymLog() {
  return api('/extra/gym/log')
}

// Saves it over version `rev`: { rev }. Out of step: a 409 (code STALE) with
// the newer { rev, data }.
export function saveGymLog(rev, data) {
  return api('/extra/gym/log', { method: 'PUT', body: { rev, data } })
}

// The rest timer's push notification: when it runs out, and what it says.
// `at` null: no timer.
export function setRestAlert(at, body) {
  return api('/extra/gym/rest', { method: 'PUT', body: { at, body } })
}

// Friends they can share a plan with: { users }.
export function getGymFriends() {
  return api('/extra/gym/friends')
}

export function sharePlan(workouts, to) {
  return api('/extra/gym/shares', { method: 'POST', body: { workouts, to } })
}

// Plans waiting for their answer: { shares }.
export function getWaitingPlans() {
  return api('/extra/gym/shares')
}

export function getPlan(id) {
  return api(`/extra/gym/shares/${id}`)
}

// { rev, data, added }: their log with the plan in it.
export function acceptPlan(id, rev, weights) {
  return api(`/extra/gym/shares/${id}/accept`, { method: 'POST', body: { rev, weights } })
}

export function declinePlan(id) {
  return api(`/extra/gym/shares/${id}/decline`, { method: 'POST' })
}
