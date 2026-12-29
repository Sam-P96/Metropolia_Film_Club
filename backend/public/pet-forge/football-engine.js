/* Football Mode's engine (Catflix No Chill): a match of cat football, five
   cats a side, with no drawing. The server plays it while someone is
   watching, and pays for the goals (backend/utils/catflix/football.js);
   every page watching carries on from the server's state (forge.js
   "Football Mode"), so everyone sees the same match.

   For the server and every page to get exactly the same match:
   • it moves in fixed steps of 1/20 s (a "tick"), never by the frame time;
   • everything random comes from one generator whose state is part of the
     match (`rng`);
   • it only adds, subtracts, multiplies, divides and takes square roots,
     which every browser and the server work out to the same last digit (no
     sines or angles, which can differ);
   • the whole match is one plain object (JSON): the server saves it and
     sends it, and a page carries on from it.
   Anything only for show (sprites, flames, sparks, the camera) is the
   page's own.

   One file for both sides: a plain script in the page (it sets
   window.FootballEngine; the page can't load the ES modules in shared/)
   and a CommonJS module on the server, like ruin-engine.js. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory()
  else root.FootballEngine = factory()
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict'

  const TICK_HZ = 20
  const TICK_MS = 1000 / TICK_HZ
  const DT = 1 / TICK_HZ
  const sec = (s) => Math.round(s * TICK_HZ)
  // A match: 5 minutes of play, counted only while someone is watching.
  const MATCH_TICKS = sec(5 * 60)

  // The pitch, in world pixels: 2.5 times as long as Explore's map (1254),
  // with the stands behind the far touchline. Feet stay between the
  // touchlines; the goals sit halfway across each end.
  const FIELD = {
    W: 3135, H: 1254,
    x0: 170, x1: 2965, // goal lines
    y0: 480, y1: 1170, // far and near touchlines: boards the ball bounces off
    mid: 825, // halfway across, where the goals are
    mouth: 135, // half the goal's width
    bar: 120, // the crossbar's height
    net: 80, // how far the net goes back behind the line
  }
  FIELD.cx = (FIELD.x0 + FIELD.x1) / 2
  const LEN = FIELD.x1 - FIELD.x0
  const DEPTH = FIELD.y1 - FIELD.y0

  // The three stadiums. `speed`: how fast cats run; `grip`: how much of
  // its speed a rolling ball keeps each tick; `air`: the same in the air;
  // `gravity` (px/s²) and `bounce` for balls in the air.
  const MAPS = {
    stadium: { name: 'Stadium', icon: '🏟️', speed: 1, grip: 0.955, air: 0.993, gravity: 1900, bounce: 0.5 },
    underwater: { name: 'Underwater Stadium', icon: '🐠', speed: 0.88, grip: 0.94, air: 0.975, gravity: 1250, bounce: 0.35 },
    space: { name: 'Space Stadium', icon: '🪐', speed: 1.06, grip: 0.962, air: 0.997, gravity: 850, bounce: 0.72 },
  }

  // How fast cats go (px/s, before the stadium's `speed`).
  const RUN = 330
  const CARRY = 290
  const DASH = 760
  const SCARED = 400
  const REACH = 46 // feet to ball, to get it
  const HOLD = 26 // how far in front of its feet a cat keeps the ball

  // Spells, by the room each cat has in the Pet tab (shared/catflix/rules.js
  // roomStyles). Every one waits `cooldown` before it can be cast again.
  const SPELLS = {
    cooldown: sec(20),
    // A bolt of lightning: every other cat within `radius` stunned for `stun`.
    scifi: { name: 'Lightning', icon: '⚡', radius: 240, stun: sec(3) },
    // A charm on a cat of the other team: its next kick goes the opposite way.
    cute: { name: 'Charm', icon: '💗', range: 520, lasts: sec(10) },
    // A tackle dash at whoever has the ball, leaving a trail of fire no cat
    // can cross for `fire`; anyone it hits is stunned for `stun`, and the
    // ball's the punk cat's.
    punk: { name: 'Fire Dash', icon: '🔥', range: 560, speed: 980, lasts: sec(0.9), fire: sec(5), stun: sec(5), hit: 52 },
    // Through a shadow portal, `jump` px the way it wants to go; cats near
    // either end run from it, scared, for `scared`.
    gothic: { name: 'Shadow Portal', icon: '🌀', jump: 400, scare: 210, scared: sec(2) },
    // A fight with a cat of the other team: both busy for `fight`.
    cozy: { name: 'Brawl', icon: '🥊', range: 115, fight: sec(3) },
  }

  // Where each cat stands, as fractions: along the pitch from its own goal,
  // and across it from the far touchline. 0 is the goalkeeper.
  const FORM = [[0.02, 0.5], [0.2, 0.3], [0.2, 0.7], [0.44, 0.38], [0.42, 0.64]]
  const KICKOFF = [[0.02, 0.5], [0.2, 0.3], [0.2, 0.7], [0.36, 0.42], [0.38, 0.62]]

  // ---- small things ----
  // The random numbers: mulberry32, 0 to 1, its state kept in the match.
  function rnd(s) {
    s.rng = (s.rng + 0x6d2b79f5) >>> 0
    let t = s.rng
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  const len = (x, y) => Math.sqrt(x * x + y * y)
  const dist = (a, b) => len(a.x - b.x, a.y - b.y)
  const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v)
  const teamOf = (i) => (i < 5 ? 0 : 1)
  const isKeeper = (i) => i % 5 === 0
  const dirOf = (team) => (team === 0 ? 1 : -1) // which way it attacks
  const ownX = (team) => (team === 0 ? FIELD.x0 : FIELD.x1)
  const goalX = (team) => (team === 0 ? FIELD.x1 : FIELD.x0) // the goal it shoots at
  // Busy: can't run, kick or cast.
  const busy = (c) => c.stun > 0 || c.fight > 0 || c.stumble > 0
  // Far from a segment, from (px, py).
  function segDist(px, py, ax, ay, bx, by) {
    const vx = bx - ax, vy = by - ay, l2 = vx * vx + vy * vy
    const t = l2 > 0 ? clamp(((px - ax) * vx + (py - ay) * vy) / l2, 0, 1) : 0
    return len(px - (ax + vx * t), py - (ay + vy * t))
  }
  // Do segments a–b and c–d cross (touching doesn't count)?
  function crosses(ax, ay, bx, by, cx, cy, dx, dy) {
    const d1 = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax)
    const d2 = (bx - ax) * (dy - ay) - (by - ay) * (dx - ax)
    const d3 = (dx - cx) * (ay - cy) - (dy - cy) * (ax - cx)
    const d4 = (dx - cx) * (by - cy) - (dy - cy) * (bx - cx)
    return d1 * d2 < 0 && d3 * d4 < 0
  }
  // A spot on the pitch for team `team`, from fractions (see FORM).
  function spot(team, fx, fy) {
    return { x: team === 0 ? FIELD.x0 + fx * LEN : FIELD.x1 - fx * LEN, y: FIELD.y0 + fy * DEPTH }
  }
  // Something happened, for the pages to show (and the server to pay).
  function emit(s, out, event) {
    const e = { t: s.tick, n: s.seq++, ...event }
    s.fx.push(e)
    out.push(e)
    return e
  }

  // ---- a new match ----
  // `styles`: each cat's room (scifi, cute, punk, gothic, cozy, or null for
  // no spell), cats 0–4 one team (0 in goal), 5–9 the other (5 in goal).
  function newMatch({ seed, map, styles }) {
    const s = {
      v: 1, map: MAPS[map] ? map : 'stadium', tick: 0, rng: seed >>> 0, seq: 0,
      score: [0, 0], phase: 'kickoff', phaseT: sec(2.5), kick: 0, held: 0,
      cats: [], ball: null, fires: [], fx: [],
    }
    s.kick = rnd(s) < 0.5 ? 0 : 1
    for (let i = 0; i < 10; i++) {
      const style = styles && SPELLS[styles[i]] && styles[i] !== 'cooldown' ? styles[i] : null
      s.cats.push({
        i, team: teamOf(i), slot: i % 5, style, x: 0, y: 0, vx: 0, vy: 0, face: teamOf(i) === 0 ? 1 : -1,
        stun: 0, fight: 0, foe: -1, scared: 0, sx: 0, sy: 0, charm: 0, jump: 0, dash: 0, dashCd: 0,
        tackleCd: 0, kickCd: 0, stumble: 0, fire: 0, fireTo: -1, hold: 0,
        spellCd: sec(4) + Math.floor(rnd(s) * sec(16)),
      })
    }
    s.ball = { x: FIELD.cx, y: FIELD.mid, z: 0, vx: 0, vy: 0, vz: 0, owner: -1, last: -1, passTo: -1, shot: false, ghost: -1 }
    lineUp(s, true)
    return s
  }

  // Everyone to their kick-off spots (`snap`: there at once), the ball on
  // the centre spot.
  function lineUp(s, snap) {
    for (const c of s.cats) {
      const [fx, fy] = c.slot === 3 && c.team === s.kick ? [0.485, 0.5] : KICKOFF[c.slot]
      const p = spot(c.team, fx, fy)
      c.hx = p.x
      c.hy = p.y
      if (snap) {
        c.x = p.x
        c.y = p.y
        c.vx = c.vy = 0
        c.face = dirOf(c.team)
      }
    }
    if (snap) {
      Object.assign(s.ball, { x: FIELD.cx, y: FIELD.mid, z: 0, vx: 0, vy: 0, vz: 0, owner: -1, last: -1, passTo: -1, shot: false, ghost: -1 })
      for (const c of s.cats) Object.assign(c, { stun: 0, fight: 0, foe: -1, scared: 0, charm: 0, jump: 0, dash: 0, stumble: 0, fire: 0, fireTo: -1, hold: 0 })
      s.fires = []
    }
  }

  // ---- the ball ----
  function own(s, c) {
    const b = s.ball
    Object.assign(b, { owner: c.i, vx: 0, vy: 0, vz: 0, z: 0, last: c.i, passTo: -1, shot: false, ghost: -1 })
    c.hold = 0
    s.held = 0
  }
  // Knocked loose from whoever had it.
  function loose(s, out, bump) {
    const b = s.ball
    if (b.owner < 0) return
    b.owner = -1
    b.vx = (rnd(s) * 2 - 1) * bump
    b.vy = (rnd(s) * 2 - 1) * bump
    b.vz = bump * 0.6
    b.passTo = -1
    b.shot = false
  }
  // `c` kicks the ball towards (tx, ty) at `speed`, `loft` up. Charmed, it
  // goes the opposite way.
  function kick(s, out, c, tx, ty, speed, loft, kind, to = -1) {
    const b = s.ball
    let dx = tx - b.x, dy = ty - b.y
    let charmed = false
    if (c.charm > 0) {
      dx = -dx
      dy = -dy
      c.charm = 0
      charmed = true
    }
    const d = len(dx, dy) || 1
    Object.assign(b, { owner: -1, vx: (dx / d) * speed, vy: (dy / d) * speed, vz: loft, last: c.i, passTo: charmed ? -1 : to, shot: kind === 'shot' && !charmed, ghost: -1 })
    if (kind !== 'backheel') c.face = dx >= 0 ? 1 : -1
    c.kickCd = sec(0.35)
    c.hold = 0
    s.held = 0
    emit(s, out, { k: 'kick', a: c.i, kind, to: b.passTo, charmed })
  }
  // The speed that rolls a ball `d` px and leaves it with about `left` px/s.
  function rollFor(s, d, left = 230) {
    const g = MAPS[s.map].grip
    return d / (DT * (g / (1 - g))) + left
  }

  function ballStep(s, out) {
    const b = s.ball, M = MAPS[s.map], F = FIELD
    if (b.owner >= 0) {
      const c = s.cats[b.owner]
      // Never over the goal line: a goal is a ball kicked in.
      b.x = clamp(c.x + c.face * HOLD, F.x0 + 4, F.x1 - 4)
      b.y = c.y + 3
      b.z = 0
      b.vx = c.vx
      b.vy = c.vy
      b.vz = 0
      return
    }
    b.px = b.x
    b.py = b.y
    b.x += b.vx * DT
    b.y += b.vy * DT
    if (b.z > 0 || b.vz > 0) {
      b.vz -= M.gravity * DT
      b.z += b.vz * DT
      if (b.z <= 0) {
        b.z = 0
        b.vz = -b.vz * M.bounce
        if (b.vz < 70) b.vz = 0
      }
      b.vx *= M.air
      b.vy *= M.air
    } else {
      b.vx *= M.grip
      b.vy *= M.grip
    }
    if (len(b.vx, b.vy) < 8) b.vx = b.vy = 0
    if (keepers(s, out)) return
    // In the net after a goal: it slows down inside it.
    if (s.phase === 'goal' && (b.x < F.x0 || b.x > F.x1)) {
      b.vx *= 0.8
      b.vy *= 0.8
      b.x = clamp(b.x, F.x0 - F.net + 10, F.x1 + F.net - 10)
      b.y = clamp(b.y, F.mid - F.mouth + 10, F.mid + F.mouth - 10)
      return
    }
    // The boards along the sides.
    if (b.y < F.y0) {
      b.y = F.y0
      b.vy = -b.vy * 0.6
    } else if (b.y > F.y1) {
      b.y = F.y1
      b.vy = -b.vy * 0.6
    }
    // The ends: in the goal under the bar, or off the boards and the posts.
    for (const team of [0, 1]) {
      const line = ownX(team)
      const past = team === 0 ? b.x < line : b.x > line
      if (!past) continue
      const inMouth = Math.abs(b.y - F.mid) < F.mouth && b.z < F.bar
      if (inMouth && s.phase === 'play') goal(s, out, 1 - team)
      else if (!inMouth) {
        b.x = line
        b.vx = -b.vx * 0.6
      }
    }
  }

  function goal(s, out, team) {
    const b = s.ball
    s.score[team] += 1
    s.phase = 'goal'
    s.phaseT = sec(4)
    s.kick = 1 - team
    const by = b.last >= 0 ? s.cats[b.last] : null
    emit(s, out, { k: 'goal', team, a: by ? by.i : -1, own: Boolean(by && by.team !== team), score: [s.score[0], s.score[1]] })
    s.fires = []
    for (const c of s.cats) Object.assign(c, { stun: 0, fight: 0, foe: -1, scared: 0, fire: 0, fireTo: -1, dash: 0 })
  }

  // ---- who goes for the ball ----
  // The cat of `team` (not the keeper) that should go for a loose ball:
  // the one a pass is meant for, or the nearest that's free to.
  function chaserOf(s, team) {
    const b = s.ball
    if (b.passTo >= 0 && teamOf(b.passTo) === team && !busy(s.cats[b.passTo]) && s.cats[b.passTo].scared === 0) return b.passTo
    const px = b.x + b.vx * 0.35, py = b.y + b.vy * 0.35
    let best = -1, bestD = Infinity
    for (const c of s.cats) {
      if (c.team !== team || isKeeper(c.i) || busy(c) || c.scared > 0 || c.fire > 0) continue
      const d = len(c.x - px, c.y - py)
      if (d < bestD) {
        bestD = d
        best = c.i
      }
    }
    return best
  }
  // The nearest free cat of the other team to `c`, and how far.
  function nearestFoe(s, c, ahead = false) {
    let best = null, bestD = Infinity
    for (const o of s.cats) {
      if (o.team === c.team || busy(o)) continue
      if (ahead && (o.x - c.x) * dirOf(c.team) < -20) continue
      const d = dist(o, c)
      if (d < bestD) {
        bestD = d
        best = o
      }
    }
    return { o: best, d: bestD }
  }
  // Where `c` should be when it's not going for the ball.
  function home(s, c, attacking) {
    const b = s.ball, F = FIELD
    const [bx, by] = FORM[c.slot]
    const ballFrac = c.team === 0 ? (b.x - F.x0) / LEN : (F.x1 - b.x) / LEN
    let fx = bx + (attacking ? 0.24 : -0.03) + (ballFrac - 0.45) * 0.38
    let fy = by + ((b.y - F.y0) / DEPTH - 0.5) * 0.32
    if (isKeeper(c.i)) fx = 0.02
    fx = clamp(fx, 0.04, 0.9)
    fy = clamp(fy, 0.08, 0.92)
    return spot(c.team, fx, fy)
  }

  // ---- passing and shooting ----
  // The best teammate for `c` to pass to, or null: one that's open (nobody
  // of the other team near the line), better if it's further forward.
  function bestPass(s, c, { aheadOnly = false, backOnly = false } = {}) {
    let best = null, bestScore = -Infinity
    const dir = dirOf(c.team)
    for (const t of s.cats) {
      if (t.team !== c.team || t === c || busy(t) || t.scared > 0) continue
      const fwd = (t.x - c.x) * dir
      if (aheadOnly && fwd < 60) continue
      if (backOnly && fwd > -40) continue
      const d = dist(t, c)
      if (d < 120 || d > 1300) continue
      let open = 400
      for (const o of s.cats) if (o.team !== c.team) open = Math.min(open, segDist(o.x, o.y, c.x, c.y, t.x, t.y))
      if (open < 55) continue
      const score = fwd / LEN + (open / 400) * 1.2 - (isKeeper(t.i) ? 2 : 0) - (d > 900 ? 0.4 : 0)
      if (score > bestScore) {
        bestScore = score
        best = t
      }
    }
    return best
  }
  function pass(s, out, c, t, kind = 'pass') {
    const lead = 0.4
    const tx = t.x + t.vx * lead, ty = t.y + t.vy * lead
    const d = len(tx - c.x, ty - c.y)
    const lofted = d > 750 || (kind === 'pass' && rnd(s) < 0.2)
    const speed = lofted ? rollFor(s, d, 120) * 0.62 : rollFor(s, d)
    kick(s, out, c, tx, ty, Math.min(speed, 1500), lofted ? Math.min(720, 260 + d * 0.32) : 0, kind, t.i)
  }
  function shoot(s, out, c) {
    const F = FIELD
    const ty = F.mid + (rnd(s) * 2 - 1) * F.mouth * 1.7
    const tx = goalX(c.team) + dirOf(c.team) * 40
    const speed = (1150 + rnd(s) * 380) * MAPS[s.map].speed
    const loft = rnd(s) < 0.4 ? 200 + rnd(s) * 480 : 0
    kick(s, out, c, tx, ty, speed, loft, 'shot')
  }

  // ---- what each cat does, each tick ----
  // The cat with the ball.
  function carry(s, out, c) {
    const F = FIELD, dir = dirOf(c.team)
    if (isKeeper(c.i)) {
      // A keeper holds it a moment, then passes it out (or kicks it long).
      c.hold += 1
      const t = c.hold > sec(0.9) ? bestPass(s, c) : null
      if (t) return pass(s, out, c, t, 'throw')
      if (c.hold > sec(2)) return kick(s, out, c, FIELD.cx, F.y0 + rnd(s) * DEPTH, 1300, 520, 'clear')
      return move(s, c, ownX(c.team) + dir * 60, F.mid, RUN * 0.5)
    }
    s.held += 1
    const gx = goalX(c.team), dGoal = len(gx - c.x, F.mid - c.y)
    const wide = Math.abs(c.y - F.mid)
    if (dGoal < 720 && (wide < 400 || dGoal < 480)) {
      const chance = dGoal < 420 ? 0.06 : 0.012
      if (rnd(s) < chance) return shoot(s, out, c)
    }
    const near = nearestFoe(s, c)
    if (near.d < 135) {
      if (rnd(s) < 0.16) {
        const t = bestPass(s, c)
        if (t) return pass(s, out, c, t)
      }
      // A back-heel: kicked backwards to a teammate behind.
      if (near.o && (near.o.x - c.x) * dir > 0 && rnd(s) < 0.07) {
        const t = bestPass(s, c, { backOnly: true })
        if (t) return pass(s, out, c, t, 'backheel')
      }
    } else if (rnd(s) < 0.012) {
      const t = bestPass(s, c, { aheadOnly: true })
      if (t) return pass(s, out, c, t)
    }
    // Held too long: get rid of it.
    if (s.held > sec(4.5)) {
      const t = bestPass(s, c)
      if (t) return pass(s, out, c, t)
      return shoot(s, out, c)
    }
    // Dribble at the goal, round whoever's in the way.
    let ty = F.mid
    const block = nearestFoe(s, c, true)
    if (block.o && block.d < 230) ty = block.o.y + (c.y <= block.o.y ? -1 : 1) * 190
    if (c.y < F.y0 + 60) ty = Math.max(ty, c.y + 80)
    if (c.y > F.y1 - 60) ty = Math.min(ty, c.y - 80)
    move(s, c, gx, ty, CARRY)
  }

  function keeper(s, out, c) {
    const b = s.ball, F = FIELD, dir = dirOf(c.team), line = ownX(c.team)
    const fromGoal = Math.abs(b.x - line)
    // A loose ball near their goal: theirs to get.
    if (b.owner < 0 && fromGoal < 330 && Math.abs(b.y - F.mid) < 330 && b.z < 60) {
      const mine = chaserOf(s, c.team)
      const d = dist(c, b)
      if (mine < 0 || d < dist(s.cats[mine], b) + 40) return move(s, c, b.x, b.y, RUN)
    }
    // Someone running at goal with it: out to meet them, to close the angle.
    const holder = b.owner >= 0 ? s.cats[b.owner] : null
    if (holder && holder.team !== c.team && Math.abs(holder.x - line) < 320 && Math.abs(holder.y - F.mid) < 300) {
      const tx = line + (holder.x - line) * 0.45, ty = F.mid + (holder.y - F.mid) * 0.6
      return move(s, c, tx, ty, RUN)
    }
    // On the line, across from the ball; a little way out while it's far off.
    const out_ = clamp((fromGoal - 250) * 0.08, 0, 95)
    const ty = clamp(b.y, F.mid - F.mouth + 10, F.mid + F.mouth - 10)
    move(s, c, line + dir * (38 + out_), ty, RUN * 0.9)
  }

  function think(s, out, c, chasers) {
    const b = s.ball
    if (b.owner === c.i) return carry(s, out, c)
    if (isKeeper(c.i)) return keeper(s, out, c)
    const holder = b.owner >= 0 ? s.cats[b.owner] : null
    if (!holder) {
      if (chasers[c.team] === c.i) {
        const tx = b.x + b.vx * 0.3, ty = b.y + b.vy * 0.3
        const d = len(tx - c.x, ty - c.y)
        if (c.dashCd === 0 && d > 200 && d < 700 && rnd(s) < 0.08) startDash(s, out, c)
        return move(s, c, tx, ty, c.dash > 0 ? DASH : RUN)
      }
      const p = home(s, c, b.last >= 0 && teamOf(b.last) === c.team)
      return move(s, c, p.x, p.y, RUN * 0.8)
    }
    if (holder.team === c.team) {
      const p = home(s, c, true)
      return move(s, c, p.x, p.y, RUN * 0.85)
    }
    // The other team has it: the nearest goes in for it, the rest drop back.
    if (chasers[c.team] === c.i) {
      const d = dist(c, holder)
      if (d < 62 && c.tackleCd === 0 && !isKeeper(holder.i)) return tackle(s, out, c, holder)
      if (c.dashCd === 0 && d > 160 && d < 420 && rnd(s) < 0.05) startDash(s, out, c)
      return move(s, c, holder.x + holder.vx * 0.2, holder.y + holder.vy * 0.2, c.dash > 0 ? DASH : RUN)
    }
    const p = home(s, c, false)
    move(s, c, p.x, p.y, RUN * 0.8)
  }

  function startDash(s, out, c) {
    c.dash = sec(0.55)
    c.dashCd = sec(6)
    emit(s, out, { k: 'dash', a: c.i })
  }

  // A tackle: the ball stolen, or a stumble.
  function tackle(s, out, c, holder) {
    c.tackleCd = sec(1.6)
    if (rnd(s) < (c.dash > 0 ? 0.55 : 0.38)) {
      own(s, c)
      holder.stumble = sec(0.6)
      emit(s, out, { k: 'steal', a: c.i, b: holder.i })
    } else {
      c.stumble = sec(0.5)
      emit(s, out, { k: 'miss', a: c.i, b: holder.i })
    }
  }

  // Steers `c` towards (tx, ty) at up to `speed`: no instant turns, a little
  // room from the others, and never across fire.
  function move(s, c, tx, ty, speed) {
    const F = FIELD, M = MAPS[s.map]
    const v = speed * M.speed
    let wx = 0, wy = 0
    const dx = tx - c.x, dy = ty - c.y, d = len(dx, dy)
    if (d > 4) {
      const want = Math.min(v, d * TICK_HZ * 0.6)
      wx = (dx / d) * want
      wy = (dy / d) * want
    }
    c.vx += (wx - c.vx) * 0.35
    c.vy += (wy - c.vy) * 0.35
    for (const o of s.cats) {
      if (o === c) continue
      const ox = c.x - o.x, oy = c.y - o.y, od = len(ox, oy)
      if (od > 0 && od < 44) {
        c.vx += (ox / od) * (44 - od) * 3
        c.vy += (oy / od) * (44 - od) * 3
      }
    }
    go(s, c)
  }
  // Takes the step `c`'s velocity says, unless fire is in the way: then
  // along the fire, or not at all.
  function go(s, c, through = false) {
    const F = FIELD
    const keeperRoom = isKeeper(c.i) ? 8 : 20
    let nx = clamp(c.x + c.vx * DT, F.x0 + keeperRoom, F.x1 - keeperRoom)
    let ny = clamp(c.y + c.vy * DT, F.y0 + 8, F.y1 - 6)
    if (!through) {
      for (const f of s.fires) {
        if (f.by === c.i || !crosses(c.x, c.y, nx, ny, f.x0, f.y0, f.x1, f.y1)) continue
        // Along the fire instead.
        const ux = f.x1 - f.x0, uy = f.y1 - f.y0, ul = len(ux, uy) || 1
        const along = (c.vx * ux + c.vy * uy) / ul
        c.vx = (ux / ul) * along
        c.vy = (uy / ul) * along
        nx = clamp(c.x + c.vx * DT, F.x0 + keeperRoom, F.x1 - keeperRoom)
        ny = clamp(c.y + c.vy * DT, F.y0 + 8, F.y1 - 6)
        if (s.fires.some((g) => g.by !== c.i && crosses(c.x, c.y, nx, ny, g.x0, g.y0, g.x1, g.y1))) {
          c.vx = c.vy = 0
          return
        }
      }
    }
    c.x = nx
    c.y = ny
    if (Math.abs(c.vx) > 15) c.face = c.vx > 0 ? 1 : -1
  }

  // ---- spells ----
  // Casts `c`'s spell if now's a good time. True if that was its whole tick.
  function cast(s, out, c, chasers) {
    const b = s.ball, sp = SPELLS[c.style]
    const holder = b.owner >= 0 ? s.cats[b.owner] : null
    const theirs = holder && holder.team !== c.team ? holder : null
    if (c.style === 'scifi') {
      let foes = 0, mates = 0
      for (const o of s.cats) if (o !== c && !busy(o) && dist(o, c) < sp.radius) o.team === c.team ? mates++ : foes++
      if (foes === 0 || foes < mates || (foes === 1 && !(theirs && dist(theirs, c) < sp.radius))) return false
      const hit = []
      for (const o of s.cats) {
        if (o === c || dist(o, c) >= sp.radius) continue
        o.stun = Math.max(o.stun, sp.stun)
        o.dash = 0
        o.fire = 0
        hit.push(o.i)
        if (b.owner === o.i) loose(s, out, 160)
      }
      c.spellCd = SPELLS.cooldown
      emit(s, out, { k: 'bolt', a: c.i, x: c.x, y: c.y, r: sp.radius, hit })
      return false
    }
    if (c.style === 'cute') {
      let target = theirs && dist(theirs, c) < sp.range && theirs.charm === 0 ? theirs : null
      if (!target && !holder) {
        const foe = chasers[1 - c.team] >= 0 ? s.cats[chasers[1 - c.team]] : null
        if (foe && foe.charm === 0 && dist(foe, c) < 320 && dist(foe, b) < 220) target = foe
      }
      if (!target) return false
      target.charm = sp.lasts
      c.spellCd = SPELLS.cooldown
      emit(s, out, { k: 'charm', a: c.i, b: target.i })
      return false
    }
    if (c.style === 'punk') {
      if (!theirs || isKeeper(c.i) && Math.abs(theirs.x - ownX(c.team)) > 600) return false
      const d = dist(theirs, c)
      if (d > sp.range || d < 90) return false
      c.fire = sp.lasts
      c.fireTo = theirs.i
      c.spellCd = SPELLS.cooldown
      emit(s, out, { k: 'fire', a: c.i, b: theirs.i, x: c.x, y: c.y })
      return true
    }
    if (c.style === 'gothic') {
      if (isKeeper(c.i)) return false
      let tx = null, ty = null
      if (b.owner === c.i) {
        const block = nearestFoe(s, c, true)
        if (block.o && block.d < 170) {
          tx = goalX(c.team)
          ty = FIELD.mid
        }
      } else if (!holder && chasers[c.team] === c.i && dist(c, b) > 560) {
        tx = b.x
        ty = b.y
      } else if (theirs && chasers[c.team] === c.i && dist(c, theirs) > 520) {
        tx = theirs.x
        ty = theirs.y
      }
      if (tx === null) return false
      const dx = tx - c.x, dy = ty - c.y, d = len(dx, dy) || 1
      const jump = Math.min(sp.jump, Math.max(0, d - 70))
      if (jump < 150) return false
      const x0 = c.x, y0 = c.y
      c.x = clamp(c.x + (dx / d) * jump, FIELD.x0 + 40, FIELD.x1 - 40)
      c.y = clamp(c.y + (dy / d) * jump, FIELD.y0 + 10, FIELD.y1 - 10)
      c.vx = (dx / d) * RUN * 0.5
      c.vy = (dy / d) * RUN * 0.5
      if (Math.abs(dx) > 10) c.face = dx > 0 ? 1 : -1
      for (const o of s.cats) {
        if (o === c) continue
        const d0 = len(o.x - x0, o.y - y0), d1 = dist(o, c)
        if (Math.min(d0, d1) >= sp.scare) continue
        const near0 = d0 <= d1
        o.scared = sp.scared
        o.sx = near0 ? x0 : c.x
        o.sy = near0 ? y0 : c.y
        o.dash = 0
        if (b.owner === o.i) loose(s, out, 120)
      }
      c.spellCd = SPELLS.cooldown
      emit(s, out, { k: 'portal', a: c.i, x0, y0, x1: c.x, y1: c.y })
      return true
    }
    if (c.style === 'cozy') {
      let target = null
      if (theirs && dist(theirs, c) < sp.range && !isKeeper(theirs.i)) target = theirs
      else {
        const near = nearestFoe(s, c)
        if (near.o && near.d < sp.range * 0.8 && near.o.fight === 0 && chasers[1 - c.team] === near.o.i) target = near.o
      }
      if (!target || target.fight > 0) return false
      c.fight = target.fight = sp.fight
      c.foe = target.i
      target.foe = c.i
      c.vx = c.vy = target.vx = target.vy = 0
      if (b.owner === c.i || b.owner === target.i) loose(s, out, 220)
      c.spellCd = SPELLS.cooldown
      emit(s, out, { k: 'fight', a: c.i, b: target.i })
      return true
    }
    return false
  }

  // The punk cat's fire dash, a tick of it.
  function fireDash(s, out, c) {
    const sp = SPELLS.punk, b = s.ball
    const t = s.cats[c.fireTo]
    const tx = t ? t.x : b.x, ty = t ? t.y : b.y
    const dx = tx - c.x, dy = ty - c.y, d = len(dx, dy) || 1
    const v = sp.speed * MAPS[s.map].speed
    c.vx = (dx / d) * v
    c.vy = (dy / d) * v
    const x0 = c.x, y0 = c.y
    // Another cat's fire stops the dash: nobody gets through fire.
    const nx = clamp(c.x + c.vx * DT, FIELD.x0 + 20, FIELD.x1 - 20), ny = clamp(c.y + c.vy * DT, FIELD.y0 + 8, FIELD.y1 - 6)
    if (s.fires.some((f) => f.by !== c.i && crosses(x0, y0, nx, ny, f.x0, f.y0, f.x1, f.y1))) {
      c.fire = 0
      c.fireTo = -1
      c.vx = c.vy = 0
      return
    }
    go(s, c, true)
    s.fires.push({ x0, y0, x1: c.x, y1: c.y, t: sp.fire, by: c.i })
    c.fire -= 1
    for (const o of s.cats) {
      if (o === c || o.stun > 0 || segDist(o.x, o.y, x0, y0, c.x, c.y) >= sp.hit) continue
      o.stun = sp.stun
      o.dash = 0
      o.fire = 0
      if (o.fight > 0) {
        o.fight = 0
        if (o.foe >= 0) s.cats[o.foe].fight = 0
      }
      emit(s, out, { k: 'burn', a: c.i, b: o.i })
      if (b.owner === o.i) {
        own(s, c)
        emit(s, out, { k: 'steal', a: c.i, b: o.i, fire: true })
      }
      if (o.i === c.fireTo) c.fire = 0
    }
    if (c.fire <= 0) {
      c.fire = 0
      c.fireTo = -1
      c.vx *= 0.3
      c.vy *= 0.3
    }
  }

  // A scared cat runs away from the portal.
  function flee(s, c) {
    const dx = c.x - c.sx, dy = c.y - c.sy, d = len(dx, dy) || 1
    const v = SCARED * MAPS[s.map].speed
    c.vx += ((dx / d) * v - c.vx) * 0.5
    c.vy += ((dy / d) * v - c.vy) * 0.5
    go(s, c)
  }

  // The keepers, as the ball moves: a shot coming at their goal, anywhere
  // along its path this tick (a fast shot moves 70 px a tick), within a
  // dive, before it can cross the line. True if one stopped it or took it.
  function keepers(s, out) {
    const b = s.ball
    if (s.phase !== 'play') return false
    const speed = len(b.vx, b.vy)
    const from = b.last >= 0 ? s.cats[b.last] : null
    for (const k of [s.cats[0], s.cats[5]]) {
      if (busy(k) || k.scared > 0 || b.ghost === k.i || b.z > 160) continue
      const atGoal = (ownX(k.team) - b.px) * b.vx > 0 && speed > 340
      const reach = segDist(k.x, k.y, b.px, b.py, b.x, b.y)
      if (atGoal && from && from.team !== k.team && reach < 135) {
        // Half the time it goes straight through them, like a ghost.
        if (rnd(s) < 0.5) {
          b.ghost = k.i
          emit(s, out, { k: 'phase', a: k.i })
          continue
        }
        b.x = b.px
        b.y = b.py
        if (rnd(s) < 0.5) {
          own(s, k)
          emit(s, out, { k: 'save', a: k.i, caught: true })
        } else {
          b.vx = -b.vx * 0.45
          b.vy = b.vy * 0.4 + (rnd(s) * 2 - 1) * 380
          b.vz = 260
          b.ghost = k.i
          b.last = k.i
          b.passTo = -1
          b.shot = false
          emit(s, out, { k: 'save', a: k.i, caught: false })
        }
        return true
      }
      if (speed < 520 && b.z < 50 && reach < REACH + 10 && Math.abs(b.x - ownX(k.team)) < 400) {
        own(s, k)
        return true
      }
    }
    return false
  }

  // ---- the ball reaching a cat ----
  function touches(s, out) {
    const b = s.ball
    if (b.owner >= 0 || s.phase !== 'play') return
    const speed = len(b.vx, b.vy)
    const from = b.last >= 0 ? s.cats[b.last] : null
    // Then everyone else, nearest first.
    const near = []
    for (const c of s.cats) {
      if (isKeeper(c.i) || busy(c) || c.scared > 0 || c.kickCd > 0 || c.jump > 0 || c.fire > 0) continue
      const d = dist(c, b)
      if (d < REACH + 4 && b.z < 46) near.push([d, c])
    }
    near.sort((p, q) => p[0] - q[0] || p[1].i - q[1].i)
    for (const [, c] of near) {
      if (speed > 430 && from) {
        // A teammate's pass meant for someone else: a dummy, over it.
        if (from.team === c.team && b.passTo !== c.i) {
          c.jump = sec(0.6)
          emit(s, out, { k: 'jump', a: c.i })
          continue
        }
        // The other team's ball flying at them: sometimes they jump out of its way.
        if (from.team !== c.team && rnd(s) < 0.35) {
          c.jump = sec(0.6)
          emit(s, out, { k: 'jump', a: c.i, dodge: true })
          continue
        }
      }
      const stolen = from && from.team !== c.team && b.passTo >= 0
      own(s, c)
      if (stolen) emit(s, out, { k: 'intercept', a: c.i })
      return
    }
  }

  // ---- one tick ----
  function step(s) {
    const out = []
    if (s.phase === 'over') return out
    s.tick += 1
    for (const f of s.fires) f.t -= 1
    s.fires = s.fires.filter((f) => f.t > 0)
    for (const c of s.cats) {
      for (const k of ['stun', 'fight', 'scared', 'charm', 'jump', 'dash', 'dashCd', 'tackleCd', 'kickCd', 'stumble', 'spellCd']) if (c[k] > 0) c[k] -= 1
      if (c.fight === 0) c.foe = -1
    }
    if (s.phase === 'goal' || s.phase === 'kickoff') {
      s.phaseT -= 1
      const late = s.phase === 'kickoff' || s.phaseT < sec(1.6)
      if (late && !s.lined) {
        lineUp(s, false)
        s.lined = true
      }
      for (const c of s.cats) {
        if (late) move(s, c, c.hx, c.hy, RUN)
        else {
          c.vx *= 0.7
          c.vy *= 0.7
          go(s, c)
        }
      }
      ballStep(s, out)
      if (s.phaseT <= 0) {
        if (s.phase === 'goal' && s.tick >= MATCH_TICKS) return end(s, out)
        if (s.phase === 'goal') {
          s.phase = 'kickoff'
          s.phaseT = sec(1)
        } else {
          lineUp(s, true)
          s.phase = 'play'
          s.lined = false
          const kicker = s.cats[s.kick * 5 + 3]
          own(s, kicker)
          emit(s, out, { k: 'whistle', kickoff: s.kick })
        }
      }
    } else {
      // In turn, starting with a different cat each tick, so neither team is always first.
      const chasers = [chaserOf(s, 0), chaserOf(s, 1)]
      for (let n = 0; n < 10; n++) {
        const c = s.cats[(s.tick + n) % 10]
        if (busy(c)) {
          c.vx = c.vy = 0
          continue
        }
        if (c.fire > 0) {
          fireDash(s, out, c)
          continue
        }
        if (c.scared > 0) {
          flee(s, c)
          continue
        }
        if (c.style && c.spellCd === 0 && cast(s, out, c, chasers)) continue
        think(s, out, c, chasers)
      }
      ballStep(s, out)
      touches(s, out)
      if (s.tick >= MATCH_TICKS && s.phase === 'play') end(s, out)
    }
    // What happened, kept for 6 s for the pages.
    const keep = s.tick - sec(6)
    if (s.fx.length && s.fx[0].t < keep) s.fx = s.fx.filter((e) => e.t >= keep)
    return out
  }

  function end(s, out) {
    s.phase = 'over'
    s.ball.owner = -1
    for (const c of s.cats) c.vx = c.vy = 0
    emit(s, out, { k: 'whistle', end: true, score: [s.score[0], s.score[1]] })
    return out
  }

  // Plays `ticks` ticks (or to the end): every event that happened.
  function play(s, ticks) {
    const all = []
    for (let i = 0; i < ticks && s.phase !== 'over'; i++) all.push(...step(s))
    return all
  }

  return { TICK_HZ, TICK_MS, MATCH_TICKS, FIELD, MAPS, SPELLS, newMatch, step, play, teamOf, isKeeper, sec }
})
