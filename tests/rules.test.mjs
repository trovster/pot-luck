import assert from 'node:assert/strict'
import test from 'node:test'
import { CLOTHS, RED, RIM, WHITE, YELLOW } from '../src/sim/Cloths.ts'
import { mulberry32 } from '../src/sim/Noise.ts'
import { BLACK, Frame, NINE, rack } from '../src/sim/Rules.ts'
import { find, play } from '../src/sim/Shots.ts'

/** A frame that has got going, with only these left, and what this shot comes to. */
function shot(kind, { mine, left, turn = 0, shots = 1, opening = false }, first, potted) {
  const f = new Frame(kind, { first: turn }); Object.assign(f, { mine, shots, opening, hand: undefined })
  const before = rack(kind, 1); if (left) for (const b of before) b.on = !b.id || left.includes(b.id)
  const balls = before.map(b => ({ ...b, on: b.on && !potted.includes(b.id) })), v = f.judge(before, balls, { first, potted })
  return { ...v, f, balls, turn: f.turn, shots: f.shots, hand: f.hand }
}
const table = (kind, rows) => { for (const [name, how, first, potted, want] of rows) test(`${kind}: ${name}`, () => { const got = shot(kind, how, first, potted); for (const k in want) assert.deepEqual(got[k] ?? undefined, want[k], k) }) }
table('uk', [
  ['the first ball potted decides who is which', {}, 1, [2], { chose: 'red', again: true, turn: 0 }],
  ['and for the other side it is the other way round', { turn: 1 }, 9, [9], { chose: 'yellow', again: true, turn: 1 }],
  ['potting your own means another go', { mine: 'red' }, 1, [1], { foul: undefined, again: true, turn: 0 }],
  ['missing doesn’t', { mine: 'red' }, 1, [], { foul: undefined, again: false, turn: 1, shots: 1 }],
  ['hitting theirs first gives them two', { mine: 'red' }, 9, [], { foul: 'wrong', turn: 1, shots: 2 }],
  ['so does hitting nothing', { mine: 'red' }, undefined, [], { foul: 'air', turn: 1, shots: 2 }],
  ['the white comes back behind the line', { mine: 'red' }, 1, [0], { foul: 'white', turn: 1, shots: 2, hand: 'line' }],
  ['the first of two doesn’t end the turn', { mine: 'red', shots: 2 }, 1, [], { turn: 0, shots: 1 }],
  ['black, with none of yours left, wins', { mine: 'red', left: [8, 9] }, 8, [8], { winner: 0, early: false }],
  ['black too early loses', { mine: 'red', left: [1, 8] }, 1, [8], { winner: 1, early: true }],
  ['black and white together loses', { mine: 'red', left: [8] }, 8, [8, 0], { winner: 1 }],
  ['black on the break is racked again', { opening: true }, 1, [8], { rerack: true, winner: undefined }],
])
table('nine', [
  ['the lowest has to be first', {}, 2, [], { foul: 'wrong', turn: 1, shots: 1, hand: 'anywhere' }],
  ['any ball will do after that', {}, 1, [5], { again: true, turn: 0 }],
  ['the 9 wins, even from the 1', {}, 1, [9], { winner: 0 }],
  ['but it comes back after a foul', {}, 2, [9], { winner: undefined, early: true, foul: 'wrong', turn: 1 }],
  ['missing isn’t a foul', {}, 1, [], { foul: undefined, turn: 1, shots: 1 }],
])
test('practice has no fouls, and ends when they are gone', () => { const f = new Frame('uk', { practice: true }), before = rack('uk', 1); let v = f.judge(before, before.map(b => ({ ...b })), { first: undefined, potted: [] }); assert.ok(!v.foul && v.again); v = f.judge(before, before.map(b => ({ ...b, on: !b.id })), { first: 1, potted: [1, BLACK] }); assert.equal(v.winner, 0) })

test('a hint, played exactly, does what it says on every table that has one', () => {
  const random = mulberry32(12); let some = 0
  for (let i = 0; i < 440; i++) {
    const kind = i % 2 ? 'nine' : 'uk', crazy = i % 5 === 0, f = new Frame(kind), balls = rack(kind, i); Object.assign(f, { mine: 'red', opening: false, hand: undefined })
    // One shot scatters them.
    const r = play(balls, Math.PI / 2 + (random() - 0.5) * 0.2, 5.5); if (r.potted.some(id => !id || id === BLACK && kind === 'uk' || id === NINE)) continue
    const plan = find(f, r.balls, { crazy, thinks: 14 }); if (plan.pocket === undefined) continue
    some++; const s = play(r.balls, plan.angle, plan.speed, crazy); assert.equal(s.first, plan.ball); assert.ok(s.potted.includes(plan.ball) && !s.potted.includes(0))
  }
  assert.ok(some > 100, `only ${some}`)
})

const light = hex => { const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(c => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4); return 0.2126 * r + 0.7152 * g + 0.0722 * b }
const contrast = (a, b) => { const [x, y] = [light(a), light(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05) }
test('no ball gets lost on any cloth: it or its rim stands out', () => { for (const c of CLOTHS) for (const ball of [RED, YELLOW, WHITE, '#17181e']) assert.ok(Math.max(contrast(ball, c.color), contrast(RIM, c.color)) > 1.9, `${ball} on ${c.name}`) })
