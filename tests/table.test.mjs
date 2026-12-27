import assert from 'node:assert/strict'
import test from 'node:test'
import { mulberry32 } from '../src/sim/Noise.ts'
import { rack } from '../src/sim/Rules.ts'
import { BALL, END, HALF, POCKETS, RULES, Table, fits, trace } from '../src/sim/Table.ts'

const energy = t => t.balls.reduce((e, b) => e + (b.on ? b.vx ** 2 + b.vy ** 2 : 0), 0), inside = b => Math.abs(b.x) < HALF - BALL + 0.004 && Math.abs(b.y) < END - BALL + 0.004 || POCKETS.some(p => Math.hypot(b.x - p.x, b.y - p.y) < 0.16)
for (const crazy of [false, true]) test(`100 breaks stay on the table, ${crazy ? 'bumpers and all' : 'never speed up'}, and stop`, () => {
  const random = mulberry32(4)
  for (let i = 0; i < 100; i++) {
    const t = new Table(rack(i % 2 ? 'uk' : 'nine', i), crazy); t.shoot(random() * 7, 1 + random() * (RULES.top - 1))
    let was = energy(t), n = 0
    for (; t.moving; n++) {
      const seen = []; t.step(seen); const now = energy(t)
      if (!seen.some(c => c.type === 'bump')) assert.ok(now <= was + 1e-9, `shot ${i} gained speed`)
      was = now; for (const b of t.balls) assert.ok(!b.on || inside(b), `ball ${b.id} got out at ${b.x}, ${b.y}`)
      assert.ok(n < 240 * 25, 'it never stops')
    }
    for (const a of t.balls) for (const b of t.balls) if (a.id < b.id && a.on && b.on) assert.ok(Math.hypot(a.x - b.x, a.y - b.y) > BALL * 2 - 0.003, 'two in one place')
  }
})
test('the same shot always ends the same way', () => { const go = () => { const t = new Table(rack('uk', 9)); t.shoot(1.6, 5); while (t.moving) t.step(); return JSON.stringify(t.balls) }; assert.equal(go(), go()) })
test('a gentle ball at a pocket drops, and one at a cushion doesn’t', () => {
  for (const p of POCKETS) { const t = new Table([{ id: 0, x: p.x * 0.7, y: p.y * 0.85, vx: 0, vy: 0, on: true }]); t.shoot(Math.atan2(p.y - t.balls[0].y, p.x - t.balls[0].x), 1); while (t.moving) t.step(); assert.equal(t.balls[0].on, false) }
  const t = new Table([{ id: 0, x: 0, y: 0.3, vx: 0, vy: 0, on: true }]); t.shoot(0, 1); while (t.moving) t.step(); assert.ok(t.balls[0].on)
})
test('the aiming line tells the truth', () => {
  const random = mulberry32(2)
  for (let i = 0; i < 200; i++) {
    const balls = rack('uk', i), angle = random() * 7, line = trace(balls, balls[0], angle); if (!line.hit) continue
    const t = new Table(balls), seen = []; t.shoot(angle, 3); while (!seen.length && t.moving) t.step(seen)
    assert.equal(seen[0].type, 'knock'); assert.equal(seen[0].b, line.hit.id); assert.ok(Math.hypot(t.balls[0].x - line.x, t.balls[0].y - line.y) < 0.02)
  }
})
test('the white only goes where there is room', () => { const b = rack('uk', 1); assert.ok(fits(b, 0.2, -0.7)); assert.ok(!fits(b, b[5].x, b[5].y)); assert.ok(!fits(b, 0.49, 0)); assert.ok(!fits(b, 0, 1.2)) })
