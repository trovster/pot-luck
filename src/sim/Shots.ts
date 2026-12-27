import { clamp } from './Noise.ts'
import { LINE } from './Rules.ts'
import type { Frame, Shot } from './Rules.ts'
import { BALL, END, HALF, POCKETS, RULES, Table, fits, trace } from './Table.ts'
import type { Ball, Contact, Spot } from './Table.ts'

export const LEVELS = ['easy', 'medium', 'hard'] as const
export type Level = (typeof LEVELS)[number]
/** angle and power: how wrong each can be, in radians and as a share. thinks: how many shots it tries. leaves: whether it thinks about the next one. */
export interface Player { angle: number; power: number; thinks: number; leaves: boolean }
export const RIVALS: Record<Level, Player & { name: string; line: string }> = {
  easy: { name: 'Easy', line: 'Only came in for the quiz.', angle: 0.07, power: 0.35, thinks: 3, leaves: false },
  medium: { name: 'Medium', line: 'Has his own chalk.', angle: 0.02, power: 0.12, thinks: 6, leaves: false },
  hard: { name: 'Hard', line: 'Has his own cue. It lives here.', angle: 0.003, power: 0.05, thinks: 14, leaves: true },
}
/** What to do, and which ball should go where. `at` is where to put the white, if it can be moved. */
export interface Plan { angle: number; speed: number; ball?: number; pocket?: number; at?: Spot }

/** The meter, from 0 to 1, as a speed. The first half is for gentle shots, because most shots are. */
export const speedAt = (power: number) => 0.45 + (RULES.top - 0.45) * power ** 1.7
export const powerAt = (speed: number) => clamp((speed - 0.45) / (RULES.top - 0.45), 0, 1) ** (1 / 1.7)

/** Plays a shot in secret. */
export function play(balls: readonly Ball[], angle: number, speed: number, crazy = false): Shot & { balls: Ball[] } {
  const t = new Table(balls, crazy), shot: Shot = { potted: [] }, seen: Contact[] = []
  t.shoot(angle, speed)
  for (let n = 0; t.moving && n < 6000; n++) t.step(seen)
  for (const c of seen) { if (c.type === 'knock' && !c.a) shot.first ??= c.b; if (c.type === 'pot') shot.potted.push(c.id) }
  return { ...shot, balls: t.balls }
}

interface Pot { ball: number; pocket: number; angle: number; /** How easy it looks: 1 is very. */ ease: number; far: number }
/** Every pot that can be seen from here, the easiest first. */
export function pots(balls: readonly Ball[], legal: readonly number[], from: Spot, crazy = false): Pot[] {
  const list: Pot[] = []
  for (const id of legal) {
    const b = balls.find(b => b.id === id)!
    POCKETS.forEach((p, pocket) => {
      // Aim a little inside the middle pockets, and at the mouths of the corners.
      const tx = p.x * (p.y ? 0.97 : 0.96), ty = p.y * 0.985, dx = tx - b.x, dy = ty - b.y, d = Math.hypot(dx, dy), ux = dx / d, uy = dy / d
      if (!p.y && Math.abs(ux) < 0.5) return // too narrow from there
      const gx = b.x - ux * BALL * 2, gy = b.y - uy * BALL * 2, wx = gx - from.x, wy = gy - from.y, w = Math.hypot(wx, wy), cut = w < 0.002 ? 1 : (wx * ux + wy * uy) / w
      if (cut < 0.28) return
      const angle = Math.atan2(wy, wx), seen = trace(balls, from, angle, crazy)
      if (seen.hit?.id !== id || Math.hypot(seen.x - gx, seen.y - gy) > 0.012) return
      const road = trace(balls.map(q => q.id ? q : { ...q, on: false }), b, Math.atan2(uy, ux), crazy, id)
      if (road.hit && road.far < d - 0.03) return
      if (!road.hit && road.far < d - 0.075) return
      list.push({ ball: id, pocket, angle, far: w + d, ease: cut * (p.y ? 1 : Math.abs(ux)) / (0.35 + d) / (0.6 + w) })
    })
  }
  return list.sort((a, b) => b.ease - a.ease)
}

/** The best thing to do. Trying it exactly nearly always works. */
export function find(frame: Frame, balls: readonly Ball[], { thinks = 10, leaves = true, crazy = false } = {}): Plan {
  const places = frame.hand ? homes(frame, balls) : [undefined], tried: { plan: Plan; v: number }[] = []
  if (frame.opening) { const at = frame.hand ? { x: 0.09, y: LINE } : undefined, from = at ?? balls[0]!, target = balls.reduce((a, b) => b.id && b.on && b.y < a.y ? b : a, { ...balls[0]!, y: 9 }); return { at, angle: Math.atan2(target.y - from.y, target.x - from.x), speed: RULES.top * 0.95, ball: target.id } }
  const looks = places.flatMap(at => { const from = at ?? balls[0]!, moved = at ? balls.map(b => b.id ? b : { ...b, ...at }) : balls; return pots(moved, frame.legal(balls), from, crazy).slice(0, at ? 2 : thinks).map(pot => ({ at, moved, pot })) }).sort((a, b) => b.pot.ease - a.pot.ease).slice(0, thinks)
  for (const { at, moved, pot } of looks) {
    const need = Math.sqrt(2 * RULES.slow * (pot.far + 0.25)) / Math.max(0.45, Math.sqrt(pot.ease))
    for (const speed of [need * 0.8, need, need * 1.35].map(s => clamp(s, 0.9, 5))) {
      const r = play(moved, pot.angle, speed, crazy)
      if (r.first !== pot.ball || !r.potted.includes(pot.ball) || r.potted.includes(0)) continue
      const f = Object.assign(Object.create(Object.getPrototypeOf(frame)), frame) as Frame, after = r.balls.map(b => ({ ...b })), v = f.judge(moved, after, r)
      if (v.winner !== undefined && v.winner !== v.side || v.foul) continue
      let worth = pot.ease + (v.winner !== undefined ? 9 : 0) + (v.again ? 1 : 0) - Math.abs(speed - 1.8) * 0.04
      if (leaves && v.winner === undefined) worth += Math.min(1.2, pots(after, f.legal(after), after[0]!, crazy)[0]?.ease ?? 0) * 0.8
      tried.push({ v: worth, plan: { at, angle: pot.angle, speed, ball: pot.ball, pocket: pot.pocket } })
    }
  }
  const best = tried.sort((a, b) => b.v - a.v)[0]
  return best?.plan ?? fair(frame, balls, crazy)
}
/** There's nothing to pot, so hit something allowed. It goes off cushions if it has to. */
function fair(frame: Frame, balls: readonly Ball[], crazy: boolean): Plan {
  const legal = frame.legal(balls), seen = (from: Spot) => legal.map(id => { const b = balls.find(b => b.id === id)!; return Math.atan2(b.y - from.y, b.x - from.x) }).filter(a => legal.includes(trace(balls, from, a, crazy).hit?.id ?? -1))
  const spots = frame.hand ? homes(frame, balls) : [], at = spots.find(s => seen(s).length) ?? spots[0], moved = at ? balls.map(b => b.id ? b : { ...b, ...at }) : balls, from = at ?? balls[0]!
  const straight = seen(from), round = Array.from({ length: 120 }, (_, i) => i * Math.PI / 60)
  let spare: Plan | undefined
  for (const angle of [...straight, ...round]) for (const speed of straight.length ? [1.4, 2.4] : [3]) {
    const r = play(moved, angle, speed, crazy), ok = r.first !== undefined && legal.includes(r.first), plan = { at, angle, speed, ball: r.first }
    if (ok && !r.potted.includes(0) && !r.potted.some(id => frame.kind === 'uk' && id === 8 && legal[0] !== 8)) return plan
    if (ok) spare ??= plan
  }
  return spare ?? { at, angle: straight[0] ?? 0, speed: 2 }
}
/** Where the white could go, if it can be moved. */
function homes(frame: Frame, balls: readonly Ball[]): Spot[] {
  const list: Spot[] = [], top = frame.hand === 'line' ? LINE : END
  for (let y = -0.88; y <= top + 1e-9; y += 0.14) for (let x = -0.42; x <= 0.421; x += 0.14) if (Math.abs(x) < HALF && fits(balls, x, y)) list.push({ x, y })
  return list
}
/** Somebody leaned on the table. */
export function slip(plan: Plan, { angle, power }: { angle: number; power: number }, random: () => number): Plan { const wrong = () => random() + random() - 1; return { ...plan, angle: plan.angle + wrong() * angle, speed: clamp(plan.speed * (1 + wrong() * power), 0.5, RULES.top) } }
