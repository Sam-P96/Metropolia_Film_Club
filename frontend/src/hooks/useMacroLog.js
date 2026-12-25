import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { getMacroDays, getMacroShared, openMacro, saveMacroDay, saveMacroLog } from '../services/macro'
import { getCurrentUser } from '../utils/currentUser'
import { plus, today } from '../utils/macro/logic'

// A member's Macro Log Kaverit, as the page works on it: their log
// (shared/macro/log.js emptyLog) and their diary, a day at a time
// (backend/utils/macro.js). Every change is on screen at once and saved a
// moment later: the log whole, and each day that changed on its own.
// Changes not saved yet wait in this browser too, so closing the page loses
// nothing. Something saved newer somewhere else (another tab or phone)
// wins, and the page says so. Days further back than it opened with come
// as they're needed.

const SAVE_AFTER_MS = 600
const RETRY_MS = 5000
// How far back it opens with: Progress goes back 90 days, and Recent and
// the usual amounts come from these.
const OPEN_DAYS = 120
// How many more days at a time when they go further back.
const MORE_DAYS = 60
// fetch's keepalive, which lets a save finish as the page closes, takes up
// to 64 KB at once.
const KEEPALIVE_BYTES = 60000

const cacheKey = (userId) => `macro-log-kaverit-unsaved:${userId}`

// What each code the server answers with shows instead of the app.
const GATES = { INVITED: 'invited', REMOVED: 'removed', NOT_FOUND: 'not-found', EXTRA_OFF: 'extra-off' }

class MacroStore {
  constructor(userId) {
    this.userId = userId
    this.logRev = 0
    this.dayRevs = {}
    this.dirtyLog = false
    this.dirtyDays = new Set()
    this.inFlight = 0
    this.timer = null
    this.listeners = new Set()
    this.onStale = null
    this.state = { status: 'loading', error: null, invite: null, access: null, log: null, days: {}, from: null, shared: [], saving: 'saved', older: false }
  }

  subscribe = (listener) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  snapshot = () => this.state

  watchStale = (fn) => {
    this.onStale = fn
    return () => {
      if (this.onStale === fn) this.onStale = null
    }
  }

  set(changes) {
    this.state = { ...this.state, ...changes }
    for (const listener of this.listeners) listener()
  }

  pending() {
    return this.dirtyLog || this.dirtyDays.size > 0 || this.inFlight > 0
  }

  readCache() {
    try {
      return JSON.parse(localStorage.getItem(cacheKey(this.userId))) ?? null
    } catch {
      return null
    }
  }

  // What isn't saved yet: { log: { rev, data }, days: { [date]: { rev, entries } } }.
  writeCache() {
    try {
      const unsaved = this.unsaved ?? { log: null, days: {} }
      if (this.dirtyLog) unsaved.log = { rev: this.logRev, data: this.state.log }
      for (const date of this.dirtyDays) unsaved.days[date] = { rev: this.dayRevs[date] ?? 0, entries: this.state.days[date] ?? [] }
      this.unsaved = unsaved
      if (unsaved.log || Object.keys(unsaved.days).length) localStorage.setItem(cacheKey(this.userId), JSON.stringify(unsaved))
      else localStorage.removeItem(cacheKey(this.userId))
    } catch {
      // A full localStorage only means the next save has to get through.
    }
  }

  // A save got through: that part isn't waiting in this browser any more,
  // unless it changed again since.
  forget(part, date) {
    if (!this.unsaved) return
    if (part === 'log' && !this.dirtyLog) this.unsaved.log = null
    if (part === 'day' && !this.dirtyDays.has(date)) delete this.unsaved.days[date]
    this.writeCache()
  }

  gateOf(error) {
    const status = GATES[error.data?.code]
    if (status) this.set({ status, error: error.message, invite: error.data.invite ?? null })
    else this.set({ status: 'failed', error: error.message })
  }

  async load() {
    const cached = this.readCache()
    // Far enough back for anything this browser hadn't saved yet.
    const cachedDays = Object.keys(cached?.days ?? {}).sort()
    let from = plus(today(), -OPEN_DAYS)
    if (cachedDays[0] && cachedDays[0] < from) from = cachedDays[0]
    try {
      const opened = await openMacro(from)
      this.logRev = opened.log.rev
      let log = opened.log.data
      const days = {}
      this.dayRevs = {}
      for (const [date, day] of Object.entries(opened.days)) {
        days[date] = day.entries
        this.dayRevs[date] = day.rev
      }
      this.dirtyLog = false
      this.dirtyDays = new Set()
      // Changes this browser hadn't saved yet, on what they were made on.
      if (cached?.log && cached.log.rev === this.logRev) {
        log = cached.log.data
        this.dirtyLog = true
      }
      for (const [date, day] of Object.entries(cached?.days ?? {})) {
        if (day.rev !== (this.dayRevs[date] ?? 0)) continue
        days[date] = day.entries
        this.dirtyDays.add(date)
      }
      this.unsaved = null
      this.set({ status: 'ready', error: null, invite: null, access: opened.access, log, days, from })
      this.writeCache()
      if (this.pending()) this.save()
      this.loadShared()
    } catch (error) {
      this.gateOf(error)
    }
  }

  async loadShared() {
    try {
      const { items } = await getMacroShared()
      this.set({ shared: items })
    } catch {
      // Shared foods come again next time.
    }
  }

  // Another device may have saved since: fetched again when the page comes
  // back. What this one has on the way stays.
  async refresh() {
    if (this.state.status !== 'ready') return
    try {
      const opened = await openMacro(this.state.from)
      const changes = {}
      if (opened.log.rev > this.logRev && !this.dirtyLog && !this.inFlight) {
        this.logRev = opened.log.rev
        changes.log = opened.log.data
      }
      let days = null
      for (const [date, day] of Object.entries(opened.days)) {
        if (day.rev <= (this.dayRevs[date] ?? 0) || this.dirtyDays.has(date) || this.inFlight) continue
        days ??= { ...this.state.days }
        days[date] = day.entries
        this.dayRevs[date] = day.rev
      }
      if (days) changes.days = days
      this.set({ ...changes, access: opened.access })
      this.loadShared()
    } catch (error) {
      // Their access went while the page was open.
      if (GATES[error.data?.code]) this.gateOf(error)
    }
  }

  // Makes sure day `date` (and a little before it) is here, for going back
  // in the diary.
  async reach(date) {
    const { from, status } = this.state
    if (status !== 'ready' || !from || date >= from || this.state.older) return
    const start = date < plus(from, -MORE_DAYS) ? plus(date, -7) : plus(from, -MORE_DAYS)
    this.set({ older: true })
    try {
      const { days: more } = await getMacroDays(start, plus(from, -1))
      const days = { ...this.state.days }
      for (const [d, day] of Object.entries(more)) {
        if (this.dirtyDays.has(d)) continue
        days[d] = day.entries
        this.dayRevs[d] = day.rev
      }
      this.set({ days, from: start, older: false })
    } catch {
      this.set({ older: false })
    }
  }

  // `fn` changes a draft: draft.log (their log) and draft.day(date) (that
  // day's list, to change in place), or draft.setDay(date, list).
  // Returning false changes nothing. Resolves to what it was before, for
  // Undo (restore), or null.
  change(fn) {
    if (this.state.status !== 'ready') return null
    let log = null
    const days = {}
    const state = this.state
    const draft = {
      get log() {
        return (log ??= structuredClone(state.log))
      },
      day: (date) => (days[date] ??= structuredClone(state.days[date] ?? [])),
      setDay: (date, list) => {
        days[date] = list
      },
    }
    if (fn(draft) === false) return null
    const before = { log: log ? state.log : undefined, days: Object.fromEntries(Object.keys(days).map((date) => [date, state.days[date] ?? []])) }
    this.commit({ log, days })
    return before
  }

  // Puts back what change() resolved to.
  restore(before) {
    if (!before || this.state.status !== 'ready') return
    this.commit({ log: before.log ?? null, days: before.days ?? {} })
  }

  commit({ log, days }) {
    const changes = {}
    if (log) {
      changes.log = log
      this.dirtyLog = true
    }
    if (Object.keys(days).length) {
      changes.days = { ...this.state.days, ...days }
      for (const date of Object.keys(days)) this.dirtyDays.add(date)
    }
    this.set(changes)
    this.writeCache()
    clearTimeout(this.timer)
    this.timer = setTimeout(() => this.save(), SAVE_AFTER_MS)
  }

  stale(message) {
    this.onStale?.(message)
  }

  async saveLog() {
    const data = this.state.log
    this.dirtyLog = false
    this.inFlight++
    try {
      const saved = await saveMacroLog(this.logRev, data)
      this.logRev = saved.rev
      this.forget('log')
      return true
    } catch (error) {
      if (error.status === 409 && error.data?.code === 'STALE') {
        this.logRev = error.data.rev
        this.dirtyLog = false
        this.set({ log: error.data.data })
        this.forget('log')
        this.stale(error.message)
        return true
      }
      if (GATES[error.data?.code]) this.gateOf(error)
      this.dirtyLog = true
      return false
    } finally {
      this.inFlight--
    }
  }

  async saveDay(date) {
    const entries = this.state.days[date] ?? []
    this.dirtyDays.delete(date)
    this.inFlight++
    try {
      const saved = await saveMacroDay(date, this.dayRevs[date] ?? 0, entries)
      this.dayRevs[date] = saved.rev
      this.forget('day', date)
      return true
    } catch (error) {
      if (error.status === 409 && error.data?.code === 'STALE') {
        this.dayRevs[date] = error.data.rev
        this.dirtyDays.delete(date)
        this.set({ days: { ...this.state.days, [date]: error.data.entries } })
        this.forget('day', date)
        this.stale(error.message)
        return true
      }
      if (GATES[error.data?.code]) this.gateOf(error)
      this.dirtyDays.add(date)
      return false
    } finally {
      this.inFlight--
    }
  }

  async save({ closing = false } = {}) {
    clearTimeout(this.timer)
    this.timer = null
    if (this.state.status !== 'ready' || this.inFlight || (!this.dirtyLog && !this.dirtyDays.size)) return
    if (closing) return this.saveClosing()
    this.set({ saving: 'saving' })
    const saves = [...(this.dirtyLog ? [this.saveLog()] : []), ...[...this.dirtyDays].map((date) => this.saveDay(date))]
    const results = await Promise.all(saves)
    const failed = results.includes(false)
    if (this.state.status !== 'ready') return
    this.set({ saving: failed ? 'failed' : this.pending() ? 'saving' : 'saved' })
    if (failed) this.timer = setTimeout(() => this.save(), RETRY_MS)
    else if (this.pending()) this.timer = setTimeout(() => this.save(), SAVE_AFTER_MS)
  }

  // The page is going: what fits goes in requests that outlive it. The rest,
  // and these too until they're seen to have saved, stays in this browser
  // for next time.
  saveClosing() {
    const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${getCurrentUser()?.token}` }
    let room = KEEPALIVE_BYTES
    const send = (url, body) => {
      if (body.length > room) return
      room -= body.length
      fetch(url, { method: 'PUT', keepalive: true, headers, body }).catch(() => {})
    }
    if (this.dirtyLog) send('/api/extra/macro/log', JSON.stringify({ rev: this.logRev, data: this.state.log }))
    for (const date of this.dirtyDays) send(`/api/extra/macro/days/${date}`, JSON.stringify({ rev: this.dayRevs[date] ?? 0, entries: this.state.days[date] ?? [] }))
  }

  // Delete my data: back to an empty start.
  async forgetAll() {
    clearTimeout(this.timer)
    this.dirtyLog = false
    this.dirtyDays = new Set()
    this.unsaved = null
    this.writeCache()
    this.set({ status: 'loading' })
    await this.load()
  }
}

// { status (loading, ready, invited, removed, not-found, extra-off or
// failed), error, invite, access, log, days, from (the first day here),
// shared, saving (saved, saving or failed), older (fetching older days),
// change, restore, reach, reload, flush, forgetAll }.
export default function useMacroLog(userId, onStale) {
  const [store] = useState(() => new MacroStore(userId))
  const state = useSyncExternalStore(store.subscribe, store.snapshot)

  useEffect(() => store.watchStale(onStale), [store, onStale])

  useEffect(() => {
    store.load()
    const onVisibility = () => (document.hidden ? store.save() : store.refresh())
    const onClose = () => store.save({ closing: true })
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('pagehide', onClose)
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('pagehide', onClose)
      store.save()
    }
  }, [store])

  // The same functions every time, so effects can depend on them.
  const actions = useMemo(
    () => ({
      change: (fn) => store.change(fn),
      restore: (before) => store.restore(before),
      reach: (date) => store.reach(date),
      flush: () => store.save(),
      reload: () => {
        store.set({ status: 'loading', error: null })
        return store.load()
      },
      forgetAll: () => store.forgetAll(),
    }),
    [store]
  )

  return { ...state, ...actions }
}
