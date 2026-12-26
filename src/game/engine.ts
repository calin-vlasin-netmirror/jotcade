export const runnerOptions = {
  player: ['fox'],
  scene: ['rooftops'],
  lighting: ['sunset'],
  jumpCount: [1, 2],
  speed: ['normal', 'slow', 'fast'],
  obstacles: ['normal', 'sparse'],
  collectible: ['coin'],
  pointsPerItem: [5, 10, 15, 20],
  durationSeconds: [30, 45, 60, 90, 120],
} as const

export type RunnerConfig = {
  [K in keyof typeof runnerOptions]: (typeof runnerOptions)[K][number]
} & { seed: number }

export const baseConfig: RunnerConfig = {
  player: 'fox',
  scene: 'rooftops',
  lighting: 'sunset',
  jumpCount: 1,
  speed: 'normal',
  obstacles: 'normal',
  collectible: 'coin',
  pointsPerItem: 10,
  durationSeconds: 60,
  seed: 42,
}

export function isRunnerConfig(value: unknown): value is RunnerConfig {
  if (typeof value !== 'object' || !value || Array.isArray(value)) return false
  const data = value as Record<string, unknown>
  const fields = Object.entries(runnerOptions)
  return Object.keys(data).length === fields.length + 1 &&
    Object.hasOwn(data, 'seed') && typeof data.seed === 'number' &&
    Number.isInteger(data.seed) && data.seed >= 0 && data.seed <= 2_147_483_647 &&
    fields.every(([key, options]) =>
      Object.hasOwn(data, key) && options.some(option => data[key] === option))
}

export const TICK_RATE = 60
export const START_X = 200
export const STRIDE = { slow: 4, normal: 5, fast: 6 } // pixels per tick
const FOOT_RADIUS = 12
const EDGE_GRACE = 6
const JUMP_BUFFER = 6
const JUMP_SPEED = 636 // px/s
const GRAVITY = 1440 // px/s²
// Including the first tick of gravity, a jump returns to its launch height in 52 ticks.
export const FLIGHT_TICKS = 2 * JUMP_SPEED * TICK_RATE / GRAVITY - 1

export type Roof = { x: number; end: number; y: number }
export type Coin = { x: number; y: number; collected: boolean }
export type Input = { left?: boolean; right?: boolean; jump?: boolean }
export type RunSource = 'demo' | 'test' | 'preview'
export type RoundEvent = {
  type: 'start' | 'win' | 'loss'
  source: RunSource
  tick: number
  score: number
}
export type Run = {
  config: RunnerConfig
  source: RunSource
  status: 'running' | 'paused' | 'won' | 'lost'
  tick: number
  x: number
  y: number
  vy: number
  grounded: boolean
  jumps: number
  edgeGrace: number
  jumpBuffer: number
  score: number
  roofs: Roof[]
  coins: Coin[]
  nextRoof: number
  nextCoin: number
  /** Per tick: 0/1/2 for left/neutral/right, plus 3 for an executed jump. */
  moves: number[]
  finishX: number
  events: RoundEvent[]
}

// Construct the route in auto-run ticks so the same timing works at each speed.
function buildCourse(config: RunnerConfig) {
  const stride = STRIDE[config.speed]
  const xAt = (tick: number) => START_X + tick * stride
  const duration = config.durationSeconds * TICK_RATE
  const finishX = xAt(duration)
  let seed = config.seed
  const random = (limit: number) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return Math.floor(seed * limit / 2 ** 32)
  }
  const roofs: Roof[] = []
  const coins: Coin[] = []
  let x = 0
  let y = 408
  let edge = 3 * TICK_RATE
  while (true) {
    const last = edge > duration - 100
    const end = last ? finishX + 960 : xAt(edge)
    roofs.push({ x, end, y })
    // Leave room to land before the next string of coins.
    for (let cx = Math.max(xAt(40), x + stride * 28);
      cx < Math.min(end - stride * 26, finishX); cx += stride * 18) {
      coins.push({ x: cx, y: y - 32, collected: false })
    }
    if (last) break

    const gap = 20 + Math.floor(7 * edge / duration) + random(4)
    const takeoff = edge - Math.floor((FLIGHT_TICKS - gap) / 2)
    for (const t of [12, 26, 40]) {
      const height = GRAVITY * t * (FLIGHT_TICKS - t) / (2 * TICK_RATE ** 2)
      coins.push({ x: xAt(takeoff + t), y: y - 32 - height, collected: false })
    }
    x = xAt(edge + gap)
    y = Math.max(384, Math.min(432, y + (random(5) - 2) * 12))
    edge += (config.obstacles === 'sparse' ? 218 : 122) + random(54)
  }
  return { roofs, coins, finishX }
}

export function createRun(config = baseConfig, source: RunSource = 'demo'): Run {
  if (!isRunnerConfig(config)) throw new Error('Unsupported runner configuration')
  const course = buildCourse(config)
  return {
    ...course, config: { ...config }, source, status: 'running',
    tick: 0, x: START_X, y: course.roofs[0].y, vy: 0, grounded: true,
    jumps: 0, edgeGrace: EDGE_GRACE, jumpBuffer: 0, score: 0, nextRoof: 0, nextCoin: 0, moves: [],
    events: [{ type: 'start', source, tick: 0, score: 0 }],
  }
}

export function pause(run: Run) {
  if (run.status === 'running') {
    run.status = 'paused'
    run.jumpBuffer = 0
  }
}

export function resume(run: Run) {
  if (run.status === 'paused') run.status = 'running'
}

/** Advance one fixed tick. Left and right are held inputs, jump is a new press. */
export function step(run: Run, input: Input = {}) {
  if (run.status !== 'running') return
  run.tick++
  if (input.jump) run.jumpBuffer = JUMP_BUFFER
  const jumped = run.jumpBuffer > 0 && run.jumps < run.config.jumpCount
  if (jumped) {
    run.vy = -JUMP_SPEED
    run.jumps++
    run.jumpBuffer = 0
  } else if (run.jumpBuffer > 0) {
    run.jumpBuffer--
  }

  // A buffered press only belongs to the replay if it actually fired. Pausing drops it.
  const pace = (input.right ? 1 : 0) - (input.left ? 1 : 0)
  run.moves.push(1 + pace + (jumped ? 3 : 0))
  run.x += STRIDE[run.config.speed] + pace
  run.vy += GRAVITY / TICK_RATE
  const nextY = run.y + run.vy / TICK_RATE
  // Movement is strictly forward. Roofs are sorted and gaps wider than both feet.
  while (run.nextRoof < run.roofs.length && run.roofs[run.nextRoof].end < run.x - FOOT_RADIUS) run.nextRoof++
  const roof = run.roofs[run.nextRoof]
  // One-way roofs collide with the feet when crossing a surface from above.
  run.grounded = run.vy >= 0 && !!roof && run.x + FOOT_RADIUS >= roof.x &&
    run.y <= roof.y && nextY >= roof.y - 1e-8
  if (run.grounded) {
    run.y = roof.y
    run.vy = 0
    run.jumps = 0
    run.edgeGrace = EDGE_GRACE
  } else {
    run.y = nextY
    // Allow a late jump just after stepping off an edge.
    if (!run.jumps && --run.edgeGrace < 0) run.jumps = 1
  }

  // Coins are in x order. Keep the overlap window alive for vertical movement.
  while (run.nextCoin < run.coins.length && run.coins[run.nextCoin].x < run.x - 34) run.nextCoin++
  for (let i = run.nextCoin; i < run.coins.length && run.coins[i].x <= run.x + 34; i++) {
    const coin = run.coins[i]
    if (!coin.collected && Math.abs(run.y - 32 - coin.y) <= 40) {
      coin.collected = true
      run.score += run.config.pointsPerItem
    }
  }
  if (run.y > 620 || run.x >= run.finishX) {
    run.status = run.y > 620 ? 'lost' : 'won'
    run.events.push({
      type: run.status === 'won' ? 'win' : 'loss', source: run.source,
      tick: run.tick, score: run.score,
    })
  }
}
