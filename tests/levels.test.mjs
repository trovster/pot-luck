import assert from 'node:assert/strict'
import test from 'node:test'
import { apart } from './bots.mjs'

test('200 frames finish, and each level beats the last', async () => {
  const all = await Promise.all(['uk', 'nine'].flatMap(kind => [apart('medium', 'easy', kind, 40), apart('hard', 'medium', kind, 40)]).concat(apart('medium', 'medium', 'uk', 20, true), apart('medium', 'medium', 'nine', 20, true)))
  for (const r of all) { assert.equal(r.unfinished, 0); if (r.a !== r.b) assert.ok(r.win >= 55, `${r.a} beat ${r.b} ${r.win}% at ${r.kind}`) }
})
