import { useEffect, useState, useSyncExternalStore } from 'react'
import { getGymLog, saveGymLog } from '../services/gym'
import { getCurrentUser } from '../utils/currentUser'

// A member's Gym Kaverit log (shared/gym/plans.js emptyLog), as the page
// works on it: every change is on screen at once and saved a moment later,
// whole (backend/utils/gym.js). Changes not saved yet wait in this browser
// too, so closing the page mid-set loses nothing; once saved they're gone
// from it again. A log saved somewhere newer (another tab or phone) wins,
// and the page says so.

const SAVE_AFTER_MS = 600
const RETRY_MS = 5000
// fetch's keepalive, which lets a save finish as the page closes, takes up
// to 64 KB.
const KEEPALIVE_BYTES = 60000

const cacheKey = (userId) => `gym-kaverit-unsaved:${userId}`

class GymStore {
  constructor(userId) {
    this.userId = userId
    this.rev = 0
    this.dirty = false
    this.saving = false
    this.timer = null
    this.listeners = new Set()
    this.onStale = null
    this.state = { log: null, status: 'loading', error: null, saving: 'saved' }
  }

  subscribe = (listener) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  snapshot = () => this.state

  // Who hears that a newer log won. Resolves to how to stop.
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

  readCache() {
    try {
      return JSON.parse(localStorage.getItem(cacheKey(this.userId)))
    } catch {
      return null
    }
  }

  writeCache() {
    try {
      if (this.dirty || this.saving) localStorage.setItem(cacheKey(this.userId), JSON.stringify({ rev: this.rev, data: this.state.log }))
      else localStorage.removeItem(cacheKey(this.userId))
    } catch {
      // A full localStorage only means the next save has to get through.
    }
  }

  async load() {
    try {
      const { rev, data } = await getGymLog()
      const cached = this.readCache()
      this.rev = rev
      // Changes this browser hadn't saved yet, on the log they were made on.
      if (cached?.data && cached.rev === rev) {
        this.set({ log: cached.data, status: 'ready' })
        this.dirty = true
        this.save()
      } else {
        this.set({ log: data, status: 'ready' })
        this.writeCache()
      }
    } catch (error) {
      this.set({ status: error.data?.code === 'EXTRA_OFF' ? 'extra-off' : 'failed', error: error.message })
    }
  }

  // Another device may have saved since: fetched again when the page comes
  // back, unless this one has changes on the way.
  async refresh() {
    if (this.state.status !== 'ready' || this.dirty || this.saving) return
    try {
      const { rev, data } = await getGymLog()
      if (rev > this.rev && !this.dirty && !this.saving) {
        this.rev = rev
        this.set({ log: data })
      }
    } catch {
      // It'll be fetched again next time.
    }
  }

  // `fn` changes a copy of the log (returning false changes nothing).
  // Resolves to the log as it was before, for Undo.
  change(fn) {
    const before = this.state.log
    if (!before) return null
    const next = structuredClone(before)
    if (fn(next) === false) return null
    this.commit(next)
    return before
  }

  commit(log) {
    this.set({ log })
    this.dirty = true
    this.writeCache()
    clearTimeout(this.timer)
    this.timer = setTimeout(() => this.save(), SAVE_AFTER_MS)
  }

  // The log from the server (accepting a plan): saved there already.
  replace(rev, log) {
    this.rev = rev
    this.dirty = false
    this.set({ log })
    this.writeCache()
  }

  async save({ closing = false } = {}) {
    clearTimeout(this.timer)
    this.timer = null
    if (this.saving || !this.dirty || !this.state.log) return
    const data = this.state.log
    const body = JSON.stringify({ rev: this.rev, data })
    this.saving = true
    this.dirty = false
    this.set({ saving: 'saving' })

    try {
      if (closing && body.length < KEEPALIVE_BYTES) {
        // The page is going: this one has to outlive it.
        fetch('/api/extra/gym/log', { method: 'PUT', keepalive: true, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${getCurrentUser()?.token}` }, body })
        this.dirty = true
        return
      }
      const saved = await saveGymLog(this.rev, data)
      this.rev = saved.rev
      this.set({ saving: this.dirty ? 'waiting' : 'saved' })
    } catch (error) {
      if (error.status === 409 && error.data?.code === 'STALE') {
        this.rev = error.data.rev
        this.dirty = false
        this.set({ log: error.data.data, saving: 'saved' })
        this.onStale?.(error.message)
      } else {
        this.dirty = true
        this.set({ saving: 'failed' })
        this.timer = setTimeout(() => this.save(), RETRY_MS)
      }
    } finally {
      this.saving = false
      this.writeCache()
      if (this.dirty && !this.timer && !closing) this.timer = setTimeout(() => this.save(), SAVE_AFTER_MS)
    }
  }
}

// { log, status (loading, ready, extra-off or failed), error, saving
// (saved, saving, waiting or failed), change, replace, restore, save }.
export default function useGymLog(userId, onStale) {
  const [store] = useState(() => new GymStore(userId))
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

  return {
    ...state,
    change: (fn) => store.change(fn),
    restore: (log) => store.commit(log),
    replace: (rev, log) => store.replace(rev, log),
    rev: () => store.rev,
    flush: () => store.save(),
    reload: () => {
      store.set({ status: 'loading', error: null })
      return store.load()
    },
    pending: () => store.dirty || store.saving,
  }
}
