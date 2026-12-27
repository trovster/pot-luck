import type { Spot } from './sim/Table.ts'

interface Does {
  /** A finger moved from here to here, in so many seconds. The mouse is just somewhere. */
  turn: (from: Spot, to: Spot, dt: number) => void; point: (at: Spot) => void
  /** Whether there was a white here to pick up, and then where to. */
  grab: (at: Spot) => boolean; carry: (at: Spot) => void; drop: () => void
  /** The mouse was pressed here, and is now here. Or the meter is this far down, from 0 to 1. */
  draw: (from: Spot, to: Spot) => void; meter: (power: number) => void
  shoot: () => void; cancel: () => void; hint: () => void; pause: () => void; mute: () => void; touched: () => void
}
const MOVES: Record<string, [number, number]> = { KeyA: [-1, 0], KeyD: [1, 0], KeyW: [0, 1], KeyS: [0, -1] }

/** Fingers, the mouse and the keyboard. Places are in pixels on the screen. */
export class Input {
  private held = new Set<string>()
  private finger?: { id: number; at: Spot; from: Spot; t: number; does: 'turn' | 'carry' | 'draw' | 'meter' }
  private controller = new AbortController()

  constructor(surface: HTMLElement, meter: HTMLElement, on: Does) {
    const { signal } = this.controller, down = (e: PointerEvent) => { const r = meter.getBoundingClientRect(); return (e.clientY - r.top - 34) / (r.height - 60) }
    surface.addEventListener('pointerdown', e => {
      const mouse = e.pointerType === 'mouse', at = { x: e.clientX, y: e.clientY }, target = e.target as Element
      if (!mouse) on.touched()
      if (this.finger || e.button || target.closest('button')) return
      // On an iPhone or iPad, the switch from Haptics is on top of the meter, so the target isn't enough.
      const does = document.elementsFromPoint(at.x, at.y).includes(meter) ? 'meter' : on.grab(at) ? 'carry' : mouse ? 'draw' : 'turn'
      // The meter starts from wherever it's pressed, near the top.
      this.finger = { id: e.pointerId, at, from: does === 'meter' ? { x: 0, y: Math.min(down(e), 0.12) - down(e) } : at, t: e.timeStamp, does }
      if (does === 'draw') on.point(at)
    }, { signal })
    addEventListener('pointermove', e => {
      const f = this.finger, at = { x: e.clientX, y: e.clientY }
      if (!f) { if (e.pointerType === 'mouse') on.point(at); return }
      if (f.id !== e.pointerId) return
      if (f.does === 'turn') on.turn(f.at, at, Math.max(1, e.timeStamp - f.t) / 1000); else if (f.does === 'carry') on.carry(at); else if (f.does === 'draw') on.draw(f.from, at); else on.meter(down(e) + f.from.y)
      f.at = at; f.t = e.timeStamp
    }, { signal })
    const up = (e: PointerEvent) => { const f = this.finger; if (f?.id !== e.pointerId) return; this.finger = undefined; if (f.does === 'carry') on.drop(); else if (f.does !== 'turn') { if (e.type === 'pointerup') on.shoot(); else on.cancel() } }
    addEventListener('pointerup', up, { signal }); addEventListener('pointercancel', up, { signal })
    addEventListener('keydown', e => {
      if (e.metaKey || e.ctrlKey || e.altKey) return
      const button = (e.target as Element).closest?.('button, input'), { code } = e
      if (code === 'Escape' && (this.power || this.finger)) { this.clear(); on.cancel() }
      else if (code === 'KeyP' || code === 'Escape') { if (!e.repeat) on.pause() } else if (code === 'KeyM') { if (!e.repeat) on.mute() } else if (code === 'KeyH') { if (!e.repeat) on.hint() }
      else if (code === 'Space' && !button || code === 'ArrowLeft' || code === 'ArrowRight' || code.startsWith('Shift') || MOVES[code]) this.held.add(code)
    }, { signal })
    addEventListener('keyup', e => { const was = this.power; this.held.delete(e.code); if (was && !this.power) on.shoot() }, { signal })
    addEventListener('contextmenu', e => e.preventDefault(), { signal })
  }
  /** Which way the arrows turn the cue: 1 is to the right. */
  get turning() { return Number(this.held.has('ArrowRight')) - Number(this.held.has('ArrowLeft')) }
  get finely() { return this.held.has('ShiftLeft') || this.held.has('ShiftRight') }
  /** Whether space is held. */
  get power() { return this.held.has('Space') }
  /** Which way the letters push the white, on the screen. */
  get push() { let x = 0, y = 0; for (const k of this.held) { x += MOVES[k]?.[0] ?? 0; y += MOVES[k]?.[1] ?? 0 } return { x, y } }
  clear() { this.held.clear(); this.finger = undefined }
  dispose() { this.controller.abort() }
}
