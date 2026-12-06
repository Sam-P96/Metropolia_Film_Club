import { api } from './api'

// Wormhole Serpent (backend/routes/serpentRouter.js). Every answer carries
// `status`: { pp, ppp, points, cashOutsLeft, best, leaderboard, waiting,
// endurance (Endurance Mode: entry, playsLeft, round, pot, standings, mine,
// last) }.

export function getSerpent() {
  return api('/serpent')
}

// A new run (bet 0: free play): { run: { id, seed, bet, free }, status }.
export function startSerpentRun(bet) {
  return api('/serpent/runs', { method: 'POST', body: { bet } })
}

// A new Endurance Mode run: its entry into the round's pot. { run: { id,
// seed, mode, round, bet }, status }. It finishes like any run.
export function startEnduranceRun() {
  return api('/serpent/endurance/runs', { method: 'POST' })
}

// The run's over: its inputs (turns, arrows held and let go) and the
// steps it played. The server
// plays it again: { run: { length, speed, worth, ... }, best: { personal, site,
// previous }, status }.
export function finishSerpentRun(id, inputs, endTick) {
  return api(`/serpent/runs/${id}/finish`, { method: 'POST', body: { inputs, endTick } })
}

// { run, payout, status }.
export function cashOutSerpentRun(id) {
  return api(`/serpent/runs/${id}/cashout`, { method: 'POST' })
}

export function discardSerpentRun(id) {
  return api(`/serpent/runs/${id}/discard`, { method: 'POST' })
}

// Developer tool only (the Vite dev server, your own computer): today's
// cash-outs back.
export function devResetSerpentDay() {
  return api('/serpent/dev/reset-day', { method: 'POST' })
}
