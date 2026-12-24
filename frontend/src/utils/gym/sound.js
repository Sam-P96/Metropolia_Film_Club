// Gym Kaverit's rest timer ring: a bell or beeps, made on the spot with the
// Web Audio API (no sound files), and a buzz on phones that can.

let audio = null

// Browsers only let a page make sound after a tap, so every tap wakes it.
export function wakeAudio() {
  try {
    audio ??= new (window.AudioContext || window.webkitAudioContext)()
    if (audio.state === 'suspended') audio.resume()
  } catch {
    // No sound here; the buzz and the banner still come.
  }
}

export function ring(kind = 'bell') {
  try {
    navigator.vibrate?.([300, 120, 300, 120, 300])
  } catch {
    // Not every phone can buzz.
  }
  if (kind === 'off' || !audio) return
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
