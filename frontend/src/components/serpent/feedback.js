import { playNoise, playVoice, wakeAudio } from '../slots/feedback'

// Wormhole Serpent's sounds, played from the run's cues (shared/serpent/
// engine.js cue()): orbs eaten, the shield, chasers waking, crashes and the
// end. Synthesised with Web Audio through the Slot Machine's engine and
// master volume (components/slots/feedback.js), like Forrest Bounce's, and
// muted with the game's sound button; the choice is remembered on this
// device.

const SOUND = {
  // A yellow orb: a bright blip that climbs a little with the tail's length.
  eat: { baseHz: 520, perLength: 14, maxHz: 1100, ms: 110, volume: 0.05 },
  // A blue orb appearing, and eaten: a shimmering rise.
  blueSpawn: { notesHz: [880, 1174.7], stepMs: 60, ms: 160, volume: 0.025 },
  shield: { notesHz: [523.3, 784, 1046.5, 1568], stepMs: 55, ms: 200, volume: 0.045 },
  shieldOff: { fromHz: 900, toHz: 400, ms: 220, volume: 0.03 },
  // A red orb waking into a chaser: a low warning wobble.
  wake: { fromHz: 180, toHz: 320, ms: 200, volume: 0.05 },
  // A chaser crashing into another red orb.
  boom: { fromHz: 160, toHz: 40, ms: 320, volume: 0.18, noise: { fromHz: 1400, toHz: 200, ms: 260, volume: 0.06 } },
  // A red orb destroyed by the shield: a quick electric crackle down.
  zap: { fromHz: 1400, toHz: 300, ms: 140, volume: 0.05, noise: { fromHz: 3000, toHz: 800, ms: 120, volume: 0.03 } },
  // A chaser taking a tail orb.
  bite: { fromHz: 420, toHz: 180, ms: 160, volume: 0.06 },
  // The run over.
  // The rainbowserpent cheat: a glittering run up two octaves.
  rainbow: { notesHz: [523.3, 659.3, 784, 1046.5, 1318.5, 1568, 2093], stepMs: 45, ms: 220, volume: 0.04 },
  over: { thud: { fromHz: 180, toHz: 45, ms: 300, volume: 0.2 }, slide: { fromHz: 392, toHz: 130, delayMs: 140, ms: 700, volume: 0.05 } },
}

const MUTE_KEY = 'serpent-muted'

let muted = (() => {
  try {
    return localStorage.getItem(MUTE_KEY) === '1'
  } catch {
    return false
  }
})()

export const isMuted = () => muted

export function setMuted(value) {
  muted = value
  try {
    localStorage.setItem(MUTE_KEY, value ? '1' : '0')
  } catch {
    // Private mode: it just won't be remembered.
  }
}

export { wakeAudio }

function notes(context, at, notesHz, { stepMs, ms, volume }) {
  notesHz.forEach((hz, i) => playVoice(context, { at: at + (i * stepMs) / 1000, ms, type: 'sine', fromHz: hz, volume, attackMs: 3 }))
}

const SOUNDS = {
  eat(context, at, { length = 1 }) {
    const { baseHz, perLength, maxHz, ms, volume } = SOUND.eat
    const hz = Math.min(maxHz, baseHz + length * perLength)
    playVoice(context, { at, ms, type: 'triangle', fromHz: hz, toHz: hz * 1.5, volume, attackMs: 2 })
  },
  blueSpawn(context, at) {
    notes(context, at, SOUND.blueSpawn.notesHz, SOUND.blueSpawn)
  },
  shield(context, at) {
    notes(context, at, SOUND.shield.notesHz, SOUND.shield)
  },
  shieldOff(context, at) {
    const { fromHz, toHz, ms, volume } = SOUND.shieldOff
    playVoice(context, { at, ms, type: 'sine', fromHz, toHz, volume, attackMs: 4 })
  },
  wake(context, at) {
    const { fromHz, toHz, ms, volume } = SOUND.wake
    playVoice(context, { at, ms, type: 'square', fromHz, toHz, volume, attackMs: 6 })
  },
  boom(context, at) {
    const { fromHz, toHz, ms, volume, noise } = SOUND.boom
    playVoice(context, { at, ms, type: 'sine', fromHz, toHz, volume, attackMs: 2 })
    playNoise(context, { at, ms: noise.ms, type: 'lowpass', fromHz: noise.fromHz, toHz: noise.toHz, volume: noise.volume, attackMs: 2 })
  },
  zap(context, at) {
    const { fromHz, toHz, ms, volume, noise } = SOUND.zap
    playVoice(context, { at, ms, type: 'square', fromHz, toHz, volume, attackMs: 1 })
    playNoise(context, { at, ms: noise.ms, type: 'bandpass', fromHz: noise.fromHz, toHz: noise.toHz, volume: noise.volume, attackMs: 1 })
  },
  bite(context, at) {
    const { fromHz, toHz, ms, volume } = SOUND.bite
    playVoice(context, { at, ms, type: 'triangle', fromHz, toHz, volume, attackMs: 2 })
  },
  rainbow(context, at) {
    notes(context, at, SOUND.rainbow.notesHz, SOUND.rainbow)
  },
  over(context, at) {
    const { thud, slide } = SOUND.over
    playVoice(context, { at, ms: thud.ms, type: 'sine', fromHz: thud.fromHz, toHz: thud.toHz, volume: thud.volume, attackMs: 2 })
    playVoice(context, { at: at + slide.delayMs / 1000, ms: slide.ms, type: 'triangle', fromHz: slide.fromHz, toHz: slide.toHz, volume: slide.volume, attackMs: 20 })
  },
}

// Plays a step's worth of cues (taken from the run as the page draws it,
// components/serpent/SerpentStage.jsx).
export function playCues(cues) {
  if (muted || cues.length === 0) return
  const context = wakeAudio()
  if (!context) return
  const at = context.currentTime + 0.005
  for (const cue of cues) SOUNDS[cue.type]?.(context, at, cue)
}
