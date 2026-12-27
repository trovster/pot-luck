// The moment on the social card. scripts/artwork.mjs runs this in the game: a cue lined up on a red, and the black watching it come.
const g = game, wait = ms => new Promise(r => setTimeout(r, ms))
document.querySelectorAll('#hud, #title, .top, #splash, #status').forEach(e => { e.style.display = 'none' })
Object.assign(g, { who: 'friend', kind: 'uk', crazy: false }); g.lay({ id: 'green', name: '', color: '#12895a' }); g.begin(); await wait(900); cancelAnimationFrame(g.request)
const at = { 0: [-0.06, 0.12], 8: [0.13, 0.52], 1: [0.33, 0.83], 2: [-0.32, 0.36], 3: [-0.12, 0.72], 9: [0.32, 0.3], 10: [-0.36, 0.8], 11: [0.06, 0.88], 4: [0.05, 0.36], 12: [-0.18, 0.47] }
for (const b of g.table.balls) { const p = at[b.id]; b.on = !!p; if (p) { b.x = p[0]; b.y = p[1] } }
Object.assign(g.frame, { mine: 'red', opening: false, hand: undefined }); g.balls.reset(g.stage.turned); g.hinted = undefined
const red = at[4], w = at[0]; g.angle = Math.atan2(red[1] - w[1] - 0.012, red[0] - w[0] + 0.02); g.power = 0.3; g.since = 9
for (let i = 0; i < 60; i++) g.tick(1 / 120)
const logo = new Image(); logo.src = 'assets/ui/logo.webp?' + Date.now()
logo.style.cssText = 'position:absolute;left:74%;top:50%;translate:-50% -50%;width:540px;height:auto;filter:drop-shadow(0 12px 22px rgb(0 0 0 / 0.5))'
document.getElementById('app').append(logo); await logo.decode()
