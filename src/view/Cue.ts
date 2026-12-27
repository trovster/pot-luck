import { BoxGeometry, CircleGeometry, Color, CylinderGeometry, Float32BufferAttribute, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, RingGeometry } from 'three'
import type { BufferGeometry } from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { Spot } from '../sim/Table.ts'
import { BALL } from '../sim/Table.ts'
import { R } from './Balls.ts'
import { K } from './Stage.ts'

const tinted = (g: BufferGeometry, color: string) => { const c = new Color(color), n = g.attributes.position!.count; return g.setAttribute('color', new Float32BufferAttribute(Array.from({ length: n * 3 }, (_, i) => [c.r, c.g, c.b][i % 3]!), 3)) }
/** Lying along x, with its tip at nought. */
function stick() {
  const thick = (d: number) => 0.075 + d * 0.0065, bit = (from: number, to: number, color: string) => tinted(new CylinderGeometry(thick(from), thick(to), to - from, 14).rotateZ(-Math.PI / 2).translate(-(from + to) / 2, 0, 0), color)
  return mergeGeometries([bit(0, 0.07, '#2f78c8'), bit(0.07, 0.3, '#fff8ea'), bit(0.3, 9, '#e0b069'), bit(9, 9.25, '#e9bf62'), bit(9.25, 13.6, '#4a1518'), bit(13.6, 14, '#17130f')])!
}
const m = new Matrix4(), DOTS = 90

/** The cue, and everything that shows where the shot will go. */
export class Cue {
  readonly root = new Group()
  private stick = new Mesh(stick(), new MeshStandardMaterial({ vertexColors: true, roughness: 0.32 }))
  /** The one to line yours up with. */
  private ghost = new Mesh(this.stick.geometry, new MeshBasicMaterial({ color: '#8fe3ff', transparent: true, opacity: 0.4, depthWrite: false }))
  private dots = new InstancedMesh(new CircleGeometry(0.045, 10), new MeshBasicMaterial({ transparent: true, opacity: 0.95, depthWrite: false }), DOTS)
  private outline = new Mesh(new RingGeometry(R * 0.9, R * 1.02, 32), new MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.9, depthWrite: false }))
  private ring = new Mesh(new RingGeometry(R * 1.16, R * 1.4, 36), new MeshBasicMaterial({ color: '#ffd35a', depthTest: false, transparent: true }))
  /** Not that one. */
  private cross = new Mesh(mergeGeometries([0.78, -0.78].map(a => new BoxGeometry(R * 2.5, R * 0.24, 0.02).rotateZ(a)))!, new MeshBasicMaterial({ color: '#ff4a3d', depthTest: false, transparent: true }))
  private glows = new InstancedMesh(new RingGeometry(R * 1.1, R * 1.26, 28), new MeshBasicMaterial({ color: '#ffe9a8', transparent: true, depthWrite: false }), 16)
  private n = 0
  constructor() {
    this.stick.castShadow = true; this.dots.frustumCulled = this.glows.frustumCulled = false; this.ring.renderOrder = this.cross.renderOrder = 4
    this.root.add(this.stick, this.ghost, this.dots, this.outline, this.ring, this.cross, this.glows)
  }
  hide() { for (const o of this.root.children) o.visible = false; this.n = 0 }
  /** `pull` is from 0 to 1. */
  place(at: Spot, angle: number, pull: number, ghost = false) { const s = ghost ? this.ghost : this.stick, d = (BALL + 0.012 + pull * 0.26) * K; s.visible = true; s.position.set(at.x * K - Math.cos(angle) * d, at.y * K - Math.sin(angle) * d, 0.62); s.rotation.z = angle }
  line(from: Spot, to: Spot, color: string) {
    const d = Math.hypot(to.x - from.x, to.y - from.y), many = Math.floor(d / 0.028)
    for (let i = 1; i <= many && this.n < DOTS; i++) { this.dots.setMatrixAt(this.n, m.makeTranslation((from.x + (to.x - from.x) * i * 0.028 / d) * K, (from.y + (to.y - from.y) * i * 0.028 / d) * K, 0.03)); this.dots.setColorAt(this.n++, tint.set(color)) }
    this.dots.count = this.n; this.dots.visible = this.n > 0; this.dots.instanceMatrix.needsUpdate = true; if (this.dots.instanceColor) this.dots.instanceColor.needsUpdate = true
  }
  arrive(at: Spot) { this.outline.visible = true; this.outline.position.set(at.x * K, at.y * K, 0.05) }
  target(at: Spot, allowed: boolean) { const { ring, cross } = this; ring.visible = true; cross.visible = !allowed; ring.position.set(at.x * K, at.y * K, R * 2); cross.position.copy(ring.position); ring.material.color.set(allowed ? '#ffd35a' : '#ff4a3d') }
  glow(spots: readonly Spot[], strength: number) { this.glows.visible = strength > 0; this.glows.count = spots.length; this.glows.material.opacity = strength; spots.forEach((s, i) => this.glows.setMatrixAt(i, m.makeTranslation(s.x * K, s.y * K, 0.04))); this.glows.instanceMatrix.needsUpdate = true }
}
const tint = new Color()
