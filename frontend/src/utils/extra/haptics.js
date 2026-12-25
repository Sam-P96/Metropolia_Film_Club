// Haptic feedback for the Kino Kaverit Extra apps: a light buzz for every
// tap, and a pattern of its own for the moments that matter. Gym Kaverit's:
// a set logged, a rep taken off, a set cleared, a row picked up and put
// down, a workout finished, the pocket lock opening (the rest timer's bell
// has its own buzz, sound.js, with its own switch). Macro Log Kaverit's:
// food added to the diary, something saved, removed or deleted, and a
// number it won't take. Members turn it off in each app's settings (its
// log's `haptics`): the app sets it as it opens.
//
// Phones that can buzz for a page (navigator.vibrate: Android's Chrome,
// Firefox, Samsung Internet) get the patterns. Safari has no way for a page
// to buzz, but an iPhone (iOS 18 on) ticks when a switch control flips, so
// there a hidden one is flipped, a tick for each pulse; Apple may stop that
// working, and then nothing happens. Either way only a page in front, after
// a tap on it, can buzz: never a tab in the background (the rest timer's
// push notification buzzes then, as the phone's settings for it say).

// Each a number (ms) or a pattern (ms on, off, on, ...).
const PATTERNS = {
  tap: 8,
  tick: 5,
  set: 28,
  less: [12, 45, 12],
  clear: 45,
  lift: 16,
  drop: 10,
  done: [30, 70, 30, 70, 80],
  lock: [20, 60, 20],
  unlock: [14, 40, 34],
  add: 22,
  save: [16, 50, 24],
  remove: 40,
  warn: [40, 60, 40],
}

let on = true
// When something last buzzed, so the tap under a buzz of its own doesn't
// buzz twice.
let last = -Infinity
const TAP_AFTER_MS = 80

export function setHaptics(value) {
  on = value !== false
}

const canVibrate = () => typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function'
const isApple = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)

// One tick from a switch control that's flipped and gone straight away.
function appleTick() {
  const label = document.createElement('label')
  label.ariaHidden = 'true'
  label.style.display = 'none'
  const input = document.createElement('input')
  input.type = 'checkbox'
  input.setAttribute('switch', '')
  input.tabIndex = -1
  label.append(input)
  document.head.append(label)
  label.click()
  label.remove()
}

// Buzzes `kind` (a key of PATTERNS), if haptics are on and this phone can.
// `always` buzzes with haptics off too (the rest timer's bell, which has its
// own switch).
export function buzz(kind = 'tap', { always = false } = {}) {
  const pattern = PATTERNS[kind] ?? kind
  last = performance.now()
  if (!on && !always) return
  try {
    if (canVibrate()) navigator.vibrate(pattern)
    else if (isApple()) {
      const pulses = Array.isArray(pattern) ? Math.ceil(pattern.length / 2) : 1
      appleTick()
      for (let k = 1; k < Math.min(pulses, 3); k++) setTimeout(appleTick, k * 90)
    }
  } catch {
    // Not every phone can buzz.
  }
}

// For a tap that's already been felt (the lift of a hold that cleared a
// set): the tap's own buzz doesn't come.
export function quiet() {
  last = performance.now()
}

// What counts as tapping something: buttons, links, switches and the like,
// not typing in a box.
const TAPPABLE = 'button, a[href], [role="button"], [role="tab"], [role="switch"], [role="slider"], [role="option"], input[type="checkbox"], input[type="radio"], select, summary'

// An Extra app's own clicks (its page's onClick): a tap's buzz, unless what
// was tapped buzzed already in its own way.
export function buzzTap(event) {
  if (performance.now() - last < TAP_AFTER_MS) return
  const hit = event.target instanceof Element ? event.target.closest(TAPPABLE) : null
  if (!hit || hit.disabled || hit.getAttribute('aria-disabled') === 'true') return
  buzz('tap')
}
