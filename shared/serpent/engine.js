// Wormhole Serpent, played (from the Neko Chase prototype,
// shared/prototype/neko-chase.html): steer the serpent in straight lines
// (hold the arrow it's going in to speed up 30%)
// through a field that loops at every edge, eat yellow orbs to grow, dodge
// the red ones, and outrun the chasers they wake into. The page plays a
// run here as you steer; the server plays it again from the same seed and
// inputs (backend/utils/serpent.js) and pays from what it gets, so a length
// can't be made up.
//
// For the two to agree it has to come out exactly the same everywhere:
//   - a fixed step (DT, 120 a second), never the frame time, and timers
//     counted in whole steps
//   - the run's own random numbers, from its seed (mulberry32), never
//     Math.random
//   - only + - * / % and Math.sqrt, which every browser and Node work out
//     the same: distances are compared squared, and the chasers steer with
//     a heading vector turned by a fixed angle (this file's own sine and
//     cosine) instead of atan2
// The drawing (frontend/src/components/serpent/draw.js) is free to use
// anything: it never changes the run.

export const W = 720
export const H = 480
export const TICK_HZ = 120
export const DT = 1 / TICK_HZ
// A run ends after 20 minutes of play, however it's going; an Endurance
// Mode run (rules.js ENDURANCE) after 10.
export const MAX_TICKS = TICK_HZ * 60 * 20
export const ENDURANCE_MAX_TICKS = TICK_HZ * 60 * 10

// Up, right, down, left: a turn is one of these (0 to 3).
export const DIRS = [
  { x: 0, y: -1 },
  { x: 1, y: 0 },
  { x: 0, y: 1 },
  { x: -1, y: 0 },
]

// ===== Tuning (the prototype's, plus the blue orb) =====
export const C = {
  base: 110, // starting speed (px/s)
  perOrb: 7, // speed added per yellow orb
  max: 400, // speed cap
  headR: 10,
  orbR: 7,
  segR: 6,
  blueR: 8,
  spacing: 16, // distance between tail orbs (px)
  step: 2, // path sample spacing (px)
  minTurnGap: 12, // px travelled before another queued turn applies
  redEvery: 1, // a red orb every N yellow orbs
  chaseAfter: 15, // every yellow orb eaten after this many wakes chaser(s)
  chaseTail: 0, // the tail must be longer than this for chasers (0: off)
  keepAfter: 10, // after this many red spawns...
  keepIdle: 10, // ...always keep at least this many sleeping red orbs
  extraStart: 0.01, // starting chance of one extra chaser per yellow orb eaten
  extraGrowth: 2, // that chance multiplies by this after every wave
  maxWave: 2, // most chasers one wave wakes: once the extra chaser's chance
  // reaches 100% it stays at this many, and instead each yellow orb eaten
  // brings extra sleeping red orbs, by the same chance (extraStart,
  // multiplied by extraGrowth every orb; past 100% one more for good, and
  // the chance starts over)
  yellowOnChase: 2, // once chasers are out, each yellow orb eaten brings this many
  maxYellow: 4, // most yellow orbs on screen at once
  chaseFactor: 0.8, // chaser speed as a share of the serpent's
  chaseMin: 120, // chaser minimum speed
  turn: 2.4, // chaser turn rate (rad/s): lower, wider curves
  wake: 0.4, // a chaser's flash before it starts moving (s)
  safeSegs: 4, // tail orbs nearest the head that can't be bitten
  blueChance: 0.1, // each yellow orb eaten: the chance a blue orb appears
  maxBlue: 3, // most blue orbs on screen at once
  shield: 3, // a blue orb's shield: red orbs touching the serpent are destroyed (s)
  boost: 1.3, // holding the direction the head is going: this times the speed
  // Chasers pull sleeping red orbs near them their way, so they crash into
  // them more often: within pullR px, pulled up to pullAccel px/s² (the
  // closer, the harder), never faster than pullMax px/s, drifting on a
  // little after the chaser has passed (the drift keeps pullDamp of its
  // speed each step: about half every 0.4 s).
  pullR: 110,
  pullAccel: 1200,
  pullMax: 140,
  pullDamp: 0.985,
}

const K = C.spacing / C.step
const secs = (seconds) => Math.round(seconds * TICK_HZ)
export const SHIELD_TICKS = secs(C.shield)
export const WAKE_TICKS = secs(C.wake)

// ---------- Maths that comes out the same everywhere ----------

const PI = 3.141592653589793
const TAU = 6.283185307179586
const HALF_PI = 1.5707963267948966

// sin(x) from a Taylor series on [-pi/2, pi/2] (within 6e-8).
export function dsin(x) {
  let r = x - Math.round(x / TAU) * TAU
  if (r > HALF_PI) r = PI - r
  else if (r < -HALF_PI) r = -PI - r
  const r2 = r * r
  return r * (1 - (r2 / 6) * (1 - (r2 / 20) * (1 - (r2 / 42) * (1 - (r2 / 72) * (1 - r2 / 110)))))
}
export const dcos = (x) => dsin(x + HALF_PI)

// How far a chaser can turn in one step.
const TURN_COS = dcos(C.turn * DT)
const TURN_SIN = dsin(C.turn * DT)

// The run's random numbers, from 0 up to 1 (mulberry32 on `s.rng`).
function random(s) {
  s.rng = (s.rng + 0x6d2b79f5) | 0
  let t = Math.imul(s.rng ^ (s.rng >>> 15), 1 | s.rng)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

// The field loops: distances take the shortest way, through the edges if
// needed. Chasers can't use the loop: theirs go straight across (pnear).
export const mod = (v, L) => ((v % L) + L) % L
const wrapD = (d, L) => {
  const m = mod(d, L)
  return m > L / 2 ? m - L : m
}
const near = (a, b, r) => {
  const dx = wrapD(a.x - b.x, W)
  const dy = wrapD(a.y - b.y, H)
  return dx * dx + dy * dy < r * r
}
const pnear = (a, b, r) => (a.x - b.x) * (a.x - b.x) + (a.y - b.y) * (a.y - b.y) < r * r

// Where tail orb `i` is (0: next to the head).
export const segPos = (s, i) => s.path[Math.max(0, s.path.length - 1 - (i + 1) * K)]

// Something the page should show or play a sound for (an orb eaten, a
// chaser waking, a red orb the shield destroyed ('zap')…): `type`, and
// where. Only kept in the browser (`visual`), and nothing here changes the
// run.
function cue(s, type, about = {}) {
  if (s.visual) s.cues.push({ type, ...about })
}

// ---------- A run ----------

// A new run from `seed` (a whole number). `visual`: keep the cues and the
// chasers' trails for the page (the server doesn't need either).
// `endurance`: Endurance Mode (rules.js ENDURANCE): no red orbs and no blue
// ones, so only biting your own tail ends it, or the 10 minutes running out.
export function newRun({ seed, visual = true, endurance = false }) {
  const s = {
    rng: seed | 0,
    visual,
    endurance,
    maxTicks: endurance ? ENDURANCE_MAX_TICKS : MAX_TICKS,
    tick: 0,
    over: false,
    endedBy: null,
    x: W / 2 - 120,
    y: H / 2,
    dir: 1,
    // The direction held down (an arrow key or button), or -1.
    hold: -1,
    queue: [],
    path: [],
    carry: 0,
    sinceTurn: 99,
    tail: 0,
    maxTail: 0,
    // The step the tail first got to maxTail: in Endurance Mode, of two runs
    // as long, the one that got there sooner ranks higher.
    maxTailTick: 0,
    eaten: 0,
    speed: C.base,
    // The fastest the run got, as the HUD shows it: speed ÷ the starting
    // speed, in tenths (1.8× is 18). The boost doesn't count. What a run
    // pays goes by it (rules.js payoutFor).
    topSpeed: 10,
    yellows: [],
    reds: [],
    blues: [],
    // The rainbowserpent cheat just cleared the field: no sleeping red orbs
    // are topped up again until the next yellow orb is eaten.
    cleared: false,
    shield: 0,
    spawns: 0,
    nextId: 0,
    waveBase: 1,
    waveP: C.extraStart,
    // Extra sleeping red orbs each yellow orb brings, once waves are at
    // C.maxWave: this many for sure, and one more by this chance.
    sleepBase: 0,
    sleepP: C.extraStart,
    cues: [],
  }
  for (let i = K * 8; i > 0; i--) s.path.push({ x: s.x - i * C.step, y: s.y })
  s.path.push({ x: s.x, y: s.y })
  s.yellows.push(spot(s, 70))
  return s
}

// A free spot at least `minHead` from the head, clear of every orb and the
// tail (or, failing that, the point farthest from the head).
function spot(s, minHead) {
  for (let t = 0; t < 120; t++) {
    const p = { x: 30 + random(s) * (W - 60), y: 30 + random(s) * (H - 60) }
    if (near(p, s, minHead)) continue
    if (s.yellows.some((y) => near(p, y, 36))) continue
    if (s.reds.some((r) => near(p, r, 36))) continue
    if (s.blues.some((b) => near(p, b, 36))) continue
    let ok = true
    for (let i = 0; i < s.tail; i++) {
      if (near(p, segPos(s, i), 22)) {
        ok = false
        break
      }
    }
    if (ok) return p
  }
  return { x: mod(s.x + W / 2, W), y: mod(s.y + H / 2, H) }
}

// A turn (0 to 3: up, right, down, left), queued for the next moment it
// can apply. Never straight back on itself, at most two waiting. True if
// it was taken: only those are sent to the server.
export function steer(s, d) {
  if (s.over || !Number.isInteger(d) || d < 0 || d > 3) return false
  const last = s.queue.length ? s.queue[s.queue.length - 1] : s.dir
  if (d === last || d === (last + 2) % 4) return false
  if (s.queue.length >= 2) return false
  s.queue.push(d)
  return true
}

// An arrow held down (0 to 3), or let go (-1). While the one held is the
// way the head is going, it moves C.boost times as fast. True if it
// changed: only those are sent to the server.
export function hold(s, d) {
  const held = Number.isInteger(d) && d >= 0 && d <= 3 ? d : -1
  if (s.over || s.hold === held) return false
  s.hold = held
  return true
}

export const boosted = (s) => s.hold === s.dir
// How fast the head is moving: the run's speed, or more while boosted.
// (Chasers go by the run's speed, never the boost.)
export const moveSpeed = (s) => (boosted(s) ? s.speed * C.boost : s.speed)

// What the page sends: each input on the step it came, as step × 16 +
// code: 0 to 3 a turn (up, right, down, left), 4 to 7 that arrow held
// down, 8 let go, 9 the rainbowserpent cheat typed.
export const RELEASE = 8
export const CHEAT = 9
// The cheat code, typed on the keyboard during a run.
export const CHEAT_WORD = 'rainbowserpent'
export const encodeInput = (tick, code) => tick * 16 + code
export const inputTick = (value) => Math.floor(value / 16)
export const inputCode = (value) => value % 16

// Applies one input (a code as above). True if it did anything.
export function applyInput(s, code) {
  if (code >= 0 && code <= 3) return steer(s, code)
  if (code >= 4 && code <= 7) return hold(s, code - 4)
  if (code === RELEASE) return hold(s, -1)
  if (code === CHEAT) return rainbow(s)
  return false
}

// The rainbowserpent cheat: every red orb on the field (sleeping, waking or
// chasing) is destroyed. They only start coming back with the next yellow
// orb eaten.
function rainbow(s) {
  if (s.over) return false
  cue(s, 'rainbow', { x: s.x, y: s.y, orbs: s.reds.map((r) => ({ x: r.x, y: r.y })) })
  s.reds = []
  s.cleared = true
  return true
}

function advance(s, distance) {
  const { x: dx, y: dy } = DIRS[s.dir]
  let rem = distance
  while (rem > 0) {
    const m = Math.min(C.step - s.carry, rem)
    s.x = mod(s.x + dx * m, W)
    s.y = mod(s.y + dy * m, H)
    s.carry += m
    rem -= m
    if (s.carry >= C.step - 1e-6) {
      s.path.push({ x: s.x, y: s.y })
      s.carry = 0
    }
  }
  s.sinceTurn += distance
  const need = (s.tail + 10) * K
  if (s.path.length > need + 60) s.path.splice(0, s.path.length - need)
}

function spawnRed(s) {
  const p = spot(s, 140)
  s.reds.push({ x: p.x, y: p.y, id: s.nextId++, state: 'idle', t: 0, hx: 1, hy: 0, vx: 0, vy: 0, born: s.tick, trail: [] })
  s.spawns += 1
}

function eat(s, i) {
  const y = s.yellows.splice(i, 1)[0]
  s.eaten += 1
  s.cleared = false
  s.tail += 1
  if (s.tail > s.maxTail) {
    s.maxTail = s.tail
    s.maxTailTick = s.tick
  }
  s.speed = Math.min(C.max, C.base + s.eaten * C.perOrb)
  const tenths = Math.round((s.speed * 10) / C.base)
  if (tenths > s.topSpeed) s.topSpeed = tenths
  cue(s, 'eat', { x: y.x, y: y.y, length: s.tail, record: s.tail === s.maxTail })
  if (!s.endurance && s.eaten % C.redEvery === 0) {
    spawnRed(s)
    if (s.eaten > C.chaseAfter && s.tail > C.chaseTail) wakeChasers(s)
  }
  // One new yellow orb normally; more once chasers are out, capped on screen.
  const add = s.eaten > C.chaseAfter ? C.yellowOnChase : 1
  for (let n = 0; n < add && s.yellows.length < C.maxYellow; n++) s.yellows.push(spot(s, 70))
  // Now and then a blue orb (up to C.maxBlue on the field at a time).
  if (!s.endurance && s.blues.length < C.maxBlue && random(s) < C.blueChance) {
    const b = spot(s, 70)
    b.born = s.tick
    s.blues.push(b)
    cue(s, 'blueSpawn', { x: b.x, y: b.y })
  }
}

// Points a red orb at the head (straight across: chasers can't loop).
function aim(r, s) {
  const dx = s.x - r.x
  const dy = s.y - r.y
  const len = Math.sqrt(dx * dx + dy * dy)
  if (len < 1e-9) return
  r.hx = dx / len
  r.hy = dy / len
}

// On every yellow orb eaten after the first C.chaseAfter: the oldest
// sleeping red orbs wake into chasers. The chance of one extra grows every
// time; at 100% the extra is guaranteed and a fresh 1% chance starts.
function wakeChasers(s) {
  const growing = s.waveBase < C.maxWave
  const size = s.waveBase + (growing && random(s) < s.waveP ? 1 : 0)
  const idle = s.reds.filter((r) => r.state === 'idle').sort((a, b) => a.id - b.id)
  for (const o of idle.slice(0, size)) {
    o.state = 'waking'
    o.t = WAKE_TICKS
    aim(o, s)
    cue(s, 'wake', { x: o.x, y: o.y })
  }
  if (growing) {
    s.waveP *= C.extraGrowth
    if (s.waveP >= 1) {
      s.waveBase += 1
      s.waveP = C.extraStart
    }
  } else {
    moreSleepers(s)
  }
}

// Waves are at their most: each yellow orb eaten brings extra sleeping red
// orbs instead, more and more of them.
function moreSleepers(s) {
  const n = s.sleepBase + (random(s) < s.sleepP ? 1 : 0)
  for (let i = 0; i < n; i++) spawnRed(s)
  s.sleepP *= C.extraGrowth
  if (s.sleepP >= 1) {
    s.sleepBase += 1
    s.sleepP = C.extraStart
  }
}

// Turns a chaser's heading toward the head, at most C.turn a second.
function steerChaser(r, s) {
  const dx = s.x - r.x
  const dy = s.y - r.y
  const len = Math.sqrt(dx * dx + dy * dy)
  if (len < 1e-9) return
  const tx = dx / len
  const ty = dy / len
  if (r.hx * tx + r.hy * ty >= TURN_COS) {
    r.hx = tx
    r.hy = ty
    return
  }
  const side = r.hx * ty - r.hy * tx >= 0 ? 1 : -1
  const hx = r.hx * TURN_COS - r.hy * TURN_SIN * side
  const hy = r.hx * TURN_SIN * side + r.hy * TURN_COS
  const n = Math.sqrt(hx * hx + hy * hy)
  r.hx = hx / n
  r.hy = hy / n
}

// A chaser pulls the sleeping red orbs near it its way (C.pullR).
function pullSleepers(r, s) {
  for (const o of s.reds) {
    if (o === r || o.dead || o.state !== 'idle') continue
    const dx = r.x - o.x
    const dy = r.y - o.y
    const d2 = dx * dx + dy * dy
    if (d2 >= C.pullR * C.pullR || d2 < 1e-9) continue
    const d = Math.sqrt(d2)
    const a = C.pullAccel * (1 - d / C.pullR) * DT
    o.vx = (o.vx || 0) + (dx / d) * a
    o.vy = (o.vy || 0) + (dy / d) * a
  }
}

// Sleeping red orbs a chaser pulled drift on, slowing to a stop. They stay
// on the field (no looping through the edges). One still drifting that
// runs into another red orb destroys both, like a chaser.
function drift(s) {
  for (const o of s.reds) {
    if (o.dead || o.state !== 'idle' || (!o.vx && !o.vy)) continue
    const v = Math.sqrt(o.vx * o.vx + o.vy * o.vy)
    if (v > C.pullMax) {
      o.vx *= C.pullMax / v
      o.vy *= C.pullMax / v
    }
    o.x = Math.max(8, Math.min(W - 8, o.x + o.vx * DT))
    o.y = Math.max(8, Math.min(H - 8, o.y + o.vy * DT))
    o.vx *= C.pullDamp
    o.vy *= C.pullDamp
    if (o.vx * o.vx + o.vy * o.vy < 0.01) {
      o.vx = 0
      o.vy = 0
    }
    for (const p of s.reds) {
      if (p !== o && !p.dead && pnear(o, p, C.orbR * 2 - 2)) {
        crashed(s, o, p)
        break
      }
    }
  }
}

// A moving red orb (a chaser, or one a chaser pulled) rams another: both
// are gone, nothing lost.
function crashed(s, a, b) {
  cue(s, 'boom', { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, ax: a.x, ay: a.y, bx: b.x, by: b.y })
  a.dead = true
  b.dead = true
}

// Whether red orb `r` touches the head or any tail orb (under the shield,
// where that destroys it).
function touchesSerpent(s, r) {
  if (r.state === 'idle' ? near(s, r, C.headR + C.orbR - 3) : pnear(s, r, C.headR + C.orbR - 3)) return true
  for (let j = 0; j < s.tail; j++) if (pnear(r, segPos(s, j), C.orbR + C.segR - 2)) return true
  return false
}

function die(s, by) {
  s.over = true
  s.endedBy = by
  cue(s, 'over', { x: s.x, y: s.y, by })
}

function update(s) {
  if (s.shield > 0) {
    s.shield -= 1
    if (s.shield === 0) cue(s, 'shieldOff', { x: s.x, y: s.y })
  }
  if (s.queue.length && s.sinceTurn >= C.minTurnGap) {
    s.dir = s.queue.shift()
    s.sinceTurn = 0
  }
  advance(s, moveSpeed(s) * DT)

  for (let i = C.safeSegs; i < s.tail; i++) {
    if (near(s, segPos(s, i), C.headR + C.segR - 6)) return die(s, 'tail')
  }
  for (let i = s.yellows.length - 1; i >= 0; i--) if (near(s, s.yellows[i], C.headR + C.orbR)) eat(s, i)
  for (let i = s.blues.length - 1; i >= 0; i--) {
    const b = s.blues[i]
    if (!near(s, b, C.headR + C.blueR)) continue
    cue(s, 'shield', { x: b.x, y: b.y })
    s.blues.splice(i, 1)
    s.shield = SHIELD_TICKS
  }

  const shielded = s.shield > 0
  for (const r of s.reds) {
    if (r.dead) continue
    let hit = -1
    let crash = null
    if (r.state === 'waking') {
      r.t -= 1
      if (r.t <= 0) r.state = 'chase'
    } else if (r.state === 'chase') {
      steerChaser(r, s)
      const sp = Math.max(C.chaseMin, s.speed * C.chaseFactor)
      // Walls are solid for chasers: they slide along them while turning back.
      r.x = Math.max(8, Math.min(W - 8, r.x + r.hx * sp * DT))
      r.y = Math.max(8, Math.min(H - 8, r.y + r.hy * sp * DT))
      pullSleepers(r, s)
      if (s.visual && s.tick % 2 === 0) {
        r.trail.push({ x: r.x, y: r.y })
        if (r.trail.length > 20) r.trail.shift()
      }
      for (const o of s.reds) {
        if (o !== r && !o.dead && pnear(r, o, C.orbR * 2 - 2)) {
          crash = o
          break
        }
      }
      // Under a blue orb's shield the tail destroys it instead (below).
      if (!crash && !shielded) {
        for (let j = 0; j < s.tail; j++) {
          if (pnear(r, segPos(s, j), C.orbR + C.segR - 2)) {
            hit = j
            break
          }
        }
      }
    }
    if (shielded) {
      // Under a blue orb's shield any red orb (sleeping, waking or chasing)
      // that touches the head or the tail is destroyed, and costs nothing.
      if (!crash && touchesSerpent(s, r)) {
        cue(s, 'zap', { x: r.x, y: r.y })
        r.dead = true
        continue
      }
    } else if (r.state === 'idle') {
      // Without it, a sleeping red orb ends the run, and so does a chaser.
      if (near(s, r, C.headR + C.orbR - 3)) return die(s, 'red')
    } else if (pnear(s, r, C.headR + C.orbR - 3)) return die(s, 'chaser')
    if (crash) {
      crashed(s, r, crash)
    } else if (hit >= 0) {
      // A chaser hits the tail: it dies, and takes a tail orb with it.
      const q = segPos(s, hit)
      cue(s, 'bite', { x: q.x, y: q.y, rx: r.x, ry: r.y })
      s.tail -= 1
      r.dead = true
    }
  }
  drift(s)
  s.reds = s.reds.filter((r) => !r.dead)

  // A minimum of sleeping red orbs, once enough have come (not straight
  // after the cheat has cleared them).
  if (!s.endurance && s.spawns >= C.keepAfter && !s.cleared) {
    let n = s.reds.filter((r) => r.state === 'idle').length
    while (n++ < C.keepIdle) spawnRed(s)
  }
}

// One step of a run (any inputs for it applied first: applyInput()).
export function step(s) {
  if (s.over) return
  update(s)
  s.tick += 1
  if (!s.over && s.tick >= s.maxTicks) die(s, 'time')
}

// A whole run again from its seed and inputs (encodeInput, steps in
// order), up to `endTick` steps: how the server scores a run. `reachTicks`:
// the step it first got to its longest length.
export function replay({ seed, inputs, endTick, endurance = false }) {
  const s = newRun({ seed, visual: false, endurance })
  const end = Math.min(endTick, s.maxTicks)
  let next = 0
  while (!s.over && s.tick < end) {
    while (next < inputs.length && inputTick(inputs[next]) <= s.tick) {
      if (inputTick(inputs[next]) === s.tick) applyInput(s, inputCode(inputs[next]))
      next += 1
    }
    step(s)
  }
  return { length: s.maxTail, reachTicks: s.maxTailTick, speed: s.topSpeed, eaten: s.eaten, ticks: s.tick, over: s.over, endedBy: s.endedBy }
}
