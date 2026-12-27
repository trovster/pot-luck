import { CanvasTexture, CapsuleGeometry, CircleGeometry, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, Quaternion, SRGBColorSpace, SphereGeometry, TorusGeometry, Vector3 } from 'three'
import type { BufferGeometry, Material } from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { RIM, colorOf } from '../sim/Cloths.ts'
import { clamp } from '../sim/Noise.ts'
import { BLACK, NINE } from '../sim/Rules.ts'
import type { Kind } from '../sim/Rules.ts'
import { BALL, POCKETS } from '../sim/Table.ts'
import type { Ball, Spot } from '../sim/Table.ts'
import { K } from './Stage.ts'

export const R = BALL * K
const axis = new Vector3()
/** With its number the right way up. */
const up = new Quaternion(), upright = (turned: boolean) => up.setFromAxisAngle(axis.set(0, 0, 1), turned ? -Math.PI / 2 : 0)
const SHAPE = new SphereGeometry(R, 28, 18), m = new Matrix4(), q = new Quaternion(), one = new Vector3(1, 1, 1), at = new Vector3()

/** What's printed round a ball. */
function skin(kind: Kind, id: number) {
  const c = document.createElement('canvas'), ctx = c.getContext('2d')!, color = colorOf(kind, id); c.width = 256; c.height = 128
  ctx.fillStyle = color; ctx.fillRect(0, 0, 256, 128)
  // The spots show that the white is rolling.
  if (!id) { ctx.fillStyle = '#d8584a'; for (const [x, y] of [[32, 64], [96, 64], [160, 64], [224, 64], [128, 8], [128, 120]] as const) { ctx.beginPath(); ctx.ellipse(x, y, y === 64 ? 5 : 60, 5, 0, 0, 7); ctx.fill() } }
  else if (kind === 'nine') {
    if (id === NINE) { ctx.fillStyle = '#fdf4e0'; ctx.fillRect(0, 0, 256, 36); ctx.fillRect(0, 92, 256, 36) }
    for (const x of [64, 192]) { ctx.fillStyle = '#fff8e8'; ctx.beginPath(); ctx.arc(x, 64, 17, 0, 7); ctx.fill(); ctx.fillStyle = '#14151a'; ctx.font = '900 25px "Fraunces Variable"'; ctx.textAlign = 'center'; ctx.fillText(String(id), x, 73) }
  }
  const map = new CanvasTexture(c); map.colorSpace = SRGBColorSpace; map.anisotropy = 4
  return map
}
const part = (shapes: BufferGeometry[], material: Material) => new Mesh(mergeGeometries(shapes)!, material)

/** The white has eyes. The one that everybody is after has a whole face: the black, or the 9. Its number is its mouth. */
class Face {
  readonly root = new Group()
  private pupils: Mesh
  private lids: Mesh
  private brows: Mesh
  private eye = { x: 0, y: 0, vx: 0, vy: 0 }
  private shut = 0
  private blink = 2
  constructor(id: number) {
    const r = R * 0.4, x = R * 0.4, y = R * 0.24, z = R * 0.86, both = (shape: (s: number) => BufferGeometry) => [-1, 1].map(shape)
    this.root.add(part(both(s => new SphereGeometry(r, 18, 10).scale(1, 1, 0.55).translate(s * x, y, z)), new MeshStandardMaterial({ color: '#ffffff', roughness: 0.15 })))
    this.pupils = part(both(s => new SphereGeometry(r * 0.52, 12, 8).scale(1, 1, 0.4).translate(s * x, y, z + r * 0.45)), new MeshStandardMaterial({ color: '#101218', roughness: 0.25 }))
    const flat = new Group(); flat.position.set(0, y, z); flat.scale.z = 0.68
    this.lids = part(both(s => new SphereGeometry(r * 1.08, 18, 8, 0, Math.PI).translate(s * x, 0, 0)), new MeshStandardMaterial({ color: !id ? '#e2d5bb' : id === BLACK ? '#34363f' : '#c98f12', roughness: 0.3 })); flat.add(this.lids)
    this.brows = part(both(s => new CapsuleGeometry(R * 0.055, R * 0.42, 3, 6).rotateZ(Math.PI / 2 - s * 0.42).translate(s * x, R * 0.74, z + r * 0.4)), new MeshStandardMaterial({ color: id === BLACK ? '#e9e2d2' : '#17130f', roughness: 0.8 }))
    this.root.add(this.pupils, flat, this.brows)
    // White on white: a dark edge makes them eyes, and not two dots.
    if (!id) { this.root.add(part(both(s => new TorusGeometry(r, r * 0.09, 6, 28).translate(s * x, y, R * 0.97)), new MeshStandardMaterial({ color: '#2b2621', roughness: 0.8 }))); return }
    const c = document.createElement('canvas'), ctx = c.getContext('2d')!; c.width = c.height = 96; ctx.fillStyle = '#fff8e8'; ctx.fillRect(0, 0, 96, 96); ctx.fillStyle = '#14151a'; ctx.font = '900 72px "Fraunces Variable"'; ctx.textAlign = 'center'; ctx.fillText(String(id), 48, 73)
    const map = new CanvasTexture(c); map.colorSpace = SRGBColorSpace; const mouth = new Mesh(new CircleGeometry(R * 0.29, 20), new MeshStandardMaterial({ map, roughness: 0.3 })); mouth.position.set(0, -R * 0.47, R * 0.92)
    this.root.add(mouth)
  }
  update(x: number, y: number, look: Spot, { worried, shut, turned, dt }: { worried: boolean; shut: boolean; turned: boolean; dt: number }) {
    const { eye } = this, dx = look.x - x, dy = look.y - y, [lx, ly] = turned ? [-dy, dx] : [dx, dy], d = Math.hypot(lx, ly) || 1, far = R * 0.17
    this.root.rotation.z = turned ? -Math.PI / 2 : 0
    eye.vx += ((lx / d * far - eye.x) * 190 - eye.vx * 13) * dt; eye.vy += ((ly / d * far - eye.y) * 190 - eye.vy * 13) * dt
    eye.x = clamp(eye.x + eye.vx * dt, -far, far); eye.y = clamp(eye.y + eye.vy * dt, -far, far); this.pupils.position.set(eye.x, eye.y, 0)
    this.blink -= dt; if (this.blink < -0.13) this.blink = 1.5 + Math.random() * 5
    this.shut += ((shut || this.blink < 0 ? 1 : 0) - this.shut) * Math.min(1, dt * 28)
    this.lids.visible = this.shut > 0.04; this.lids.rotation.x = (this.shut - 1) * Math.PI; this.brows.visible = worried
  }
}

interface Fall extends Spot { vx: number; vy: number; t: number; pocket: number }
/** The balls. They roll, and each has a thin pale rim, so that it shows up on any cloth. */
export class BallsView {
  readonly root = new Group()
  private kind?: Kind
  private meshes = new Map<number, Mesh>()
  private rims = new InstancedMesh(new TorusGeometry(R * 1.01, R * 0.045, 6, 32), new MeshStandardMaterial({ color: RIM, roughness: 0.5, emissive: RIM, emissiveIntensity: 0.25 }), 16)
  /** One shape makes all the shadows. */
  private shades = new InstancedMesh(new SphereGeometry(R * 0.96, 14, 8), new MeshStandardMaterial(), 16)
  private faces = new Map<number, Face>()
  private was = new Map<number, Spot>()
  private falls = new Map<number, Fall>()
  /** How far they are drawn from where they are. It soon wears off. */
  private drift = new Map<number, Spot>()
  constructor() { this.shades.castShadow = true; this.rims.frustumCulled = this.shades.frustumCulled = false; this.root.add(this.rims, this.shades) }
  get falling() { return this.falls.size > 0 }

  show(kind: Kind) {
    if (this.kind === kind) return
    this.kind = kind; for (const b of this.meshes.values()) b.removeFromParent(); for (const f of this.faces.values()) f.root.removeFromParent(); this.meshes.clear(); this.faces.clear()
    for (let id = 0; id <= (kind === 'uk' ? 15 : 9); id++) { const b = new Mesh(SHAPE, new MeshStandardMaterial({ map: skin(kind, id), roughness: 0.14, envMapIntensity: 0.9 })); b.receiveShadow = true; this.meshes.set(id, b); this.root.add(b) }
    for (const id of [0, kind === 'uk' ? BLACK : NINE]) { const f = new Face(id); this.faces.set(id, f); this.root.add(f.root) }
  }
  /** They have been put somewhere else, so they didn't roll there. */
  reset(turned: boolean) { this.was.clear(); this.falls.clear(); this.drift.clear(); for (const b of this.meshes.values()) { b.scale.setScalar(1); b.quaternion.copy(upright(turned)).multiply(q.setFromAxisAngle(axis.set(1, 0, 0), (Math.random() - 0.5) * 0.5)) } }
  nudge(id: number, x: number, y: number) { if (Math.hypot(x, y) > 1e-4) this.drift.set(id, { x, y }) }
  drop(b: Ball, vx: number, vy: number, pocket: number) { this.falls.set(b.id, { x: b.x, y: b.y, vx, vy, t: 0, pocket }) }

  /** The white looks where it's going, or along `angle` until it does. `look` is for the other one with a face. */
  update(balls: readonly Ball[], owed: number, dt: number, { angle, look, worried, shut, turned }: { angle: number; look: Spot; worried: boolean; shut: boolean; turned: boolean }) {
    let n = 0
    for (const b of balls) {
      const mesh = this.meshes.get(b.id)!, key = b.id === (this.kind === 'uk' ? BLACK : NINE), fall = this.falls.get(b.id), face = this.faces.get(b.id)
      let x = b.x + b.vx * owed, y = b.y + b.vy * owed, z = R, size = 1
      const drift = this.drift.get(b.id)
      if (drift) { const k = Math.exp(-dt * 9); drift.x *= k; drift.y *= k; x += drift.x; y += drift.y; if (Math.hypot(drift.x, drift.y) < 1e-4) this.drift.delete(b.id) }
      if (fall) {
        fall.t += dt
        const p = POCKETS[fall.pocket]!, pull = Math.min(1, dt * 16)
        fall.x += fall.vx * dt * 0.5 + (p.x - fall.x) * pull; fall.y += fall.vy * dt * 0.5 + (p.y - fall.y) * pull; fall.vx *= Math.exp(-dt * 14); fall.vy *= Math.exp(-dt * 14)
        x = fall.x; y = fall.y; size = 1 - clamp(fall.t / 0.3, 0, 1) * 0.35; z = R - (fall.t / 0.3) ** 2 * R * 2.4
        if (fall.t > 0.32) this.falls.delete(b.id)
      }
      const seen = b.on || this.falls.has(b.id)
      mesh.visible = seen; if (face) face.root.visible = seen
      if (!seen) { this.was.delete(b.id); continue }
      const was = this.was.get(b.id)
      if (was && !fall && !key) { const dx = x - was.x, dy = y - was.y, d = Math.hypot(dx, dy); if (d > 1e-6) mesh.quaternion.premultiply(q.setFromAxisAngle(axis.set(-dy / d, dx / d, 0), d / BALL)); else if (this.kind === 'nine' && b.id) mesh.quaternion.slerp(upright(turned), 1 - Math.exp(-dt * 5)) } // so that you can read them
      this.was.set(b.id, { x, y })
      mesh.position.set(x * K, y * K, z); mesh.scale.setScalar(size)
      if (key) mesh.rotation.set(0, 0, 0)
      if (face) {
        const rolling = Math.hypot(b.vx, b.vy) > 0.02, to = key ? look : { x: x + (rolling ? b.vx : Math.cos(angle)), y: y + (rolling ? b.vy : Math.sin(angle)) }
        face.root.position.set(x * K, y * K, z); face.root.scale.setScalar(size); face.update(x, y, to, { worried: key && worried, shut: key && shut, turned, dt })
      }
      if (!fall) { this.rims.setMatrixAt(n, m.compose(at.set(x * K, y * K, R), q.identity(), one)); this.shades.setMatrixAt(n++, m) }
    }
    this.rims.count = this.shades.count = n; this.rims.instanceMatrix.needsUpdate = this.shades.instanceMatrix.needsUpdate = true
  }
}
