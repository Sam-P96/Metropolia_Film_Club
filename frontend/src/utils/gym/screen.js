// Gym Kaverit's pocket lock (components/gym/PocketLock.jsx): keeping the
// screen on, so the page stays in front and the rest timer's bell can ring,
// and full screen, so a pocket can't press the browser's own bars.

export const canKeepScreenOn = () => typeof navigator !== 'undefined' && 'wakeLock' in navigator

// Asks for the screen to stay on (the Screen Wake Lock API), and again each
// time the page comes back into view: the browser lets go whenever it's
// hidden. `onChange(on)` hears whether it's on. Resolves to how to stop.
export function keepScreenOn(onChange) {
  let lock = null
  let stopped = false
  const ask = async () => {
    if (stopped || document.visibilityState !== 'visible' || !canKeepScreenOn()) return
    if (lock && !lock.released) return
    try {
      const got = await navigator.wakeLock.request('screen')
      if (stopped) {
        got.release().catch(() => {})
        return
      }
      lock = got
      onChange(true)
      got.addEventListener('release', () => {
        if (!stopped) onChange(false)
      })
    } catch {
      // Refused: battery saver, or a page not in view after all.
      onChange(false)
    }
  }
  ask()
  document.addEventListener('visibilitychange', ask)
  return () => {
    stopped = true
    document.removeEventListener('visibilitychange', ask)
    lock?.release().catch(() => {})
  }
}

// Full screen, on phones and tablets that allow it (iPhones don't, but the
// Home Screen app has no browser bars anyway). Browsers only allow it from a
// tap, so it's called straight from one.
let entered = false

export function enterFullScreen() {
  const page = document.documentElement
  const go = page.requestFullscreen || page.webkitRequestFullscreen
  if (!go || document.fullscreenElement || !window.matchMedia?.('(pointer: coarse)').matches) return
  try {
    entered = true
    Promise.resolve(go.call(page, { navigationUI: 'hide' })).catch(() => {
      entered = false
    })
  } catch {
    entered = false
  }
}

// Out of full screen again, if the lock put the page there (and it's still there).
export function leaveFullScreen() {
  if (!entered) return
  entered = false
  const exit = document.exitFullscreen || document.webkitExitFullscreen
  if (document.fullscreenElement || document.webkitFullscreenElement) Promise.resolve(exit?.call(document)).catch(() => {})
}
