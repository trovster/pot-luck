// Whole frames between any two levels. `node tests/bots.mjs [frames]` prints how they play: use it after changing a number in src/sim.
import { execFile } from 'node:child_process'
import { mulberry32 } from '../src/sim/Noise.ts'
import { Frame, rack } from '../src/sim/Rules.ts'
import { RIVALS, find, play, slip } from '../src/sim/Shots.ts'

export function frame(a, b, kind, seed, crazy = false) {
  const random = mulberry32(seed), f = new Frame(kind, { first: seed % 2 }), n = { shots: 0, pots: 0, fouls: 0, early: 0 }
  let balls = rack(kind, seed)
  while (f.winner === undefined && n.shots < 400) {
    const player = [RIVALS[a], RIVALS[b]][f.turn], plan = slip(find(f, balls, { ...player, crazy }), player, random)
    if (plan.at) Object.assign(balls[0], plan.at)
    const r = play(balls, plan.angle, plan.speed, crazy), v = f.judge(balls, r.balls, r)
    n.shots++; n.pots += r.potted.filter(Boolean).length; n.fouls += !!v.foul; n.early += !!v.early
    balls = v.rerack ? rack(kind, seed + n.shots) : r.balls
  }
  return { won: f.winner === 0, finished: f.winner !== undefined, ...n }
}
export function frames(a, b, kind, n, crazy = false) {
  const t = { a, b, kind, crazy, win: 0, unfinished: 0, shots: 0, potted: 0, fouls: 0, early: 0 }
  for (let i = 0; i < n; i++) { const r = frame(a, b, kind, i * 7919 + 1, crazy); t.win += r.won / n * 100; t.unfinished += !r.finished; t.shots += r.shots / n; t.potted += r.pots / r.shots / n; t.fouls += r.fouls / r.shots / n; t.early += r.early / n }
  return t
}
/** In its own process, so that they can all play at once. */
export const apart = (...job) => new Promise((ok, no) => execFile(process.execPath, [import.meta.filename, JSON.stringify(job)], (e, out) => e ? no(e) : ok(JSON.parse(out))))
if (process.argv[1]?.endsWith('bots.mjs')) {
  const arg = process.argv[2] ?? '40'
  if (arg.startsWith('[')) console.log(JSON.stringify(frames(...JSON.parse(arg))))
  else console.table((await Promise.all(['uk', 'nine'].flatMap(kind => [['easy', 'easy'], ['medium', 'easy'], ['hard', 'medium']].map(([a, b]) => apart(a, b, kind, +arg))).concat(apart('medium', 'medium', 'uk', +arg, true)))).map(r => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, typeof v === 'number' ? +v.toFixed(2) : v]))))
}
