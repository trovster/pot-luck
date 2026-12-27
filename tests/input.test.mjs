import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { modules } from './harness.mjs'

const { server, result: [{ Input }] } = await modules(['Input'])
after(() => server.close())

test('a finger on the meter pulls the cue back, even with the switch from Haptics on top', () => {
  const page = new EventTarget(), surface = new EventTarget(), did = []
  const meter = { getBoundingClientRect: () => ({ top: 0, height: 460 }) }, cover = { closest: () => null }
  globalThis.addEventListener = page.addEventListener.bind(page)
  globalThis.document = { elementsFromPoint: x => x > 300 ? [cover, meter, surface] : [cover, surface] }
  const on = Object.fromEntries(['turn', 'point', 'carry', 'drop', 'draw', 'meter', 'shoot', 'cancel', 'touched'].map(name => [name, () => did.push(name)]))
  new Input(surface, meter, { ...on, grab: () => false })
  const send = (to, type, clientX, clientY) => { const e = Object.assign(new Event(type), { pointerId: 1, pointerType: 'touch', button: 0, clientX, clientY }); if (to === surface) Object.defineProperty(e, 'target', { value: cover }); to.dispatchEvent(e) }
  const drag = x => { did.length = 0; send(surface, 'pointerdown', x, 40); send(page, 'pointermove', x, 200); send(page, 'pointerup', x, 200); return did.join(' ') }
  assert.equal(drag(320), 'touched meter shoot')
  assert.equal(drag(100), 'touched turn')
})
