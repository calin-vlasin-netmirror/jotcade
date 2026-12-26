import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { buildSync } from 'esbuild'

// node scripts/world-replay.mjs .tmp/real-2d-1.json
// Bundle only the trusted interpreter. Generated games are always JSON data.
const [file, ...extra] = process.argv.slice(2)
assert(file && /\.json$/i.test(file) && !extra.length, 'Expected one game config JSON file')
const bundle = buildSync({
  stdin: {
    contents: "export * from './src/game2d/rules.ts'; export * from './src/game2d/resume.ts'",
    resolveDir: process.cwd(),
  },
  bundle: true, format: 'esm', write: false,
})
const { createWorld, tickWorld, replayWorld, WORLD_INPUTS } = await import(
  'data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
const data = JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, ''))
const config = data.config ?? data
const initial = createWorld(config)

// Identify the moving actor and likely goals from the game's own rules.
// All movement, collisions and scoring still go through tickWorld.
const rules = config.rules.map(rule => rule.trim())
const movement = rules.filter(rule => /\b(?:left|right|up|down|pressLeft|pressRight|pressUp|pressDown)\b/.test(rule))
const actor = movement.map(rule => rule.split(/\s/)[0]).find(id => initial.objects.some(o => o.id === id))
assert(actor, 'No starting actor with directional controls')
const startingY = initial.objects.find(o => o.id === actor).y
const axes = movement.filter(rule => rule.startsWith(actor + ' ')).join(' ')
const vertical = /\b(?:up|down|pressUp|pressDown)\b/.test(axes)
const press = /\bpress(?:Left|Right|Up|Down)\b/.test(axes)
const fire = rules.some(rule => /\b(?:action|pressAction)\b/.test(rule) && /\bspawn\b/.test(rule))
const tapFire = rules.some(rule => /\bpressAction\b/.test(rule))
const goals = new Set()
for (const rule of rules) {
  const touch = /^(\w+) +touch +(\w+)\b/.exec(rule)
  if (!touch || /\blose\b/.test(rule)) continue
  const [, first, second] = touch
  if ([first, second].includes(actor) && /\b(?:score|destroy|win)\b/.test(rule)) {
    goals.add(first === actor ? second : first)
  } else if (fire && /\bscore\b/.test(rule)) {
    for (const id of [first, second]) {
      if (config.objects.find(o => o.id === id)?.shape !== 'bolt') goals.add(id)
    }
  }
}
if (!goals.size) {
  for (const o of config.objects) if (['star', 'coin', 'diamond', 'key', 'orb'].includes(o.shape)) goals.add(o.id)
}
assert(goals.size, 'No pickup, catch or shooting target detected')

function attempt(order, route, shoot) {
  const world = createWorld(config)
  const visited = new Set()
  let tape = ''
  while (world.status === 'running') {
    const player = world.objects.find(o => o.id === actor)
    if (!player) break
    const rank = o => {
      if (order === 'first') return o.uid
      if (order === 'last') return -o.uid
      if (!vertical) return Math.abs(o.y - player.y)
      return Math.hypot(o.x - player.x, o.y - player.y)
    }
    const targets = world.objects.filter(o => o !== player && goals.has(o.id) && !visited.has(o.uid))
    const target = targets.sort((a, b) => rank(a) - rank(b))[0]
    let mask = shoot && (!tapFire || world.tick % 2 === 0) ? 16 : 0
    if (target && route !== 'fixed' && (!press || world.tick % 2 === 0)) {
      // Estimate travel time from an actual shot. Following the current
      // target position alone can leave every bolt trailing a moving drone.
      const bolt = route === 'lead' && world.objects.find(o => o.shape === 'bolt' && o.vy)
      const flight = bolt ? Math.max(0, (target.y - player.y) / bolt.vy) : 0
      const dx = target.x + Math.round(flight * target.vx) - player.x
      const dy = target.y - player.y
      const moveX = Math.abs(dx) * 2 >= (shoot ? target.w : target.w + player.w)
      const moveY = vertical && Math.abs(dy) * 2 >= target.h + player.h
      if (moveX && !(route === 'y' && moveY)) mask |= dx < 0 ? 1 : 2
      if (moveY && !(route === 'x' && moveX)) mask |= dy < 0 ? 4 : 8
    }
    const before = world.score
    tickWorld(world, mask)
    // These horizontal catch and shoot scenarios require a stationary lane.
    // A scoring rule that resets the paddle instead of the gem can still win.
    if (!vertical) {
      assert.equal(player.y, startingY, 'Player left the starting lane at tick ' + world.tick +
        ' (score ' + before + ' -> ' + world.score + ')')
    }
    tape += WORLD_INPUTS[mask]
    // Some pickups stay on screen after their one-time reward.
    if (!shoot && target && target.alive && world.score > before &&
        Math.abs(target.x - player.x) * 2 < target.w + player.w &&
        Math.abs(target.y - player.y) * 2 < target.h + player.h) {
      visited.add(target.uid)
    }
  }
  return { tick: world.tick, status: world.status, score: world.score, tape }
}

// A bounded set of routes gives alternatives when a direct path hits a hazard.
function solve() {
  let best = 0
  for (const shoot of fire ? [true, false] : [false]) {
    const routes = vertical ? ['both', 'x', 'y'] : shoot ? ['lead', 'x', 'fixed'] : ['x']
    for (const order of ['near', 'first', 'last']) {
      for (const route of routes) {
        if (route === 'fixed' && order !== 'near') continue
        const run = attempt(order, route, shoot)
        if (run.status === 'won') return run
        best = Math.max(best, run.score)
      }
    }
  }
  throw new Error('No winning route found with these controls. Best score ' + best)
}

const { tick, status, score, tape } = solve()
assert.equal(tape.length, tick)
const checkpoint = { schema: 2, config: 'local', tick, tape }
assert.deepEqual(replayWorld(config, checkpoint, 'local'), { tick, status, score })
writeFileSync(file.replace(/\.json$/i, '.tape.json'), JSON.stringify({ tick, status, score, tape }) + '\n')
console.log('Verified winning replay', { tick, status, score })
