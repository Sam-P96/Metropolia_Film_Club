import { useEffect, useRef } from 'react'
import { DT, applyInput, encodeInput, newRun, step } from '../../../../shared/serpent/engine.js'
import { createRenderer } from './draw'
import { playCues } from './feedback'

// The game's canvas and what's laid over it (the menu, "press any button",
// the result). `live` is a ref to the run being played ({ s, inputs,
// pending }) or null, for the menu's still scene; `running` says whether
// its clock is going (not before it begins, or while paused). The run moves
// in fixed steps (shared/serpent/engine.js DT), however fast the screen
// draws, and each input (a turn, an arrow held or let go) goes in on a
// step and is noted against it: those
// are what the server plays the run again from. The cues (orbs eaten,
// chasers waking…) become sounds (feedback.js) and bursts (draw.js).
//
// A swipe on the stage steers (`onSwipe`, with 0 to 3: up, right, down,
// left); a tap is `onTap` (to begin, or carry on after a pause). The game
// page doesn't scroll, so the stage takes every touch. `style`: its width
// and height; what's over it sizes its text to it (container units, cqw).
export default function SerpentStage({ live, running, onOver, onTap, onSwipe, style, children }) {
  const canvasRef = useRef(null)
  const runningRef = useRef(running)
  const onOverRef = useRef(onOver)
  useEffect(() => {
    runningRef.current = running
    onOverRef.current = onOver
  })

  useEffect(() => {
    const renderer = createRenderer(canvasRef.current)
    const still = newRun({ seed: Math.floor(Math.random() * 2 ** 31) })
    let frame = null
    let last = performance.now()
    let owed = 0
    const loop = (now) => {
      frame = requestAnimationFrame(loop)
      const dt = Math.min(0.1, (now - last) / 1000)
      last = now
      const run = live.current
      if (run && runningRef.current && !run.s.over) {
        owed += dt
        while (owed >= DT && !run.s.over) {
          for (const code of run.pending.splice(0)) if (applyInput(run.s, code)) run.inputs.push(encodeInput(run.s.tick, code))
          step(run.s)
          owed -= DT
        }
      } else owed = 0
      if (run && run.s.cues.length > 0) {
        playCues(run.s.cues)
        renderer.addCues(run.s.cues)
        run.s.cues.length = 0
      }
      if (run && run.s.over && !run.told) {
        run.told = true
        onOverRef.current?.(run)
      }
      renderer.draw(run ? run.s : still, dt, { hud: Boolean(run) })
    }
    frame = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(frame)
  }, [live])

  // A swipe (24 px or more) steers; anything shorter is a tap.
  const press = useRef(null)
  const onPointerDown = (event) => {
    press.current = { x: event.clientX, y: event.clientY }
  }
  const onPointerUp = (event) => {
    const from = press.current
    press.current = null
    if (!from) return
    const dx = event.clientX - from.x
    const dy = event.clientY - from.y
    // (The page only acts on a tap while nothing over the stage has buttons.)
    if (Math.hypot(dx, dy) < 24) return onTap?.()
    onSwipe?.(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 1 : 3) : dy > 0 ? 2 : 0)
  }

  return (
    <div
      onPointerDown={onPointerDown}
      onPointerUp={onPointerUp}
      onPointerCancel={() => (press.current = null)}
      style={style}
      className="@container relative shrink-0 touch-none overflow-hidden rounded-[18px] border border-[#7b5cff]/50 shadow-[0_10px_40px_rgba(0,0,0,0.5),0_0_50px_rgba(76,201,255,0.25)] select-none [-webkit-tap-highlight-color:transparent]"
    >
      <canvas ref={canvasRef} role="img" aria-label="Wormhole Serpent" className="block size-full" />
      {children}
    </div>
  )
}
