import { buzz } from '../extra/haptics'

// Gym Kaverit's rest timer ring: a bell or beeps, made on the spot with the
// Web Audio API (no sound files), and a buzz on phones that can (unless the
// member turned the bell's buzz off: the log's `restBuzz`).

let audio = null

// Browsers only let a page make sound after a tap, so every tap wakes it
// (and a phone that put it to sleep, locked or in another app, has it back).
export function wakeAudio() {
  try {
    if (audio?.state === 'closed') audio = null
    audio ??= new (window.AudioContext || window.webkitAudioContext)()
    if (audio.state !== 'running') audio.resume().catch(() => {})
  } catch {
    // No sound here; the buzz and the banner still come.
  }
}

function play(kind) {
  const t0 = audio.currentTime + 0.03
  const note = (t, frequency, length, type, volume) => {
    const osc = audio.createOscillator()
    const gain = audio.createGain()
    osc.type = type
    osc.frequency.value = frequency
    gain.gain.setValueAtTime(0, t)
    gain.gain.linearRampToValueAtTime(volume, t + 0.008)
    gain.gain.exponentialRampToValueAtTime(0.0006, t + length)
    osc.connect(gain).connect(audio.destination)
    osc.start(t)
    osc.stop(t + length)
  }
  for (let k = 0; k < 3; k++) {
    if (kind === 'bell') {
      note(t0 + k * 0.55, 880, 1.1, 'sine', 0.5)
      note(t0 + k * 0.55, 2217, 0.7, 'sine', 0.22)
      note(t0 + k * 0.55, 3520, 0.35, 'triangle', 0.12)
    } else {
      for (let j = 0; j < 3; j++) note(t0 + k * 0.6 + j * 0.13, 1320, 0.1, 'square', 0.18)
    }
  }
}

// How long a sleeping sound may take to wake and still be worth playing.
const WAKE_MS = 1000

// The bell's buzz: long enough to feel through a pocket.
const BELL_BUZZ = [300, 120, 300, 120, 300]

export function ring(kind = 'bell', shake = true) {
  if (shake) buzz(BELL_BUZZ, { always: true })
  if (kind === 'off' || !audio) return
  if (audio.state === 'running') return play(kind)
  // Asleep (a phone suspends it when it locks, or another app takes the
  // sound). Notes put on a sleeping one wait, and would all come out at the
  // next tap, long after: so they only go on once it's awake, straight away.
  const asked = Date.now()
  audio
    .resume()
    .then(() => {
      if (audio.state === 'running' && Date.now() - asked < WAKE_MS) play(kind)
    })
    .catch(() => {})
}

// ---------- The rest timer's bell ----------

// Set for the moment a rest runs out, by the clock, and rung once then. So
// it never rings for a rest that ran out earlier: not on opening the page
// or coming back to it, not on unlocking the phone (timers stop while it's
// locked, so its timer goes off late, and the push notification has said
// so already), and not for a rest some other device's log still had going.
// It's kept outside the page, so a member who leaves Gym Kaverit for the
// rest of the site mid-rest still hears it.

// How late its timer may go off and still ring: a background tab's timers
// run up to a second late.
const LATE_MS = 2500

let bell = null
let listener = null
// The end of the last rest it rang for.
let rang = null

function goOff() {
  const { at, kind, shake } = bell
  bell = null
  if (Date.now() - at > LATE_MS) return
  rang = at
  ring(kind, shake)
  listener?.(at)
}

// Rings `kind` at `at` (ms), in place of any other bell, buzzing too if
// `shake`. One for a moment that's already gone does nothing: that rest has
// run out.
export function setRestBell(at, kind, shake = true) {
  if (bell && bell.at === at && bell.kind === kind && bell.shake === shake) return
  clearRestBell()
  const wait = at - Date.now()
  if (wait <= 0) return
  bell = { at, kind, shake, timer: setTimeout(goOff, wait) }
}

export function clearRestBell() {
  if (bell) clearTimeout(bell.timer)
  bell = null
}

// The rest timer's push notification (public/sw.js) comes to the page in
// front instead of showing, if that page says it has it: this one, if it's
// in view and rang for that rest, or is about to (the server's clock can be
// a moment ahead). Otherwise it shows, and buzzes, as a notification: on
// another tab, in another app, with the phone locked.
const SAME_REST_MS = 1500
const mine = (at, end) => end != null && Math.abs(end - at) < SAME_REST_MS
if (typeof window !== 'undefined') {
  window.addEventListener('kk-push', (event) => {
    const at = Number(event.detail?.at)
    if (event.detail?.kind !== 'gymRest' || !Number.isFinite(at) || document.hidden) return
    if (mine(at, rang) || mine(at, bell?.at)) event.preventDefault()
  })
}

// `fn(at)` hears each bell as it rings (the page's "Rest is over" banner).
// Resolves to how to stop.
export function onRestBell(fn) {
  listener = fn
  return () => {
    if (listener === fn) listener = null
  }
}
