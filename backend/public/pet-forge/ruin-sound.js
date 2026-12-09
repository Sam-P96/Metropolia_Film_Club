/* Ruin Run's sound effects, made on the spot with the Web Audio API (no
   sound files): little 8-bit blips for jumps and lane changes, chimes for
   pickups, a thud for a bump, thunder for the storm, and one sound for each
   way a run can end. forge.js plays them from what the run does
   (RuinSound.play('jump'), and so on); the engine (ruin-engine.js) never
   knows, so the server's replay of a run is untouched.

   Browsers only let a page start sound from a tap or a key press, so the
   first one anywhere on the page wakes it. The 🔊 button on the game turns
   it off and on, and the choice is kept (localStorage forge.runSound). */
(function (root) {
  'use strict'

  const KEY = 'forge.runSound'
  let muted = false
  try {
    muted = root.localStorage.getItem(KEY) === 'off'
  } catch (e) {}

  let ctx = null
  let master = null
  let noiseBuffer = null

  // The audio, made the first time it's needed. null where there's none.
  function audio() {
    if (ctx) return ctx
    const AC = root.AudioContext || root.webkitAudioContext
    if (!AC) return null
    try {
      ctx = new AC()
    } catch (e) {
      return null
    }
    master = ctx.createGain()
    master.gain.value = 0.55
    master.connect(ctx.destination)
    // A second of white noise, for crunches, thuds and thunder.
    noiseBuffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate)
    const data = noiseBuffer.getChannelData(0)
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
    return ctx
  }

  // From a tap or a key press: wakes the audio up, if sound is on.
  function unlock() {
    if (muted) return
    const c = audio()
    if (c && c.state === 'suspended') c.resume().catch(() => {})
  }
  root.addEventListener('pointerdown', unlock, { capture: true, passive: true })
  root.addEventListener('keydown', unlock, { capture: true, passive: true })

  // One note at `t0`: a `type` wave sliding from `from` Hz to `to` over `dur` s.
  function tone(t0, { type = 'square', from, to = from, dur, vol = 0.15 }) {
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = type
    osc.frequency.setValueAtTime(from, t0)
    if (to !== from) osc.frequency.exponentialRampToValueAtTime(to, t0 + dur)
    gain.gain.setValueAtTime(0.0001, t0)
    gain.gain.exponentialRampToValueAtTime(vol, t0 + 0.006)
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur)
    osc.connect(gain).connect(master)
    osc.start(t0)
    osc.stop(t0 + dur + 0.03)
  }

  // A burst of noise at `t0`, through a `filter` sliding from `freq` to `to`.
  function noise(t0, { dur, vol = 0.15, filter = 'lowpass', freq = 1000, to = freq, q = 1 }) {
    const src = ctx.createBufferSource()
    src.buffer = noiseBuffer
    src.loop = true
    const f = ctx.createBiquadFilter()
    f.type = filter
    f.Q.value = q
    f.frequency.setValueAtTime(freq, t0)
    if (to !== freq) f.frequency.exponentialRampToValueAtTime(to, t0 + dur)
    const gain = ctx.createGain()
    gain.gain.setValueAtTime(vol, t0)
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur)
    src.connect(f).connect(gain).connect(master)
    src.start(t0)
    src.stop(t0 + dur + 0.03)
  }

  const notes = (t, freqs, { gap, dur, type = 'square', vol = 0.1, last = dur }) =>
    freqs.forEach((from, i) => tone(t + i * gap, { type, from, dur: i === freqs.length - 1 ? last : dur, vol }))

  const SOUNDS = {
    // Off they go: a quick climb up.
    start: (t) => notes(t, [392, 523, 659, 784], { gap: 0.07, dur: 0.09 }),
    jump: (t) => tone(t, { from: 280, to: 760, dur: 0.14, vol: 0.09 }),
    land: (t) => noise(t, { dur: 0.06, vol: 0.09, freq: 500 }),
    lane: (t) => noise(t, { dur: 0.08, vol: 0.06, filter: 'bandpass', freq: 1900, to: 900, q: 2 }),
    // Bumped into an enemy pet: a heart gone.
    hit: (t) => {
      tone(t, { type: 'sawtooth', from: 190, to: 60, dur: 0.28, vol: 0.18 })
      noise(t, { dur: 0.16, vol: 0.18, freq: 900, to: 200 })
    },
    // The enemy pet it bumped into puffs away.
    poof: (t) => noise(t, { dur: 0.14, vol: 0.06, freq: 1600, to: 300 }),
    heart: (t) => notes(t, [659, 880, 1319], { gap: 0.06, dur: 0.14, type: 'triangle', vol: 0.13 }),
    food: (t) => {
      for (let i = 0; i < 3; i++) noise(t + i * 0.075, { dur: 0.05, vol: 0.14, filter: 'bandpass', freq: 2300, q: 1.5 })
    },
    // A lightning bolt picked up: the storm's coming.
    storm: (t) => {
      tone(t, { type: 'sawtooth', from: 180, to: 1500, dur: 0.32, vol: 0.09 })
      noise(t + 0.1, { dur: 1.2, vol: 0.08, freq: 220, to: 70 })
    },
    // A strike: a crack, then thunder rolling off.
    strike: (t) => {
      noise(t, { dur: 0.22, vol: 0.24, filter: 'highpass', freq: 3000, to: 900 })
      noise(t + 0.04, { dur: 1, vol: 0.22, freq: 320, to: 50 })
    },
    speed: (t) => notes(t, [523, 784], { gap: 0.07, dur: 0.07, last: 0.12 }),
    // The ways a run ends.
    crash: (t) => {
      noise(t, { dur: 0.55, vol: 0.3, freq: 1400, to: 90 })
      tone(t, { type: 'sine', from: 130, to: 40, dur: 0.45, vol: 0.28 })
    },
    trip: (t) => {
      tone(t, { from: 520, to: 210, dur: 0.12, vol: 0.1 })
      noise(t + 0.1, { dur: 0.28, vol: 0.22, freq: 700, to: 110 })
    },
    fell: (t) => tone(t, { type: 'triangle', from: 950, to: 110, dur: 0.95, vol: 0.15 }),
    ko: (t) => notes(t, [392, 330, 262, 196], { gap: 0.14, dur: 0.2, type: 'triangle', vol: 0.15, last: 0.45 }),
    best: (t) => notes(t, [523, 659, 784, 1047], { gap: 0.1, dur: 0.1, last: 0.4 }),
  }

  // Plays sound `name` now (nothing while it's off, or before any tap).
  function play(name) {
    if (muted || !SOUNDS[name]) return
    const c = audio()
    if (!c) return
    if (c.state === 'suspended') c.resume().catch(() => {})
    try {
      SOUNDS[name](c.currentTime + 0.01)
    } catch (e) {}
  }

  function setMuted(on) {
    muted = Boolean(on)
    try {
      root.localStorage.setItem(KEY, muted ? 'off' : 'on')
    } catch (e) {}
    if (!muted) unlock()
  }

  root.RuinSound = {
    play,
    unlock,
    setMuted,
    get muted() {
      return muted
    },
  }
})(window)
