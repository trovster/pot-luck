import assert from 'node:assert/strict'
import test from 'node:test'
import { follow, settled, understand } from '../src/sim/Duel.ts'
import { mulberry32 } from '../src/sim/Noise.ts'
import { Frame, rack } from '../src/sim/Rules.ts'
import { RIVALS, find, play, slip } from '../src/sim/Shots.ts'

test('two devices that can’t quite agree on the sums still agree on every frame', () => {
  for (let seed = 1; seed <= 6; seed++) {
    const kind = seed % 2 ? 'uk' : 'nine', random = mulberry32(seed), sides = [0, 1].map(() => ({ frame: new Frame(kind, { first: seed % 2 }), balls: rack(kind, seed) }))
    for (let n = 0; sides[0].frame.winner === undefined; n++) {
      assert.ok(n < 400); const { turn } = sides[0].frame, me = sides[turn], them = sides[1 - turn], plan = slip(find(me.frame, me.balls, RIVALS.medium), RIVALS.medium, random)
      if (plan.at) Object.assign(me.balls[0], plan.at)
      const post = m => understand(JSON.parse(JSON.stringify(m))), { strike } = post({ strike: { angle: plan.angle, speed: plan.speed, x: me.balls[0].x, y: me.balls[0].y } })
      Object.assign(them.balls[0], { x: strike.x, y: strike.y })
      const mine = play(me.balls, plan.angle, plan.speed), theirs = play(them.balls, strike.angle + 1e-4, strike.speed), end = post({ settled: settled(mine.balls, mine, n) }).settled
      follow(theirs.balls, end)
      const a = me.frame.judge(me.balls, mine.balls, mine), b = them.frame.judge(them.balls, theirs.balls, end)
      assert.deepEqual(a, b); me.balls = a.rerack ? rack(kind, n) : mine.balls; them.balls = a.rerack ? rack(kind, end.seed) : theirs.balls
      assert.deepEqual(me.balls.map(b => [b.x, b.y, b.on]), them.balls.map(b => [b.x, b.y, b.on])); assert.deepEqual({ ...me.frame }, { ...them.frame })
    }
  }
})
test('messages that make no sense are left out', () => {
  for (const bad of [{}, { strike: { angle: 'left', speed: 1, x: 0, y: 0 } }, { strike: { angle: NaN, speed: 1, x: 0, y: 0 } }, { settled: { places: 7, potted: [], seed: 1 } }, { settled: { places: [[0, null]], potted: [], seed: 1 } }, { start: { kind: 'chess', round: 1, seed: 1 } }, { pause: 'yes' }]) assert.deepEqual(understand(bad), {}, JSON.stringify(bad))
  assert.equal(understand({ strike: { angle: 1, speed: 1e9, x: 40, y: 0 } }).strike.speed, 6)
})
