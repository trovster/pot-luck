import { mulberry32 } from './Noise.ts'
import { BALL, fits } from './Table.ts'
import type { Ball, Spot } from './Table.ts'

export type Side = 0 | 1
export type Colour = 'red' | 'yellow'
export const GAMES = [
  { id: 'uk', name: 'UK', line: 'Reds and yellows, then the black.' },
  { id: 'nine', name: '9-ball', line: 'Lowest number first. The 9 wins it.' },
] as const
export type Kind = (typeof GAMES)[number]['id']

/** The line that the white goes behind, and the spot at the other end. */
export const LINE = -0.6
export const SPOT = 0.5
export const BLACK = 8, NINE = 9
export const colourOf = (id: number): Colour => id < BLACK ? 'red' : 'yellow'
const all = (kind: Kind) => kind === 'uk' ? 15 : 9

/** The balls where they start, never quite the same twice. */
export function rack(kind: Kind, seed: number): Ball[] {
  const random = mulberry32(seed), order = kind === 'uk' ? [1, 9, 2, 10, 8, 3, 11, 4, 12, 13, 5, 14, 6, 7, 15] : [1, 2, 3, 4, 9, 5, 6, 7, 8], rows = kind === 'uk' ? [1, 2, 3, 4, 5] : [1, 2, 3, 2, 1]
  // In UK rules the black goes on the spot, and in 9-ball the 1 does.
  const start = kind === 'uk' ? SPOT - 2 * BALL * Math.sqrt(3) : SPOT, balls: Ball[] = [{ id: 0, x: 0, y: LINE, vx: 0, vy: 0, on: true }]
  let n = 0
  rows.forEach((many, row) => { for (let i = 0; i < many; i++) balls.push({ id: order[n++]!, x: (i - (many - 1) / 2) * BALL * 2.012 + (random() - 0.5) * 0.0008, y: start + row * BALL * 1.744 + (random() - 0.5) * 0.0008, vx: 0, vy: 0, on: true }) })
  return balls.sort((a, b) => a.id - b.id)
}

/** What happened to the balls in a shot. */
export interface Shot { first?: number; potted: number[] }
export type Foul = 'wrong' | 'air' | 'white'
export interface Verdict { side: Side; foul?: Foul; /** They carry on. */ again: boolean; /** Red or yellow was decided. */ chose?: Colour; winner?: Side; /** The black or the 9 went at the wrong time. */ early?: boolean; rerack?: boolean }

/** Whose turn it is, what they may hit, and who has won. As this pub plays it. */
export class Frame {
  readonly kind: Kind
  /** Nobody else is playing, so there are no turns and no fouls. */
  readonly practice: boolean
  turn: Side
  /** How many goes they have before it's the other one's turn. */
  shots = 1
  /** Which colour is yours. The other one is theirs. */
  mine?: Colour
  /** Whether the white can be moved: only behind the line, or anywhere. */
  hand: 'line' | 'anywhere' | undefined = 'line'
  opening = true
  winner?: Side
  constructor(kind: Kind, { practice = false, first = 0 }: { practice?: boolean; first?: Side } = {}) { this.kind = kind; this.practice = practice; this.turn = first }

  colour(side: Side): Colour | undefined { return this.mine && (side ? this.mine === 'red' ? 'yellow' : 'red' : this.mine) }
  /** The balls that this side is allowed to hit first. */
  legal(balls: readonly Ball[], side = this.turn): number[] {
    const on = balls.filter(b => b.on && b.id).map(b => b.id)
    if (this.practice) return on
    if (this.kind === 'nine') return on.slice(0, 1)
    const colour = this.colour(side)
    if (!colour) return on.filter(id => id !== BLACK)
    const own = on.filter(id => id !== BLACK && colourOf(id) === colour)
    return own.length ? own : [BLACK]
  }
  /** `before` is the table as it was when they shot, and `balls` is how it is now. It puts back whatever should come back. */
  judge(before: readonly Ball[], balls: Ball[], { first, potted }: Shot): Verdict {
    const { kind, turn } = this, legal = this.legal(before), white = potted.includes(0), key = kind === 'uk' ? BLACK : NINE, keyed = potted.includes(key), opening = this.opening
    const good = potted.filter(id => id), v: Verdict = { side: turn, again: false }
    this.hand = undefined; this.opening = false
    if (this.practice) {
      if (white) this.respot(balls)
      v.again = true
      if (balls.every(b => !b.on || !b.id)) { this.winner = v.winner = 0 }
      return v
    }
    if (white) v.foul = 'white'; else if (first === undefined) v.foul = 'air'; else if (!legal.includes(first)) v.foul = 'wrong'
    if (kind === 'uk') {
      if (keyed) {
        if (opening) { v.rerack = true; this.hand = 'line'; this.opening = true; return v }
        const won = legal[0] === BLACK && !v.foul
        this.winner = v.winner = won ? turn : 1 - turn as Side; v.early = !won
        return v
      }
      if (!v.foul && good.length && !this.mine) { v.chose = colourOf(good[0]!); this.mine = turn ? v.chose === 'red' ? 'yellow' : 'red' : v.chose }
      v.again = !v.foul && good.some(id => colourOf(id) === this.colour(turn))
    } else {
      if (keyed && !v.foul) { this.winner = v.winner = turn; return v }
      if (keyed) { v.early = true; const b = balls.find(b => b.id === NINE)!, y = [0, 1, 2, 3, 4, 5].map(i => SPOT + i * BALL * 2.05).find(y => fits(balls, 0, y, NINE)) ?? SPOT; Object.assign(b, { x: 0, y, vx: 0, vy: 0, on: true }) }
      v.again = !v.foul && !!good.length
    }
    if (white) this.respot(balls)
    if (v.foul) { this.turn = 1 - turn as Side; this.shots = kind === 'uk' ? 2 : 1; if (kind === 'nine') this.hand = 'anywhere' }
    else if (!v.again && --this.shots <= 0) { this.turn = 1 - turn as Side; this.shots = 1 }
    return v
  }
  private respot(balls: Ball[]) {
    const spots = [0, 0.12, -0.12, 0.24, -0.24, 0.36, -0.36].flatMap(x => [LINE, LINE - 0.15].map(y => ({ x, y }))), at = spots.find(s => fits(balls, s.x, s.y)) ?? spots[0]!
    Object.assign(balls[0]!, at, { vx: 0, vy: 0, on: true }); this.hand = this.kind === 'nine' ? 'anywhere' : 'line'
  }
  /** Whether the white can go here. */
  allows(balls: readonly Ball[], { x, y }: Spot) { return !!this.hand && (this.hand === 'anywhere' || y <= LINE + 1e-9) && fits(balls, x, y) }
  /** How many of each side's balls are left. */
  get total() { return all(this.kind) }
}
