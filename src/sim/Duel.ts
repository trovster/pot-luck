import type { Kind, Shot, Side } from './Rules.ts'
import { GAMES } from './Rules.ts'
import { clamp } from './Noise.ts'
import { DEEP, END, HALF, RULES } from './Table.ts'
import type { Ball } from './Table.ts'

/**
 * Two people on two devices. Both play every shot, but browsers don't agree on the last few digits, and after a break that
 * matters. So whoever took the shot says where everything stopped, and both go by that.
 */
export interface Start { round: number; kind: Kind; cloth: string; crazy: boolean; seed: number; first: Side }
export interface Strike { angle: number; speed: number; x: number; y: number }
export interface Settled extends Shot { places: [number, number, boolean][]; /** For the next rack, if there has to be one. */ seed: number }
export type Message = Partial<{ start: Start; strike: Strike; settled: Settled; pause: boolean; again: true }>

export const settled = (balls: readonly Ball[], { first, potted }: Shot, seed: number): Settled => ({ first, potted, seed, places: balls.map(b => [b.x, b.y, b.on]) })

const numbers = (...all: unknown[]) => all.every(Number.isFinite)
/** What the other device said, if it makes sense. */
export function understand(m: Message): Message {
  const { start, strike, settled: s } = m, known: Message = {}
  if (typeof m.pause === 'boolean') known.pause = m.pause
  if (m.again) known.again = true
  if (start && numbers(start.round, start.seed) && GAMES.some(g => g.id === start.kind)) known.start = { ...start, cloth: String(start.cloth), crazy: !!start.crazy, first: start.first ? 1 : 0 }
  if (strike && numbers(strike.angle, strike.speed, strike.x, strike.y)) known.strike = { angle: strike.angle, speed: clamp(strike.speed, 0.1, RULES.top), x: clamp(strike.x, -HALF, HALF), y: clamp(strike.y, -END, END) }
  if (s && numbers(s.seed) && Array.isArray(s.potted) && s.potted.every(Number.isInteger) && Array.isArray(s.places) && s.places.every(p => Array.isArray(p) && numbers(p[0], p[1]))) known.settled = { seed: s.seed, first: Number.isInteger(s.first) ? s.first : undefined, potted: s.potted, places: s.places.map(([x, y, on]) => [clamp(x, -HALF - DEEP, HALF + DEEP), clamp(y, -END - DEEP, END + DEEP), !!on]) }
  return known
}
/** Puts everything where it stopped on the other device. */
export function follow(balls: Ball[], { places }: Settled) { balls.forEach((b, i) => { const p = places[i]; if (p) Object.assign(b, { x: p[0], y: p[1], on: p[2], vx: 0, vy: 0 }) }) }
