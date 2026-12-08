import ENGINE from 'virtual:serpent-engine'
import { api } from './api'

// Wormhole Serpent (backend/routes/serpentRouter.js). Every answer carries
// `status`: { pp, ppp, points, cashOutsLeft, best, leaderboard, waiting,
// endurance (Endurance Mode: entry, playsLeft, round, pot, standings, mine,
// last), engine (the server's engine fingerprint) }.

// This page's engine fingerprint (shared/serpent/fingerprint.js, from
// frontend/vite.config.js). Sent with every run started: the server turns
// away a page whose engine isn't its own (a 409 with code OUTDATED), since
// it scores a run by playing it again by its own engine.
export const SERPENT_ENGINE = ENGINE

// Whether the server says this page is out of date: its engine isn't the
// server's (`error`, from a start or a finish), or `status.engine` isn't.
export const outdatedError = (error) => error?.data?.code === 'OUTDATED'
export const outdatedStatus = (status) => Boolean(status?.engine) && status.engine !== ENGINE

export function getSerpent() {
  return api('/serpent')
}

// A new run (bet 0: free play): { run: { id, seed, bet, free }, status }.
export function startSerpentRun(bet) {
  return api('/serpent/runs', { method: 'POST', body: { bet, engine: ENGINE } })
}

// A new Endurance Mode run: its entry into the round's pot. { run: { id,
// seed, mode, round, bet }, status }. It finishes like any run.
export function startEnduranceRun() {
  return api('/serpent/endurance/runs', { method: 'POST', body: { engine: ENGINE } })
}

// The run's over: its inputs (turns, arrows held and let go) and the
// steps it played. The server
// plays it again: { run: { length, speed, worth, ... }, best: { personal, site,
// previous }, status }. If the server was updated during the run, it hands
// the bet back instead (a 409 with code OUTDATED).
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
