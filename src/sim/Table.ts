/** Everything is measured in table widths and seconds. The cloth is one wide and two long, with nought in the middle. */
export const STEP = 1 / 240
export const HALF = 0.5
export const END = 1
export const BALL = 0.0375
/** From the nose of a cushion to the wood. */
export const DEEP = 0.045
export const RULES = {
  /** How quickly a ball slows down, and how much a knock and a cushion give back. */
  slow: 0.95, knock: 0.95, cushion: 0.8,
  /** Bumpers: how far one sticks out, how round it is, how much faster a ball leaves, and how many times it works in a shot. */
  out: 0.04, round: 0.1, kick: 1.35, least: 1.5, most: 4.5, goes: 3,
  top: 6,
}
export interface Spot { x: number; y: number }
/** `hole` is how wide it looks, and `take` is how close the middle of a ball has to get. */
export interface Pocket extends Spot { hole: number; take: number }
export const POCKETS: readonly Pocket[] = [-1, 0, 1].flatMap(y => [-1, 1].map(x => y ? { x: x * 0.525, y: y * 1.025, hole: 0.075, take: 0.062 } : { x: x * 0.556, y: 0, hole: 0.062, take: 0.052 }))
/** The two on the long sides stop short of the middle pocket and the corner, and the ends stop short of both corners. Each goes back, nose, nose, back. */
const NEAR = 0.0675, FAR = 0.9, BACK = [0.0595, 0.952] as const
export const CUSHIONS: readonly (readonly Spot[])[] = [
  ...[-1, 1].flatMap(sx => [-1, 1].map(sy => [{ x: sx * (HALF + DEEP), y: sy * BACK[0] }, { x: sx * HALF, y: sy * NEAR }, { x: sx * HALF, y: sy * FAR }, { x: sx * (HALF + DEEP), y: sy * BACK[1] }])),
  ...[-1, 1].map(sy => [{ x: -BACK[1] + HALF, y: sy * (END + DEEP) }, { x: -FAR + HALF, y: sy * END }, { x: FAR - HALF, y: sy * END }, { x: BACK[1] - HALF, y: sy * (END + DEEP) }]),
]
const WALLS = CUSHIONS.flatMap(c => c.slice(1).map((b, i) => { const a = c[i]!, dx = b.x - a.x, dy = b.y - a.y; return { a, dx, dy, d2: dx * dx + dy * dy } }))
/** One in the middle of each stretch of cushion. */
export const BUMPERS: readonly Spot[] = [...[-1, 1].flatMap(x => [-1, 1].map(y => ({ x: x * (HALF + RULES.round - RULES.out), y: y * 0.484 }))), ...[-1, 1].map(y => ({ x: 0, y: y * (END + RULES.round - RULES.out) }))]

/** Ball 0 is the white. */
export interface Ball { id: number; x: number; y: number; vx: number; vy: number; on: boolean }
export type Contact = { type: 'knock'; a: number; b: number; x: number; y: number; nx: number; ny: number; speed: number } | { type: 'cushion'; id: number; x: number; y: number; nx: number; ny: number; speed: number } | { type: 'bump'; id: number; bumper: number; x: number; y: number; nx: number; ny: number; speed: number } | { type: 'pot'; id: number; pocket: number; vx: number; vy: number; speed: number }

/** Flat circles in a box with six holes in it. The same shot always ends the same way. */
export class Table {
  readonly balls: Ball[]
  readonly crazy: boolean
  /** How many times each bumper still works in this shot. */
  goes = BUMPERS.map(() => RULES.goes)
  constructor(balls: readonly Ball[], crazy = false) { this.balls = balls.map(b => ({ ...b })); this.crazy = crazy }
  get moving() { return this.balls.some(b => b.on && (b.vx || b.vy)) }
  shoot(angle: number, speed: number) { const w = this.balls[0]!; w.vx = Math.cos(angle) * speed; w.vy = Math.sin(angle) * speed; this.goes.fill(RULES.goes) }

  step(contacts?: Contact[], dt = STEP) {
    const { balls } = this, n = balls.length
    for (const b of balls) {
      if (!b.on || !(b.vx || b.vy)) continue
      const v = Math.hypot(b.vx, b.vy), k = Math.max(0, v - RULES.slow * dt) / v
      b.vx *= k; b.vy *= k; b.x += b.vx * dt; b.y += b.vy * dt
    }
    for (let i = 0; i < n; i++) {
      const a = balls[i]!
      if (!a.on) continue
      const still = !(a.vx || a.vy)
      for (let j = i + 1; j < n; j++) {
        const b = balls[j]!
        if (!b.on || still && !(b.vx || b.vy)) continue
        const dx = b.x - a.x, dy = b.y - a.y, d2 = dx * dx + dy * dy
        if (d2 >= 4 * BALL * BALL || !d2) continue
        const d = Math.sqrt(d2), nx = dx / d, ny = dy / d, push = (BALL * 2 - d) / 2, speed = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny
        a.x -= nx * push; a.y -= ny * push; b.x += nx * push; b.y += ny * push
        if (speed <= 0) continue
        const k = speed * (1 + RULES.knock) / 2
        a.vx -= k * nx; a.vy -= k * ny; b.vx += k * nx; b.vy += k * ny
        contacts?.push({ type: 'knock', a: a.id, b: b.id, x: a.x + nx * BALL, y: a.y + ny * BALL, nx, ny, speed })
      }
      if (Math.abs(a.x) < HALF - RULES.out - BALL && Math.abs(a.y) < END - RULES.out - BALL) continue
      this.edges(a, contacts)
    }
  }
  private edges(b: Ball, contacts?: Contact[]) {
    const pocket = POCKETS.findIndex(p => (b.x - p.x) ** 2 + (b.y - p.y) ** 2 < p.take ** 2)
    if (pocket >= 0 || Math.abs(b.x) > HALF + 0.1 || Math.abs(b.y) > END + 0.1) { contacts?.push({ type: 'pot', id: b.id, pocket: Math.max(0, pocket), vx: b.vx, vy: b.vy, speed: Math.hypot(b.vx, b.vy) }); b.on = false; b.vx = b.vy = 0; return }
    if (this.crazy) BUMPERS.forEach((p, i) => {
      const dx = b.x - p.x, dy = b.y - p.y, d = Math.hypot(dx, dy), far = RULES.round + BALL
      if (d >= far) return
      const nx = dx / d, ny = dy / d, speed = -(b.vx * nx + b.vy * ny)
      b.x = p.x + nx * far; b.y = p.y + ny * far
      if (speed <= 0) return
      const out = this.goes[i]! > 0 && speed > 0.15 ? Math.max(speed * 0.8, Math.min(RULES.most, Math.max(RULES.least, speed * RULES.kick))) : speed * RULES.cushion
      this.goes[i]!--; b.vx += (speed + out) * nx; b.vy += (speed + out) * ny
      contacts?.push({ type: 'bump', id: b.id, bumper: i, x: p.x + nx * RULES.round, y: p.y + ny * RULES.round, nx, ny, speed })
    })
    for (const w of WALLS) {
      const t = Math.max(0, Math.min(1, ((b.x - w.a.x) * w.dx + (b.y - w.a.y) * w.dy) / w.d2)), dx = b.x - w.a.x - w.dx * t, dy = b.y - w.a.y - w.dy * t, d2 = dx * dx + dy * dy
      if (d2 >= BALL * BALL || !d2) continue
      const d = Math.sqrt(d2), nx = dx / d, ny = dy / d, speed = -(b.vx * nx + b.vy * ny)
      b.x += nx * (BALL - d); b.y += ny * (BALL - d)
      if (speed <= 0) continue
      b.vx += (1 + RULES.cushion) * speed * nx; b.vy += (1 + RULES.cushion) * speed * ny
      contacts?.push({ type: 'cushion', id: b.id, x: b.x - nx * BALL, y: b.y - ny * BALL, nx, ny, speed })
    }
  }
}

/** Is there room for a ball here? */
export const fits = (balls: readonly Ball[], x: number, y: number, but = 0) => Math.abs(x) <= HALF - BALL && Math.abs(y) <= END - BALL && !balls.some(b => b.on && b.id !== but && (b.x - x) ** 2 + (b.y - y) ** 2 < (BALL * 2.02) ** 2)

/** What a ball going this way would hit first: another ball, or nothing but the side. `x` and `y` are where it would be by then. */
export function trace(balls: readonly Ball[], from: Spot, angle: number, crazy = false, but = 0): { x: number; y: number; far: number; hit?: Ball } {
  const ux = Math.cos(angle), uy = Math.sin(angle)
  let far = Infinity, hit: Ball | undefined
  for (const b of balls) {
    if (!b.on || b.id === but) continue
    const dx = b.x - from.x, dy = b.y - from.y, along = dx * ux + dy * uy, off2 = dx * dx + dy * dy - along * along, r2 = 4 * BALL * BALL
    if (along <= 0 || off2 >= r2) continue
    const d = along - Math.sqrt(r2 - off2)
    if (d < far) { far = Math.max(0, d); hit = b }
  }
  // Along to the first wall, bumper or pocket, a little at a time.
  for (let d = 0; d < far; d += 0.004) {
    const x = from.x + ux * d, y = from.y + uy * d
    if (Math.abs(x) < HALF - RULES.out - BALL && Math.abs(y) < END - RULES.out - BALL) continue
    const wall = WALLS.some(w => { const t = Math.max(0, Math.min(1, ((x - w.a.x) * w.dx + (y - w.a.y) * w.dy) / w.d2)); return (x - w.a.x - w.dx * t) ** 2 + (y - w.a.y - w.dy * t) ** 2 < BALL * BALL && ux * (w.a.x + w.dx * t - x) + uy * (w.a.y + w.dy * t - y) > 0 })
    if (wall || POCKETS.some(p => (x - p.x) ** 2 + (y - p.y) ** 2 < p.take ** 2) || crazy && BUMPERS.some(p => (x - p.x) ** 2 + (y - p.y) ** 2 < (RULES.round + BALL) ** 2)) { far = d; hit = undefined }
  }
  return { x: from.x + ux * far, y: from.y + uy * far, far, hit }
}
