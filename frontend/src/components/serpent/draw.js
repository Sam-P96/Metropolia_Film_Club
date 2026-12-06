import { C, H, SHIELD_TICKS, TICK_HZ, W, WAKE_TICKS, boosted, moveSpeed, segPos } from '../../../../shared/serpent/engine.js'

// Draws a Wormhole Serpent run (shared/serpent/engine.js) on a canvas: a
// starfield, the wormhole rims at the edges, the orbs, the serpent, and the
// bursts and floating words its cues bring. Free to use anything (Math.random,
// the frame time): nothing here changes the run.

const COL = { y: '#ffd23f', w: '#f4f1ff', r: '#ff3b4e', p: '#ff8fcf', b: '#4cc9ff' }
// The shield's last this-many steps: the head blinks to warn it's ending.
const BLINK_TICKS = 90

// A pre-rendered glowing orb.
function sprite(color, r, glow) {
  const size = Math.ceil(r + glow) * 2
  const c = document.createElement('canvas')
  c.width = c.height = size * 2
  const g = c.getContext('2d')
  g.scale(2, 2)
  const m = size / 2
  const gr = g.createRadialGradient(m, m, 0, m, m, m)
  gr.addColorStop(0, '#ffffff')
  gr.addColorStop((r / m) * 0.45, color)
  gr.addColorStop((r / m) * 0.95, color)
  gr.addColorStop(r / m, color + '77')
  gr.addColorStop(1, color + '00')
  g.fillStyle = gr
  g.fillRect(0, 0, size, size)
  c.size = size
  return c
}

// The night sky behind the field, drawn once.
function starfield() {
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const g = c.getContext('2d')
  const bg = g.createRadialGradient(W / 2, H / 2, 40, W / 2, H / 2, W * 0.7)
  bg.addColorStop(0, '#120a2e')
  bg.addColorStop(1, '#06041a')
  g.fillStyle = bg
  g.fillRect(0, 0, W, H)
  for (let i = 0; i < 160; i++) {
    g.globalAlpha = 0.2 + Math.random() * 0.6
    g.fillStyle = Math.random() < 0.15 ? '#9fe8ff' : '#ffffff'
    const s = Math.random() < 0.1 ? 2 : 1
    g.fillRect(Math.random() * W, Math.random() * H, s, s)
  }
  g.globalAlpha = 1
  g.strokeStyle = '#ffffff08'
  g.lineWidth = 1
  g.beginPath()
  for (let x = 40; x < W; x += 40) {
    g.moveTo(x, 0)
    g.lineTo(x, H)
  }
  for (let y = 40; y < H; y += 40) {
    g.moveTo(0, y)
    g.lineTo(W, y)
  }
  g.stroke()
  return c
}

// Runs fn at (x, y), and at its mirror over any edge the shape overlaps.
function wrapped(x, y, r, fn) {
  const xs = [x]
  const ys = [y]
  if (x < r) xs.push(x + W)
  else if (x > W - r) xs.push(x - W)
  if (y < r) ys.push(y + H)
  else if (y > H - r) ys.push(y - H)
  for (const xx of xs) for (const yy of ys) fn(xx, yy)
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d')
  const SP = { y: sprite(COL.y, C.orbR, 11), w: sprite(COL.w, C.segR, 6), r: sprite(COL.r, C.orbR, 12), b: sprite(COL.b, C.blueR, 14) }
  const sky = starfield()
  let parts = []
  let texts = []
  let rings = []
  let shake = 0
  // Seconds of rainbow tail left after the rainbowserpent cheat.
  let rainbowT = 0
  let scale = 1

  const fit = () => {
    const d = window.devicePixelRatio || 1
    const w = Math.max(1, Math.round(canvas.clientWidth * d))
    const h = Math.max(1, Math.round(canvas.clientHeight * d))
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w
      canvas.height = h
    }
    scale = canvas.width / W
  }

  const put = (sp, x, y, k = 1, wrap = true) => {
    const s = sp.size * k
    const at = (xx, yy) => ctx.drawImage(sp, xx - s / 2, yy - s / 2, s, s)
    if (wrap) wrapped(x, y, s / 2, at)
    else at(x, y)
  }

  const burst = (x, y, col, n) => {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2
      const v = 40 + Math.random() * 140
      parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 1, col })
    }
  }
  const say = (x, y, s, col, size = 18) => texts.push({ x, y, s, col, size, life: 1 })

  // What the run just did, as bursts and words.
  function addCues(cues) {
    for (const cue of cues) {
      switch (cue.type) {
        case 'eat':
          burst(cue.x, cue.y, COL.y, 10)
          say(cue.x, cue.y - 14, `${cue.length}`, COL.y)
          break
        case 'blueSpawn':
          rings.push({ x: cue.x, y: cue.y, life: 1, col: COL.b })
          break
        case 'shield':
          burst(cue.x, cue.y, COL.b, 22)
          rings.push({ x: cue.x, y: cue.y, life: 1, col: COL.b, big: true })
          say(cue.x, cue.y - 18, 'SHIELD 3s', COL.b, 20)
          break
        case 'wake':
          say(cue.x, cue.y - 18, '!', COL.r, 22)
          break
        case 'boom':
          burst(cue.ax, cue.ay, COL.r, 18)
          burst(cue.bx, cue.by, COL.r, 18)
          burst(cue.x, cue.y, COL.y, 10)
          say(cue.x, cue.y - 16, 'BOOM', COL.y)
          shake = 0.3
          break
        case 'zap':
          burst(cue.x, cue.y, COL.b, 16)
          burst(cue.x, cue.y, COL.r, 8)
          rings.push({ x: cue.x, y: cue.y, life: 1, col: COL.b })
          say(cue.x, cue.y - 14, 'ZAP', COL.b)
          break
        case 'bite':
          burst(cue.x, cue.y, COL.w, 14)
          burst(cue.rx, cue.ry, COL.r, 18)
          say(cue.x, cue.y - 14, '-1', COL.r)
          shake = 0.25
          break
        case 'rainbow':
          for (const [i, o] of cue.orbs.entries()) {
            burst(o.x, o.y, `hsl(${(i * 47) % 360} 100% 65%)`, 14)
            burst(o.x, o.y, `hsl(${(i * 47 + 180) % 360} 100% 70%)`, 8)
            rings.push({ x: o.x, y: o.y, life: 1, col: `hsl(${(i * 47) % 360} 100% 65%)` })
          }
          texts.push({ x: W / 2, y: H / 2, s: 'RAINBOW SERPENT!', col: 'rainbow', size: 34, life: 1.6 })
          rainbowT = 2.5
          shake = 0.3
          break
        case 'over':
          burst(cue.x, cue.y, COL.p, 26)
          shake = 0.35
          break
        default:
      }
    }
  }

  // The wormhole rims: a cyan and violet glow at every edge, rippling.
  function rims(now) {
    const pulse = 0.55 + 0.25 * Math.sin(now * 2.2)
    const edge = (x0, y0, x1, y1) => {
      const g = ctx.createLinearGradient(x0, y0, x1, y1)
      g.addColorStop(0, `rgba(76,201,255,${0.32 * pulse})`)
      g.addColorStop(0.4, `rgba(123,92,255,${0.14 * pulse})`)
      g.addColorStop(1, 'rgba(123,92,255,0)')
      ctx.fillStyle = g
    }
    const d = 22
    edge(0, 0, d, 0)
    ctx.fillRect(0, 0, d, H)
    edge(W, 0, W - d, 0)
    ctx.fillRect(W - d, 0, d, H)
    edge(0, 0, 0, d)
    ctx.fillRect(0, 0, W, d)
    edge(0, H, 0, H - d)
    ctx.fillRect(0, H - d, W, d)
    // Little sparks drifting along the rims.
    ctx.fillStyle = '#9fe8ff'
    for (let i = 0; i < 12; i++) {
      const t = (now * 0.08 + i / 12) % 1
      ctx.globalAlpha = 0.5 * pulse
      const side = i % 4
      const along = side < 2 ? t * H : t * W
      if (side === 0) ctx.fillRect(2, along, 2, 2)
      else if (side === 1) ctx.fillRect(W - 4, H - along, 2, 2)
      else if (side === 2) ctx.fillRect(along, 2, 2, 2)
      else ctx.fillRect(W - along, H - 4, 2, 2)
    }
    ctx.globalAlpha = 1
  }

  // The arrow head: neko pink, or blue under a blue orb's shield (blinking
  // in its last moment).
  function head(s, now) {
    const shielded = s.shield > 0
    const blink = shielded && s.shield < BLINK_TICKS && Math.floor(s.shield / 8) % 2 === 0
    const col = shielded && !blink ? COL.b : COL.p
    const angle = [-Math.PI / 2, 0, Math.PI / 2, Math.PI][s.dir]
    wrapped(s.x, s.y, 22, (hx, hy) => {
      ctx.save()
      ctx.translate(hx, hy)
      if (shielded) {
        const k = s.shield / SHIELD_TICKS
        ctx.strokeStyle = COL.b
        ctx.globalAlpha = 0.35 + 0.35 * Math.abs(Math.sin(now * 8))
        ctx.lineWidth = 2
        ctx.beginPath()
        ctx.arc(0, 0, 17 + 2 * Math.sin(now * 10), -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * k)
        ctx.stroke()
        ctx.globalAlpha = 1
      }
      ctx.rotate(angle)
      // Holding the arrow it's going in: speed streaks streaming behind.
      if (boosted(s) && !s.over) {
        ctx.strokeStyle = '#9fe8ff'
        ctx.lineWidth = 2
        for (let i = 0; i < 3; i++) {
          const y = (i - 1) * 7
          const k = (now * 9 + i * 0.37) % 1
          ctx.globalAlpha = 0.55 * (1 - k)
          ctx.beginPath()
          ctx.moveTo(-12 - k * 10, y)
          ctx.lineTo(-30 - k * 22, y)
          ctx.stroke()
        }
        ctx.globalAlpha = 1
      }
      ctx.shadowColor = col
      ctx.shadowBlur = shielded ? 20 : 14
      ctx.fillStyle = col
      ctx.beginPath()
      ctx.moveTo(13, 0)
      ctx.lineTo(-9, -10)
      ctx.lineTo(-5, 0)
      ctx.lineTo(-9, 10)
      ctx.closePath()
      ctx.fill()
      ctx.shadowBlur = 0
      ctx.strokeStyle = '#fff'
      ctx.lineWidth = 1.5
      ctx.stroke()
      ctx.restore()
    })
  }

  function step(dt) {
    for (const p of parts) {
      p.x += p.vx * dt
      p.y += p.vy * dt
      p.vx *= 0.92
      p.vy *= 0.92
      p.life -= dt * 1.6
    }
    parts = parts.filter((p) => p.life > 0)
    for (const t of texts) {
      t.y -= 24 * dt
      t.life -= dt * 1.2
    }
    texts = texts.filter((t) => t.life > 0)
    for (const r of rings) r.life -= dt * 1.4
    rings = rings.filter((r) => r.life > 0)
    shake = Math.max(0, shake - dt)
    rainbowT = Math.max(0, rainbowT - dt)
  }

  // Draws `s` as it is; `dt` (seconds since the last frame) moves the
  // bursts. `hud`: the run's numbers along the top.
  function draw(s, dt, { hud = false } = {}) {
    fit()
    step(dt)
    const now = performance.now() / 1000
    ctx.setTransform(scale, 0, 0, scale, 0, 0)
    if (shake > 0) ctx.translate((Math.random() - 0.5) * 8 * shake, (Math.random() - 0.5) * 8 * shake)
    ctx.fillStyle = '#06041a'
    ctx.fillRect(-10, -10, W + 20, H + 20)
    ctx.drawImage(sky, 0, 0, W, H)

    if (s.reds.some((r) => r.state === 'chase')) {
      const g = ctx.createRadialGradient(W / 2, H / 2, H * 0.35, W / 2, H / 2, W * 0.65)
      g.addColorStop(0, '#ff3b4e00')
      g.addColorStop(1, `rgba(255,59,78,${0.12 + 0.05 * Math.sin(now * 5)})`)
      ctx.fillStyle = g
      ctx.fillRect(0, 0, W, H)
    }
    rims(now)

    s.yellows.forEach((y, i) => put(SP.y, y.x, y.y, 1 + 0.08 * Math.sin(now * 6 + i * 1.7)))
    for (const blue of s.blues) {
      const k = Math.min(1, (s.tick - (blue.born ?? 0)) / 30)
      ctx.strokeStyle = COL.b
      ctx.globalAlpha = 0.35 + 0.25 * Math.sin(now * 4)
      ctx.lineWidth = 1.5
      ctx.beginPath()
      ctx.arc(blue.x, blue.y, 14 + 3 * Math.sin(now * 4), 0, Math.PI * 2)
      ctx.stroke()
      ctx.globalAlpha = 1
      put(SP.b, blue.x, blue.y, k * (1.05 + 0.12 * Math.sin(now * 7)))
    }

    // A chaser's pull on the sleeping red orbs near it: a faint tether,
    // stronger the closer they are (shared/serpent/engine.js pullSleepers).
    ctx.strokeStyle = COL.r
    ctx.lineWidth = 1.5
    for (const r of s.reds) {
      if (r.state !== 'chase') continue
      for (const o of s.reds) {
        if (o.state !== 'idle') continue
        const d = Math.hypot(r.x - o.x, r.y - o.y)
        if (d >= C.pullR) continue
        ctx.globalAlpha = Math.min(1, (1 - d / C.pullR) * 1.6) * (0.6 + 0.2 * Math.sin(now * 12))
        ctx.setLineDash([4, 5])
        ctx.lineDashOffset = -now * 40
        ctx.beginPath()
        ctx.moveTo(o.x, o.y)
        ctx.lineTo(r.x, r.y)
        ctx.stroke()
      }
    }
    ctx.setLineDash([])
    ctx.globalAlpha = 1

    for (const r of s.reds) {
      if (r.state === 'chase') {
        r.trail.forEach((p, i) => {
          ctx.globalAlpha = (i / r.trail.length) * 0.35
          put(SP.r, p.x, p.y, 0.6, false)
        })
        ctx.globalAlpha = 1
        put(SP.r, r.x, r.y, 1.2, false)
      } else if (r.state === 'waking') {
        const k = 1 - r.t / WAKE_TICKS
        ctx.strokeStyle = COL.r
        ctx.lineWidth = 2
        ctx.globalAlpha = 0.4 + 0.6 * Math.abs(Math.sin(now * 14))
        ctx.beginPath()
        ctx.arc(r.x, r.y, 26 - k * 14, 0, Math.PI * 2)
        ctx.stroke()
        ctx.globalAlpha = 1
        put(SP.r, r.x, r.y, 1 + 0.2 * k, false)
      } else {
        const pop = Math.min(1, (s.tick - r.born) / 30)
        put(SP.r, r.x, r.y, pop * (1 + 0.05 * Math.sin(now * 3 + r.id)))
      }
    }

    for (let i = s.tail - 1; i >= 0; i--) {
      const q = segPos(s, i)
      put(SP.w, q.x, q.y)
      // After the rainbowserpent cheat: the tail cycles through the rainbow.
      if (rainbowT > 0) {
        ctx.globalAlpha = Math.min(1, rainbowT)
        ctx.fillStyle = `hsl(${(now * 360 + i * 30) % 360} 100% 62%)`
        wrapped(q.x, q.y, C.segR + 2, (xx, yy) => {
          ctx.beginPath()
          ctx.arc(xx, yy, C.segR + 1, 0, Math.PI * 2)
          ctx.fill()
        })
        ctx.globalAlpha = 1
      }
    }
    if (!s.over) head(s, now)

    for (const r of rings) {
      ctx.strokeStyle = r.col
      ctx.globalAlpha = Math.max(0, r.life) * 0.8
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.arc(r.x, r.y, (1 - r.life) * (r.big ? 60 : 30) + 6, 0, Math.PI * 2)
      ctx.stroke()
    }
    for (const p of parts) {
      ctx.globalAlpha = Math.max(0, p.life)
      ctx.fillStyle = p.col
      ctx.fillRect(p.x - 2, p.y - 2, 4, 4)
    }
    ctx.textAlign = 'center'
    for (const t of texts) {
      ctx.globalAlpha = Math.min(1, Math.max(0, t.life))
      ctx.font = `700 ${t.size}px ui-monospace, monospace`
      if (t.col === 'rainbow') {
        const g = ctx.createLinearGradient(t.x - 170, 0, t.x + 170, 0)
        for (let k = 0; k <= 6; k++) g.addColorStop(k / 6, `hsl(${(k * 60 + now * 200) % 360} 100% 65%)`)
        ctx.fillStyle = g
      } else ctx.fillStyle = t.col
      ctx.fillText(t.s, t.x, t.y)
    }
    ctx.globalAlpha = 1
    if (hud) drawHud(s)
  }

  // The run's numbers along the top: length, longest (what pays), speed,
  // and the shield's seconds left.
  function drawHud(s) {
    ctx.font = '700 15px ui-monospace, monospace'
    ctx.textAlign = 'left'
    ctx.fillStyle = '#06041acc'
    ctx.fillRect(8, 8, 330, 24)
    ctx.fillStyle = '#f4f1ff'
    ctx.fillText(`LENGTH ${s.tail}`, 16, 25)
    ctx.fillStyle = COL.y
    ctx.fillText(`LONGEST ${s.maxTail}`, 124, 25)
    ctx.fillStyle = boosted(s) ? '#9fe8ff' : '#c9bfff'
    ctx.fillText(`SPEED ${(moveSpeed(s) / C.base).toFixed(1)}×${boosted(s) ? ' ▲' : ''}`, 240, 25)
    if (s.shield > 0) {
      ctx.textAlign = 'right'
      ctx.fillStyle = '#06041acc'
      ctx.fillRect(W - 150, 8, 142, 24)
      ctx.fillStyle = COL.b
      ctx.fillText(`SHIELD ${(s.shield / TICK_HZ).toFixed(1)}s`, W - 16, 25)
    }
  }

  return { draw, addCues }
}
