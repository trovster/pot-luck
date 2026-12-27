import { CircleGeometry, Color, ExtrudeGeometry, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, Path, PlaneGeometry, RingGeometry, Shape, SphereGeometry, TorusGeometry } from 'three'
import type { BufferGeometry, Material } from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { Cloth } from '../sim/Cloths.ts'
import { clamp } from '../sim/Noise.ts'
import { LINE, SPOT } from '../sim/Rules.ts'
import type { Kind } from '../sim/Rules.ts'
import { BUMPERS, CUSHIONS, DEEP, END, HALF, POCKETS, RULES } from '../sim/Table.ts'
import type { Spot } from '../sim/Table.ts'
import { fabric } from './Fabric.ts'
import { K, RAIL } from './Stage.ts'

const TALL = 0.46
const arc = (x: number, y: number, r: number, from: number, to: number, steps = 24): Spot[] => Array.from({ length: steps + 1 }, (_, i) => { const a = from + (to - from) * i / steps; return { x: x + Math.cos(a) * r, y: y + Math.sin(a) * r } })
const outline = <T extends Path>(points: readonly Spot[], s: T) => { points.forEach((p, i) => i ? s.lineTo(p.x * K, p.y * K) : s.moveTo(p.x * K, p.y * K)); s.closePath(); return s }
const solid = (shape: Shape, tall: number, soft: number) => new ExtrudeGeometry(shape, { depth: tall - soft, bevelThickness: soft, bevelSize: soft, bevelOffset: -soft, bevelSegments: 4, curveSegments: 1 })

interface Bumper { root: Group; hit: number; out: number; stuff: MeshStandardMaterial }

/** The table you see: cloth, cushions, wood, pockets and, in Crazy mode, bumpers. */
export class TableView {
  readonly root = new Group()
  private cloth = fabric('felt', '#fff', { tile: 5, roughness: 1, envMapIntensity: 0.3 })
  private edge = fabric('felt', '#fff', { tile: 0.5, roughness: 1, envMapIntensity: 0.3 })
  private marks: Record<Kind, Mesh>
  private bumpers: Bumper[]
  private crazy = false

  constructor() {
    const add = (shapes: BufferGeometry[], stuff: Material, cast = true, to: Group = this.root) => { const o = new Mesh(shapes.length > 1 ? mergeGeometries(shapes)! : shapes[0], stuff); o.castShadow = cast; o.receiveShadow = true; to.add(o); return o }
    const w = (HALF + DEEP) * 2 * K, h = (END + DEEP) * 2 * K, bed = new PlaneGeometry(w, h), uv = bed.attributes.uv!; for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) * h / w)
    add([bed], this.cloth, false)
    // The wood goes round the cushions and behind each pocket.
    const x = HALF + DEEP, y = END + DEEP, r = 0.05, X = HALF + RAIL, Y = END + RAIL
    const wood = outline([...arc(X - r, -Y + r, r, -Math.PI / 2, 0), ...arc(X - r, Y - r, r, 0, Math.PI / 2), ...arc(-X + r, Y - r, r, Math.PI / 2, Math.PI), ...arc(-X + r, -Y + r, r, Math.PI, Math.PI * 1.5)], new Shape())
    const round = (p: typeof POCKETS[number]) => { const ex = x - Math.abs(p.x), a = -Math.acos(ex / p.hole), b = p.y ? Math.PI - Math.asin((y - Math.abs(p.y)) / p.hole) : -a, points = arc(0, 0, p.hole, a, b); const sx = Math.sign(p.x), sy = Math.sign(p.y) || 1, turned = points.map(q => ({ x: p.x + q.x * sx, y: p.y + q.y * sy })); return sx * sy > 0 ? turned : turned.reverse() }
    const at = (sx: number, sy: number) => round(POCKETS.find(p => Math.sign(p.x) === sx && Math.sign(p.y) === sy)!)
    wood.holes.push(outline([...at(1, -1), ...at(1, 0), ...at(1, 1), ...at(-1, 1), ...at(-1, 0), ...at(-1, -1)], new Path()))
    const frame = solid(wood, TALL + 0.08, 0.08), grain = frame.attributes.uv!, place = frame.attributes.position!; for (let i = 0; i < grain.count; i++) grain.setXY(i, place.getY(i) / 9, place.getX(i) / 5)
    add([frame], fabric('wood', '#8a4a22', { roughness: 0.38 }))
    add(CUSHIONS.map(c => solid(outline(c[1]!.x * c[2]!.y - c[2]!.x * c[1]!.y > 0 ? c : [...c].reverse(), new Shape()), TALL, 0.12)), this.edge)
    add(POCKETS.map(p => new CircleGeometry(p.hole * K, 32).translate(p.x * K, p.y * K, 0.02)), new MeshBasicMaterial({ color: '#080606' }), false)
    add(POCKETS.map(p => { const turn = p.y ? Math.atan2(p.y, p.x * 2) : p.x > 0 ? 0 : Math.PI, wide = p.y ? 4.1 : 3.5; return new TorusGeometry(p.hole * K, 0.085, 8, 36, wide).rotateZ(turn - wide / 2).translate(p.x * K, p.y * K, TALL + 0.1) }), new MeshStandardMaterial({ color: '#d9a441', metalness: 0.9, roughness: 0.3, envMapIntensity: 2 }))
    const dots = [-3, -2, -1, 1, 2, 3].flatMap(n => [-1, 1].map(s => [s * (HALF + (DEEP + RAIL) / 2), n / 4])).concat([-1, 0, 1].flatMap(n => [-1, 1].map(s => [n / 4, s * (END + (DEEP + RAIL) / 2)])))
    add(dots.map(([a, b]) => new CircleGeometry(0.075, 12).translate(a! * K, b! * K, TALL + 0.085)), new MeshStandardMaterial({ color: '#fff3dc', roughness: 0.3 }), false)

    const chalk = new MeshBasicMaterial({ color: '#fff3dc', transparent: true, opacity: 0.5, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }), line = new PlaneGeometry(K, 0.05).translate(0, LINE * K, 0.005), spot = new CircleGeometry(0.07, 14).translate(0, SPOT * K, 0.006)
    this.marks = { uk: add([line.clone(), new RingGeometry(0.17 * K - 0.05, 0.17 * K, 40, 1, Math.PI, Math.PI).translate(0, LINE * K, 0.005), spot.clone()], chalk, false), nine: add([line, spot], chalk, false) }

    this.bumpers = BUMPERS.map((b, i) => {
      const root = new Group(), stuff = fabric('felt', '#f2b53a', { tile: 0.5, emissive: new Color('#f2b53a'), emissiveIntensity: 0 }), side = !!b.y && !b.x, s = Math.sign(side ? b.y : b.x), cut = RULES.round - RULES.out - DEEP, wide = Math.acos(cut / RULES.round)
      // A round cushion, cut straight where the wood starts. Its middle is under the wood.
      add([solid(outline(arc(0, 0, RULES.round, Math.PI - wide, Math.PI + wide), new Shape()), TALL + 0.16, 0.2)], stuff, true, root)
      const button = add([new SphereGeometry(0.1, 12, 8).scale(1, 1, 0.6)], new MeshStandardMaterial({ color: '#8f1f2c', roughness: 0.5 }), false, root); button.position.set(-0.68, 0, TALL + 0.16)
      root.rotation.z = side ? s * Math.PI / 2 : s > 0 ? 0 : Math.PI; root.position.set(b.x * K, b.y * K, 0); root.name = `bumper ${i}`; this.root.add(root)
      return { root, hit: 0, out: 0, stuff }
    })
  }
  show(cloth: Cloth) { this.cloth.color.set(cloth.color).multiplyScalar(1.12); this.edge.color.set(cloth.color).multiplyScalar(0.8) }
  set(kind: Kind, crazy: boolean) { this.marks.uk.visible = kind === 'uk'; this.marks.nine.visible = kind === 'nine'; this.crazy = crazy }
  bump(i: number) { this.bumpers[i]!.hit = 1 }
  update(dt: number, calm: boolean) {
    const to = this.crazy ? 1 : 0
    for (const b of this.bumpers) {
      b.hit = Math.max(0, b.hit - dt * 2.6); b.out = calm ? to : clamp(b.out + (to ? dt : -dt) * 4, 0, 1)
      const t = 1 - b.hit, squash = Math.sin(t * 22) * b.hit * b.hit * 0.25, u = b.out - 1, spring = 1 + 2.7 * u ** 3 + 1.7 * u * u // a little too far, and back
      b.root.visible = b.out > 0; b.stuff.emissiveIntensity = b.hit * b.hit * 0.8
      b.root.scale.set(1 + squash, 1 - squash * 0.35, 1).multiplyScalar(Math.max(0.01, spring))
    }
  }
}
