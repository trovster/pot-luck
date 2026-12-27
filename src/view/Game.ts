import { LoadingManager } from 'three'
import { Haptics } from '../Haptics.ts'
import { Input } from '../Input.ts'
import { Meeting } from '../Meeting.ts'
import { Sound } from '../Sound.ts'
import { PLAYERS, readCloth, readCrazy, readKind, readMuted, readWho, saveCloth, saveCrazy, saveKind, saveMuted, saveWho } from '../Storage.ts'
import type { Who } from '../Storage.ts'
import { EXCUSES, again, remark, toldBack } from '../lines.ts'
import type { When } from '../lines.ts'
import { CLOTHS, WHITE, colorOf } from '../sim/Cloths.ts'
import type { Cloth } from '../sim/Cloths.ts'
import { follow, settled, understand } from '../sim/Duel.ts'
import type { Message, Settled, Start } from '../sim/Duel.ts'
import { clamp, lerp, smooth } from '../sim/Noise.ts'
import { BLACK, Frame, GAMES, NINE, rack } from '../sim/Rules.ts'
import type { Kind, Shot, Side } from '../sim/Rules.ts'
import { RIVALS, find, powerAt, slip, speedAt } from '../sim/Shots.ts'
import type { Level, Plan, Player } from '../sim/Shots.ts'
import { BALL, POCKETS, STEP, Table, trace } from '../sim/Table.ts'
import type { Ball, Contact, Spot } from '../sim/Table.ts'
import { BallsView } from './Balls.ts'
import { Cue } from './Cue.ts'
import { Effects } from './Effects.ts'
import { loadFabrics } from './Fabric.ts'
import { Stage } from './Stage.ts'
import { TableView } from './TableView.ts'
import { Whip, above } from './Whip.ts'

type State = 'title' | 'meeting' | 'playing' | 'paused' | 'results'
const IDS = ['kinds', 'cloths', 'cloth-line', 'who', 'who-line', 'crazy', 'go', 'pause', 'hint', 'meter', 'mark', 'rail', 'remark', 'help', 'status', 'end', 'verdict', 'rules', 'again', 'home', 'resume', 'leave', 'mute', 'hud', 'multiplayer', 'meeting-leave'] as const
/** Vibration: milliseconds on, off, on… */
const FEEL = { shoot: [16], pot: [30, 40, 20], foul: [90, 40, 60], bump: [20] }
/** The computer: seconds to think, to line up and to pull back. */
const BOT = { think: 0.45, line: 0.9, pull: 0.55 }
/** The keyboard: how fast the cue turns, and how long full power takes. */
const KEYS = { slow: 0.12, fast: 1.3, fine: 0.035, power: 1.5, move: 0.5 }
const TOWARDS = Math.PI / 2
const dice = () => Math.floor(Math.random() * 1e9)

export class Game {
  static async create(app: HTMLElement, progress: (part: number) => void, ready: () => void) {
    const manager = new LoadingManager()
    const loaded = new Promise<void>((done, fail) => {
      manager.onProgress = (_, now, all) => progress(now / all * 0.9)
      manager.onLoad = done; manager.onError = url => fail(new Error(`Couldn't load ${url}`))
    })
    loadFabrics(manager)
    await Promise.all([loaded, document.fonts.load('900 36px "Fraunces Variable"')])
    const game = new Game(app)
    await game.stage.renderer.compileAsync(game.stage.scene, game.stage.camera)
    progress(1); game.start(ready)
    return game
  }

  readonly stage: Stage
  readonly input: Input
  table!: Table
  frame!: Frame
  private app: HTMLElement
  private view = new TableView()
  private balls = new BallsView()
  private cue = new Cue()
  private effects = new Effects()
  private whip = new Whip()
  private sound?: Sound
  private haptics: Haptics
  private options = new URLSearchParams(location.search)
  private calm = matchMedia('(prefers-reduced-motion: reduce)')
  private state: State = 'title'
  private kind: Kind = readKind()
  private who = readWho()
  private cloth: Cloth = readCloth()
  private crazy = readCrazy()
  private muted = readMuted()
  private games = 0
  /** Who is on the other side of this frame, which might be somebody else's device. */
  private foe: Who | 'link' = this.who
  /** Which side you are. Whoever joins somebody else's frame is the second. */
  private me: Side = 0
  private shown = this.cloth
  private meeting: Meeting
  private round = 0
  private shots = 0
  /** What the other device has said, until this one gets to it. */
  private inbox: Message[] = []
  /** Where the other player is pointing their cue. */
  private theirs?: { angle: number; power: number; x: number; y: number }
  private theirSpeed?: number

  private phase: 'aim' | 'strike' | 'roll' | 'look' | 'over' = 'aim'
  private owed = 0
  private time = 0
  private last = 0
  /** Seconds since this phase started. */
  private since = 0
  private angle = TOWARDS
  private power = 0
  private turnRate = 0
  private plan?: Plan & { fromAngle: number; from: Spot }
  /** What the hint button found. */
  private hinted?: Plan
  private before: Ball[] = []
  private shot: Shot = { potted: [] }
  /** How close the ball that was hit got to a pocket. */
  private close = 9
  private breaking = false
  private struck = 0
  /** The last excuse that you gave. */
  private excuse = ''
  private saying = 0
  private pull = 0
  private jolt = 0
  private helped = false
  private controller = new AbortController()
  private request = 0
  private stats?: HTMLElement
  private pacing = { time: 0, frames: 0 }
  private ui: Record<(typeof IDS)[number], HTMLElement>

  private constructor(app: HTMLElement) {
    this.app = app
    this.ui = Object.fromEntries(IDS.map(id => [id, document.getElementById(id)!])) as typeof this.ui
    const canvas = app.querySelector<HTMLCanvasElement>('#scene')!, { options, ui } = this
    this.stage = new Stage(canvas)
    this.stage.scene.add(this.view.root, this.whip.root, this.effects.root, this.balls.root, this.cue.root)
    above(this.effects.root, this.balls.root, this.cue.root)
    this.input = new Input(ui.hud, ui.meter, {
      turn: (from, to, dt) => { if (this.mine) this.steer(from, to, dt) },
      point: at => { if (this.mine) { const t = this.stage.toTable(at.x, at.y), w = this.white; if (Math.hypot(t.x - w.x, t.y - w.y) > BALL) { this.aimAt(Math.atan2(t.y - w.y, t.x - w.x)) } } },
      grab: at => { if (!this.mine || !this.frame.hand) return false; const w = this.stage.toScreen(this.white.x, this.white.y); return Math.hypot(w.x - at.x, w.y - at.y) < Math.max(30, BALL * this.stage.scale * 1.6) },
      carry: at => { if (this.mine) { const t = this.stage.toTable(at.x, at.y); this.put(t) } }, drop: () => this.face(),
      draw: (from, to) => { if (!this.mine) return; const a = this.stage.direction(this.angle), back = -((to.x - from.x) * a.x + (to.y - from.y) * a.y); this.power = clamp((back - 6) / (Math.min(this.stage.width, this.stage.height) * 0.32), 0, 1); this.helped = true },
      meter: p => { if (this.mine) { this.power = clamp(p, 0, 1); this.helped = true } },
      shoot: () => { if (this.mine && this.power > 0.03) this.strike(); else this.power = 0 }, cancel: () => { this.power = 0 },
      hint: () => this.hint(), pause: () => (this.state === 'paused' ? this.resume() : this.pause()), mute: () => this.mute(), touched: () => app.classList.add('touch'),
    })
    this.haptics = new Haptics(ui.hud)
    this.meeting = new Meeting({ show: () => this.show('meeting'), open: hosting => { if (hosting) this.host() }, gone: () => this.home(), fast: numbers => this.watch(numbers), sure: m => this.obey(understand(m as Message)) })
    if (matchMedia('(pointer: coarse)').matches || options.has('touch')) app.classList.add('touch')

    // Dev options, for looking at things.
    this.kind = GAMES.find(g => g.id === options.get('rules'))?.id ?? this.kind; this.who = PLAYERS.find(l => l === options.get('level')) ?? this.who; this.cloth = CLOTHS.find(c => c.id === options.get('cloth')) ?? this.cloth
    if (options.has('crazy')) this.crazy = true
    if (options.has('stats')) { this.stats = document.createElement('div'); this.stats.className = 'stats'; app.append(this.stats) }

    this.choices()
    const { signal } = this.controller, on = (el: HTMLElement, act: () => void) => { el.addEventListener('click', () => { this.wake(); act() }, { signal }); this.haptics.button(el) }
    on(ui.go, () => this.begin()); on(ui.again, () => { if (!this.meeting.busy) this.begin(); else if (this.meeting.hosting) this.host(); else this.meeting.sure({ again: true } satisfies Message) }); on(ui.home, () => this.home()); on(ui.leave, () => this.home()); on(ui.resume, () => this.resume()); on(ui.mute, () => this.mute()); on(ui.pause, () => this.pause()); on(ui.hint, () => { this.hint(); ui.hint.blur() })
    on(ui.multiplayer, () => this.meeting.call()); on(ui['meeting-leave'], () => this.home())
    for (const type of ['keydown', 'pointerup', 'click'] as const) addEventListener(type, () => this.wake(), { signal })
    addEventListener('blur', () => { if (this.meeting.busy) { this.input.clear(); this.power = 0 } else this.pause() }, { signal }) // two windows can't both be in front
    addEventListener('pagehide', () => { if (this.meeting.busy) this.home() }, { signal }); addEventListener('hashchange', () => this.meeting.arrive(), { signal })
    document.addEventListener('visibilitychange', () => { if (document.hidden) { this.pause(); this.sound?.setActive(false) } else this.sound?.setActive(this.state !== 'paused') }, { signal })
    ui.mute.setAttribute('aria-pressed', String(this.muted))

    this.view.show(this.cloth); this.fit(); this.home()
    if (options.has('balls')) this.begin(); this.meeting.arrive()
  }

  private start(ready: () => void) {
    this.last = performance.now()
    let first = true
    const loop = (now: number) => {
      this.request = requestAnimationFrame(loop)
      const ms = now - this.last; this.last = now
      this.tick(clamp(ms / 1000, 0, 0.1))
      if (first) { first = false; ready() } else this.stage.pace(ms)
      if (this.stats) this.count(ms)
    }
    this.request = requestAnimationFrame(loop)
  }
  private count(ms: number) {
    const p = this.pacing, { info } = this.stage.renderer
    p.time += ms; p.frames++
    if (p.time > 500) { this.stats!.textContent = `${Math.round(p.frames / p.time * 1000)} fps  ${info.render.calls} calls  ${Math.round(info.render.triangles / 1000)}k triangles`; p.time = p.frames = 0 }
  }

  // The opening screen

  private choices() {
    const { ui } = this, radio = (group: string, value: string, checked: boolean, to: HTMLElement, pick: () => void) => {
      const label = document.createElement('label'), input = document.createElement('input')
      input.type = 'radio'; input.name = group; input.value = value; input.checked = checked; label.append(input); to.append(label)
      input.addEventListener('change', () => { this.wake(); this.sound?.tap(); pick(); this.describe() })
      return label
    }
    for (const g of GAMES) radio('kind', g.id, g.id === this.kind, ui.kinds, () => { this.kind = g.id; if (!this.options.has('rules')) saveKind(g.id); this.demo() }).append(g.name)
    for (const c of CLOTHS) { const swatch = document.createElement('i'), name = document.createElement('span'); swatch.style.background = c.color; name.className = 'unseen'; name.textContent = c.name; radio('cloth', c.id, c === this.cloth, ui.cloths, () => this.lay(c)).append(swatch, name) }
    for (const who of PLAYERS) radio('who', who, who === this.who, ui.who, () => { this.who = who; if (!this.options.has('level')) saveWho(who); this.demo() }).append(who === 'friend' ? 'Friend' : who === 'nobody' ? 'Nobody' : RIVALS[who].name)
    const crazy = ui.crazy as HTMLInputElement
    crazy.checked = this.crazy; crazy.addEventListener('change', () => { this.crazy = crazy.checked; if (!this.options.has('crazy')) saveCrazy(this.crazy); this.wake(); this.sound?.toggle(this.crazy); this.demo() })
    this.describe()
  }
  private describe() { const { ui, who } = this; ui['cloth-line'].textContent = `${this.cloth.name}. ${GAMES.find(g => g.id === this.kind)!.line}`; ui['who-line'].textContent = who === 'friend' ? 'Taking turns. Taking sides.' : who === 'nobody' ? 'Practice. No fouls, no witnesses.' : RIVALS[who].line }
  private lay(cloth: Cloth) { this.cloth = cloth; if (!this.options.has('cloth')) saveCloth(cloth); this.spread(cloth) }
  /** The tablecloth trick: the old one goes, and everything on it stays where it was. */
  private spread(cloth: Cloth) {
    if (cloth === this.shown) return
    this.whip.start(this.stage, [this.effects.root, this.balls.root, this.cue.root], this.calm.matches); this.cue.hide()
    this.shown = cloth; this.view.show(cloth); this.sound?.whip()
  }
  /** Two computer players, behind the choices. */
  private demo() { this.foe = this.who; this.me = 0; this.play({ first: Math.random() < 0.5 ? 0 : 1 }) }
  private play({ kind = this.kind, crazy = this.crazy, seed = dice(), first = 0, practice = false }: Partial<Start> & { practice?: boolean }) {
    this.frame = new Frame(kind, { practice, first }); this.breaking = true; this.excuse = ''; this.inbox = []; this.shots = 0
    this.deal(seed, crazy); this.view.set(kind, crazy); this.startTurn()
  }
  private deal(seed: number, crazy: boolean) { const { kind } = this.frame; this.table = new Table(rack(kind, seed), crazy); this.balls.show(kind); this.balls.reset(this.stage.turned); this.effects.clear(); this.effects.cut() }
  /** Most of them have gone already. */
  private thin(few: number) {
    const { frame, table } = this
    frame.opening = this.breaking = false; frame.hand = undefined; if (frame.kind === 'uk') frame.mine = 'red'
    for (const b of table.balls) { const n = b.id === BLACK && frame.kind === 'uk' ? 0 : b.id > 8 ? b.id - 8 : b.id; if (b.id && n > few) b.on = false; else if (b.id) { b.x = Math.sin(b.id) * 0.36; b.y = Math.cos(b.id * 3) * 0.8 } }
    this.startTurn()
  }
  private show(state: State) { this.state = state; this.app.dataset.state = state }
  private home() { this.meeting?.close(); this.games = 0; this.spread(this.cloth); this.show('title'); this.hush(); this.demo(); this.sound?.setActive(true); this.input.clear() }

  // Playing

  private get white() { return this.table.balls[0]! }
  /** Whether it's somebody's turn who is holding this device. */
  private get mine() { return this.state === 'playing' && this.phase === 'aim' && !this.player(this.frame.turn) && (this.foe !== 'link' || this.frame.turn === this.me) }
  private player(side: Side): Player | undefined { return this.state === 'title' ? RIVALS[side ? this.level : 'medium'] : side && (this.foe === 'easy' || this.foe === 'medium' || this.foe === 'hard') ? RIVALS[this.foe] : undefined }
  private get level(): Level { return this.who === 'friend' || this.who === 'nobody' ? 'medium' : this.who }
  /** Whether this side is somebody holding this device. */
  private yours(side: Side) { return side === this.me || this.foe === 'friend' }

  private begin() { const few = Number(this.options.get('balls')); this.foe = this.who; this.me = 0; this.kickOff({ first: this.games % 2 ? 1 : 0, practice: this.who === 'nobody' }); if (few > 0) this.thin(few) }
  private kickOff(how: Parameters<Game['play']>[0]) {
    this.games++; this.show('playing'); this.play(how); this.helped = false
    this.input.clear(); this.sound?.setActive(true); this.say('first'); (document.activeElement as HTMLElement | null)?.blur()
    this.ui.rules.textContent = this.frame.practice ? 'Practice: pot them all, in any order.' : this.frame.kind === 'uk' ? 'Pot all of yours, then the black. A foul gives the other side two shots.' : 'Always hit the lowest number first. Whoever pots the 9 wins. After a foul, the white can go anywhere.'
  }
  /** With two devices, whatever one does happens to both, so each tells the other unless that's who said so. */
  private pause(tell = true) { this.input.clear(); this.power = 0; if (this.state !== 'playing' || this.phase === 'over') return; if (tell) this.meeting.sure({ pause: true } satisfies Message); this.haptics.stop(); this.show('paused'); this.sound?.setActive(false); this.ui.resume.focus({ preventScroll: true }) }
  private resume(tell = true) { if (this.state !== 'paused') return; if (tell) this.meeting.sure({ pause: false } satisfies Message); this.show('playing'); this.input.clear(); this.sound?.setActive(true); (document.activeElement as HTMLElement | null)?.blur(); if (this.meeting.busy && document.hidden) this.pause() }

  // Two devices

  /** Whoever showed the code starts every frame, on their table. */
  private host() {
    const start: Start = { round: ++this.round, kind: this.kind, cloth: this.cloth.id, crazy: this.crazy, seed: dice(), first: this.games % 2 ? 1 : 0 }
    this.meeting.sure({ start } satisfies Message); this.join(start, 0)
  }
  private join(start: Start, me: Side) { this.foe = 'link'; this.me = me; this.round = start.round; this.spread(CLOTHS.find(c => c.id === start.cloth) ?? this.cloth); this.kickOff(start) }
  private obey(m: Message) {
    if (m.pause !== undefined) { if (m.pause) this.pause(false); else this.resume(false) }
    if (m.again && this.meeting.hosting && this.phase === 'over') this.host()
    if (m.start && !this.meeting.hosting) this.join(m.start, 1)
    if (m.strike || m.settled) this.inbox.push(m)
  }
  /** Numbers that might be late or lost: where the other player is aiming. */
  private watch([round, shots, angle, power, x, y]: number[]) { if (round === this.round && shots === this.shots && [angle, power, x, y].every(Number.isFinite)) this.theirs = { angle: angle!, power: clamp(power!, 0, 1), x: x!, y: y! } }
  /** The other player's cue, on this device. */
  private mirror(dt: number) {
    const { theirs, white, frame, table } = this, k = 1 - Math.exp(-dt * 18), next = this.inbox[0]?.strike
    if (theirs) { this.angle += Math.atan2(Math.sin(theirs.angle - this.angle), Math.cos(theirs.angle - this.angle)) * k; this.power += (theirs.power - this.power) * k; if (frame.hand && frame.allows(table.balls, theirs)) { white.x += (theirs.x - white.x) * k; white.y += (theirs.y - white.y) * k } }
    if (!next) return
    this.inbox.shift(); this.angle = next.angle; if (frame.hand && frame.allows(table.balls, next)) { white.x = next.x; white.y = next.y }
    this.theirSpeed = next.speed; this.power = powerAt(next.speed); this.strike()
  }

  /** Sound can only start inside a press. */
  private wake() { try { this.sound ??= new Sound(this.muted) } catch { return } if (this.state !== 'paused') this.sound.setActive(true) }
  private mute() { this.muted = !this.muted; saveMuted(this.muted); this.wake(); this.sound?.setMuted(this.muted); this.ui.mute.setAttribute('aria-pressed', String(this.muted)) }

  private startTurn() {
    const { frame, table } = this, player = this.player(frame.turn)
    this.phase = 'aim'; this.since = this.power = this.owed = 0; this.shots++; this.hinted = this.plan = this.theirs = this.theirSpeed = undefined; this.face()
    if (player) { const plan = slip(find(frame, table.balls, { ...player, crazy: table.crazy }), player, Math.random); this.plan = { ...plan, fromAngle: this.angle, from: { x: this.white.x, y: this.white.y } } }
    this.tell()
  }
  /** Points the cue at the nearest ball that can be hit. */
  private face() {
    const { white: w, table: { balls } } = this, legal = this.frame.legal(balls), near = balls.filter(b => legal.includes(b.id)).map(b => ({ b, a: Math.atan2(b.y - w.y, b.x - w.x), d: Math.hypot(b.x - w.x, b.y - w.y) })).sort((a, b) => a.d - b.d)
    this.angle = (near.find(n => legal.includes(trace(balls, w, n.a, this.table.crazy).hit?.id ?? -1)) ?? near[0])?.a ?? TOWARDS
  }
  private aimAt(angle: number) { this.angle = angle; this.helped = true }
  /** Turns the cue with a finger, more finely when it's further from the white, or slow. */
  private steer(from: Spot, to: Spot, dt: number) {
    const w = this.stage.toScreen(this.white.x, this.white.y), x = to.x - w.x, y = to.y - w.y, r = Math.max(90, Math.hypot(x, y)), dx = to.x - from.x, dy = to.y - from.y, d = Math.hypot(x, y) || 1
    const across = (x * dy - y * dx) / d, fine = 0.25 + 0.75 * smooth(30, 350, Math.hypot(dx, dy) / dt)
    this.aimAt(this.angle - across / r * fine) // y goes down on the screen, and up on the table
  }
  /** Puts the white here, or as near as it can go. */
  private put(at: Spot) { const { frame, table, white } = this; for (const p of [at, { x: at.x, y: Math.min(at.y, frame.hand === 'line' ? -0.6 : 1) }, { x: clamp(at.x, -0.4624, 0.4624), y: clamp(at.y, -0.9624, frame.hand === 'line' ? -0.6 : 0.9624) }]) if (frame.allows(table.balls, p)) { white.x = p.x; white.y = p.y; this.hinted = undefined; return } }

  private hint() {
    if (!this.mine) return
    const { frame, table } = this, still = Object.assign(Object.create(Object.getPrototypeOf(frame)) as Frame, frame, { hand: undefined })
    this.hinted = find(still, table.balls, { thinks: 14, leaves: true, crazy: table.crazy }); this.sound?.chalk()
    if (this.hinted.pocket === undefined && !frame.opening) this.say('nothing')
  }
  private strike() { this.phase = 'strike'; this.since = 0; this.struck = this.power }
  private shoot() {
    const { table, power } = this, speed = this.plan?.speed ?? this.theirSpeed ?? speedAt(power), mine = this.yours(this.frame.turn)
    this.before = table.balls.map(b => ({ ...b })); this.shot = { potted: [] }; this.close = 9; this.phase = 'roll'; this.since = 0; this.owed = 0; this.power = 0
    if (mine) this.meeting.sure({ strike: { angle: this.angle, speed, x: this.white.x, y: this.white.y } } satisfies Message)
    table.shoot(this.angle, speed); if (this.state === 'playing') { this.sound?.cue(speed); if (mine) this.haptics.play(FEEL.shoot) }
    this.hush(true)
  }
  private hear(c: Contact) {
    const playing = this.state === 'playing', sound = playing ? this.sound : undefined, { shot, effects } = this, calm = this.calm.matches
    if (c.type === 'knock') { if (!c.a) shot.first ??= c.b; sound?.click(c.speed); if (c.speed > 2.2 && !calm) effects.hit(c.x, c.y, c.nx, c.ny, clamp(c.speed / 6, 0, 1) * 0.6, ['#ffffff', '#ffe9a8']); if (playing && !c.a && c.speed > 0.5) this.haptics.play([Math.round(6 + c.speed * 4)]) }
    else if (c.type === 'cushion') { if (c.speed > 0.08) sound?.cushion(c.speed) }
    else if (c.type === 'bump') { sound?.bumper(c.bumper, c.speed); this.view.bump(c.bumper); if (playing) { this.jolt = 0.3; this.haptics.play(FEEL.bump) } }
    else { shot.potted.push(c.id); this.balls.drop(this.table.balls[c.id]!, c.vx, c.vy, c.pocket); sound?.pot(c.speed); if (playing) this.haptics.play(c.id ? FEEL.pot : FEEL.foul); if (!c.id) effects.cut() }
  }
  /** Everything has stopped. Whoever took the shot says how it ended. */
  private judge() {
    const { frame, table, before } = this, { turn, kind } = frame, was = this.breaking, had = frame.legal(before), playing = this.state === 'playing'
    let next = dice()
    if (this.foe === 'link' && playing) {
      if (turn === this.me) this.meeting.sure({ settled: settled(table.balls, this.shot, next) } satisfies Message)
      else { const end = this.inbox[0]?.settled; if (!end) return; this.inbox.shift(); next = end.seed; this.settle(end) }
    }
    const { shot } = this, v = frame.judge(before, table.balls, shot)
    this.breaking = false
    if (shot.potted.includes(0) || v.early && kind === 'nine') this.balls.reset(this.stage.turned)
    if (v.rerack) { this.breaking = true; this.deal(next, table.crazy) }
    if (playing) this.comment(turn, was, had, v)
    if (v.winner === undefined) { this.phase = 'look'; this.since = 0; this.tell(); return }
    if (!playing) { this.demo(); return }
    this.phase = 'over'; this.since = 0; this.tell()
    if (!this.yours(v.winner)) { this.sound?.crowd('lost'); return }
    this.sound?.crowd('won')
    const k = before.find(b => b.id === this.key)!, p = POCKETS.reduce((a, b) => Math.hypot(b.x - k.x, b.y - k.y) < Math.hypot(a.x - k.x, a.y - k.y) ? b : a)
    if (!this.calm.matches) this.effects.party(p.x, p.y, 0)
  }
  /** The other device's word is final, and it hardly ever moves anything. */
  private settle(end: Settled) {
    const { balls } = this.table, was = balls.map(b => ({ x: b.x, y: b.y, on: b.on }))
    follow(balls, end); this.shot = { first: end.first, potted: end.potted }
    balls.forEach((b, i) => { const w = was[i]!; if (w.on && b.on) this.balls.nudge(b.id, w.x - b.x, w.y - b.y) })
  }
  /** The ball that wins. */
  private get key() { return this.frame.kind === 'uk' ? BLACK : NINE }
  private comment(turn: Side, opening: boolean, had: number[], v: ReturnType<Frame['judge']>) {
    const { frame, shot } = this, you = this.yours(turn), good = shot.potted.filter(id => id), sometimes = Math.random() < 0.45
    if (v.winner !== undefined) return
    if (v.rerack) { this.say('rerack'); return }
    if (v.chose) { this.tellColour(turn, v.chose); if (you) this.sound?.crowd('pleased'); return }
    if (you && v.foul) { this.say(v.early ? 'spot' : v.foul); return }
    if (!you) { if (v.foul) this.say('theirFoul'); else if (sometimes) this.say(v.again ? 'theirPot' : 'theirMiss'); return }
    if (v.again && good.length) {
      if (frame.kind === 'uk' && !frame.practice && frame.legal(this.table.balls, turn)[0] === BLACK && had[0] !== BLACK) this.say('onBlack')
      else if (good.length > 1) this.say('double'); else if (shot.first !== good[0]) this.say('fluke'); else if (sometimes) this.say('pot')
    } else if (opening) this.say('break')
    else if (!frame.practice || sometimes) this.say(this.close < 0.095 ? 'rattle' : 'miss')
  }
  private tellColour(turn: Side, colour: string) { this.speak(this.yours(turn) ? `You’re on ${colour}s.` : `They’re on ${colour}s. You’re not.`) }

  private say(when: When) { const text = remark(when); if (EXCUSES.includes(when)) this.excuse = text; this.speak(text) }
  private speak(text: string) { const { ui } = this; ui.remark.textContent = text; ui.remark.toggleAttribute('data-show', true); this.saying = 2.4; ui.status.textContent = text }
  private hush(soon = false) { if (soon && this.saying > 0.25) { this.saying = 0.25; return } this.ui.remark.removeAttribute('data-show'); this.saying = 0 }

  /** The brass rail: a place for every ball, and whose turn it is. */
  private tell() {
    const { ui, frame, table, me } = this, { kind } = frame, { balls } = table, gone = (id: number) => !balls.find(b => b.id === id)!.on
    const place = (id: number, filled: boolean, next = false) => { const i = document.createElement('i'); if (filled) i.style.setProperty('--ball', colorOf(kind, id)); i.className = `${filled ? 'full' : ''} ${next ? 'next' : ''} ${kind === 'nine' ? 'number' : ''}`; if (kind === 'nine') { i.style.setProperty('--ball', colorOf(kind, id)); i.textContent = String(id); i.classList.toggle('gone', gone(id)); i.classList.add('full') } return i }
    const side = (s: Side) => {
      const el = document.createElement('p'), name = document.createElement('b'), turn = frame.turn === s && this.phase !== 'over', friend = this.foe === 'friend', extra = frame.turn === s && frame.shots > 1 ? `×${frame.shots}` : ''
      el.className = `side ${s === me ? 'you' : 'them'} ${turn ? 'turn' : ''}`; name.textContent = friend ? extra : `${s === me ? 'You' : 'Them'} ${extra}`; el.append(name)
      if (kind === 'uk') { const colour = frame.colour(s), ids = colour === 'red' ? [1, 2, 3, 4, 5, 6, 7] : [9, 10, 11, 12, 13, 14, 15], potted = colour ? ids.filter(gone).length : 0, row = document.createElement('span'); row.append(...ids.map((id, i) => place(id, i < potted))); if (colour) row.style.setProperty('--mine', colorOf(kind, ids[0]!)); el.append(row) }
      else if (friend) { const i = document.createElement('i'); if (turn) { i.className = 'full'; i.style.setProperty('--ball', WHITE) } el.append(i) } // the white is by whoever's turn it is
      return el
    }
    const middle = document.createElement('p'); middle.className = 'middle'
    if (kind === 'uk') middle.append(place(BLACK, gone(BLACK), frame.legal(balls)[0] === BLACK && !frame.practice)); else { const next = frame.legal(balls)[0]; middle.append(...[1, 2, 3, 4, 5, 6, 7, 8, 9].map(id => place(id, true, id === next && !frame.practice))) }
    ui.rail.className = `${kind} ${frame.practice ? 'practice' : ''}`
    if (frame.practice && kind === 'uk') { const all = document.createElement('p'); all.className = 'middle'; all.append(...[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15].map(id => { const i = place(id, gone(id)); i.style.setProperty('--mine', colorOf(kind, id)); return i })); ui.rail.replaceChildren(all) }
    else ui.rail.replaceChildren(...(frame.practice ? [middle] : [side(me), middle, side(1 - me as Side)]))
  }

  private finish() {
    const { ui, frame, foe, me, excuse, shot } = this, won = frame.winner === me, friend = foe === 'friend'
    if (frame.practice) { ui.end.textContent = 'All gone.'; ui.verdict.textContent = remark('practice') }
    else if (friend) { const colour = frame.colour(frame.winner!); ui.end.textContent = colour ? `${colour === 'red' ? 'Reds' : 'Yellows'} won.` : 'That’s the frame.'; ui.verdict.textContent = remark('friends') }
    else { ui.end.textContent = won ? 'You won.' : 'You lost.'; ui.verdict.textContent = won ? remark('won') : frame.kind === 'uk' && shot.potted.includes(BLACK) && frame.turn === me ? remark('early') : toldBack(excuse) || 'They never even gave you a go.' }
    ui.again.firstElementChild!.textContent = again(this.games); ui.home.firstElementChild!.textContent = foe === 'link' ? 'Leave' : 'Change things'
    this.hush(); this.show('results'); if (won || friend) this.sound?.win(); else this.sound?.lose()
    ui.again.focus({ preventScroll: true })
  }

  // Every frame

  private tick(dt: number) {
    const { stage, state, balls, ui, frame } = this
    if (state === 'paused') dt = 0 // still drawn, because the device might be turned
    this.time += dt; this.since += dt
    if (state !== 'paused') this.advance(dt)
    this.view.update(dt, this.calm.matches); this.effects.update(dt); this.whip.update(dt)

    const white = this.table.balls[0]!, key = this.table.balls.find(b => b.id === this.key)!, moving = this.table.moving
    const seen = this.aids()
    balls.update(this.table.balls, moving ? this.owed : 0, dt, { angle: this.angle, look: white.on ? white : { x: 0, y: 0 }, worried: seen === key.id && !this.frame.legal(this.table.balls).includes(key.id) || seen === key.id && this.phase === 'aim' && this.power > 0, shut: this.breaking && this.phase === 'roll' && this.since < 1.1, turned: stage.turned })
    if (white.on && moving && dt) this.effects.streak(white.x, white.y, Math.hypot(white.vx, white.vy) * 0.7, '#fffaf0', this.calm.matches); else if (!moving) this.effects.cut()

    if (this.saying && (this.saying -= dt) <= 0) this.hush()
    const { style } = ui.meter; style.setProperty('--power', String(this.phase === 'aim' ? this.power : 0)); ui.meter.classList.toggle('idle', !this.mine)
    ui.mark.hidden = !this.hinted || !this.mine; if (this.hinted) ui.mark.style.setProperty('--at', String(powerAt(this.hinted.speed)))
    ui.hint.toggleAttribute('disabled', !this.mine)
    const touch = this.app.classList.contains('touch'), help = !this.mine || this.since < 1.3 && !frame.hand ? '' : frame.hand && !frame.opening && this.since < 6 ? frame.hand === 'line' ? 'Drag the white, behind the line' : 'Drag the white anywhere' : this.helped ? '' : touch ? 'Drag to aim. Pull down the meter to shoot' : 'Point to aim. Hold, pull back and let go'
    ui.help.toggleAttribute('data-show', !!help && !this.saying); if (help && ui.help.textContent !== help) ui.help.textContent = help

    if (this.phase === 'over' && state === 'playing' && this.since > 1.2) this.finish()
    this.fit(dt); stage.render()
  }
  private fit(dt = 0) {
    const { stage, ui } = this, { clientWidth: w, clientHeight: h } = stage.renderer.domElement
    if (!w || !h) return
    const calm = this.calm.matches, to = this.state === 'title' ? 0 : 1, was = this.pull; this.pull = calm ? to : to > was ? Math.min(to, was + dt * 1.8) : Math.max(to, was - dt * 1.8); this.jolt = Math.max(0, this.jolt - dt * 3.2)
    const css = getComputedStyle(ui.hud), edge = (side: string) => parseFloat(css.getPropertyValue(`padding-${side}`)) || 0, k = 1 - smooth(0, 1, this.pull), wide = w > h, shake = calm ? 0 : this.jolt ** 2 * 30, turned = stage.turned
    // On the opening screen the choices cover the bottom, or the right in landscape. The table moves out of their way.
    const inset = { top: edge('top') * (1 - k), right: edge('right') * (1 - k), bottom: edge('bottom') * (1 - k), left: edge('left') * (1 - k) }
    stage.fit(w, h, inset, 1 - k * 0.06, { x: (wide ? -w * 0.2 : 0) * k + Math.sin(this.time * 71) * shake, y: (wide ? 0 : -h * 0.16) * k + Math.cos(this.time * 83) * shake })
    if (stage.turned !== turned) this.balls.reset(stage.turned)
  }

  private advance(dt: number) {
    const { input, plan, frame, table } = this
    if (this.phase === 'aim') {
      if (plan) {
        const t = this.since - BOT.think, a = smooth(0, BOT.line, t), turn = Math.atan2(Math.sin(plan.angle - plan.fromAngle), Math.cos(plan.angle - plan.fromAngle))
        if (plan.at) { this.white.x = lerp(plan.from.x, plan.at.x, smooth(0, 0.4, t + 0.3)); this.white.y = lerp(plan.from.y, plan.at.y, smooth(0, 0.4, t + 0.3)) }
        // It goes a little too far, and comes back.
        this.angle = plan.fromAngle + turn * a + Math.sin(a * Math.PI) * 0.06 * Math.sign(turn); this.power = powerAt(plan.speed) * smooth(BOT.line, BOT.line + BOT.pull, t)
        if (t > BOT.line + BOT.pull + 0.12) this.strike()
      } else if (this.foe === 'link' && !this.mine) this.mirror(dt)
      else if (this.mine) {
        const { turning, push } = input
        this.turnRate = turning ? Math.min(1, this.turnRate + dt / 1.1) : 0
        if (turning) this.aimAt(this.angle - turning * (input.finely ? KEYS.fine : lerp(KEYS.slow, KEYS.fast, this.turnRate ** 2)) * dt)
        if (input.power) { const t = this.power + dt / KEYS.power; this.power = t > 1 ? 0.04 : t; this.helped = true }
        if (frame.hand && (push.x || push.y)) { const d = this.stage.world(push.x, push.y); this.put({ x: this.white.x + d.x * KEYS.move * dt, y: this.white.y + d.y * KEYS.move * dt }) }
        if (this.foe === 'link') this.meeting.fast(this.round, this.shots, this.angle, this.power, this.white.x, this.white.y)
      }
    } else if (this.phase === 'strike') {
      const t = this.since / 0.075; this.power = this.struck * Math.max(0, 1 - t * t)
      if (t >= 1) { this.power = this.struck; this.shoot() }
    } else if (this.phase === 'roll') {
      this.owed += dt
      const contacts: Contact[] = []
      while (this.owed >= STEP && table.moving) { this.owed -= STEP; table.step(contacts); const b = this.shot.first === undefined ? undefined : table.balls.find(b => b.id === this.shot.first); if (b?.on && (b.vx || b.vy)) for (const p of POCKETS) this.close = Math.min(this.close, Math.hypot(b.x - p.x, b.y - p.y)) }
      for (const c of contacts) this.hear(c)
      if (!table.moving) { this.owed = 0; if (!this.balls.falling && this.since > 0.4) this.judge() }
    } else if (this.phase === 'look' && this.since > 0.45) this.startTurn()
  }
  /** The cue, and where the shot will go. Tells which ball it's lined up with. */
  private aids(): number | undefined {
    const { cue, frame, table: { balls }, white, phase, angle } = this
    cue.hide()
    if (phase !== 'aim' && phase !== 'strike') return
    cue.place(white, angle, this.power)
    const seen = trace(balls, white, angle, this.table.crazy), allowed = !!seen.hit && frame.legal(balls).includes(seen.hit.id)
    if (this.state === 'title' || phase === 'strike') return seen.hit?.id
    cue.line(white, seen, '#ffffff')
    if (seen.hit) {
      const { hit } = seen, d = Math.hypot(hit.x - seen.x, hit.y - seen.y), ux = (hit.x - seen.x) / d, uy = (hit.y - seen.y) / d, road = trace(balls.map(b => b.id ? b : { ...b, on: false }), hit, Math.atan2(uy, ux), this.table.crazy, hit.id), far = Math.min(road.far, 0.34)
      cue.arrive(seen); cue.target(hit, allowed); cue.line({ x: hit.x + ux * BALL, y: hit.y + uy * BALL }, { x: hit.x + ux * far, y: hit.y + uy * far }, allowed ? '#ffd35a' : '#ff6a5d')
    }
    if (this.mine) { const legal = frame.legal(balls); if (legal.length < balls.filter(b => b.on).length - 1) cue.glow(balls.filter(b => legal.includes(b.id)), 0.75 * (1 - smooth(1.2, 2.2, this.since))) }
    if (this.hinted && this.mine) { const h = this.hinted, to = trace(balls, white, h.angle, this.table.crazy); cue.place(white, h.angle, powerAt(h.speed), true); cue.line(white, to, '#7fdcff') }
    return seen.hit?.id
  }

  dispose() { this.meeting.close(); cancelAnimationFrame(this.request); this.controller.abort(); this.input.dispose(); this.stats?.remove(); for (const id of ['kinds', 'cloths', 'who'] as const) this.ui[id].querySelectorAll('label').forEach(l => l.remove()); this.stage.dispose(); this.sound?.setActive(false) }
}
