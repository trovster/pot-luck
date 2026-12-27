import assert from 'node:assert/strict'
import test from 'node:test'
import { EXCUSES, LINES, again, remark, toldBack } from '../src/lines.ts'

test('it never makes the same remark twice running', () => { for (const when of Object.keys(LINES).filter(w => LINES[w].length > 1)) { let last; for (let i = 0; i < 200; i++) { const line = remark(when); assert.notEqual(line, last, when); last = line } } })
test('an excuse is told back as somebody else’s', () => { assert.equal(toldBack('The light was in my eyes.'), 'The light was in your eyes.'); for (const e of EXCUSES) for (const line of LINES[e]) assert.doesNotMatch(toldBack(line), /\b(I|my)\b/, line) })
test('it has heard "one more game" before', () => { assert.equal(again(1), again(2)); assert.notEqual(again(2), again(3)) })
