import {
  createRun, isRunnerConfig, pause, step, STRIDE, TICK_RATE,
  type Run, type RunnerConfig, type RunSource,
} from './engine'

// Schema 1 binds a replay to a course, its rules and this version of the physics.
// The caller identifies the release and round separately. No client-supplied
// score, position, velocity, coin flags or round events are accepted.
export type Checkpoint = { schema: 1 | 2; config: string; tick: number; tape: string }

function courseKey(c: RunnerConfig) {
  return [c.seed, c.player, c.scene, c.lighting, c.speed, c.jumpCount, c.obstacles,
    c.collectible, c.pointsPerItem, c.durationSeconds].join('/')
}

// Six possible moves. The first 36 symbols encode two ticks each, the final
// 28 repeat the previous pair 1–28 times. A final odd tick is padded with neutral.
const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'
const inputs = Array.from({ length: 6 }, (_, n) => ({
  left: n % 3 === 0, right: n % 3 === 2, jump: n >= 3,
}))

function pack(moves: number[]) {
  let tape = ''
  for (let i = 0; i < moves.length;) {
    const first = moves[i++]
    const second = moves[i++] ?? 1
    tape += alphabet[first * 6 + second]
    let copies = 0
    while (copies < 28 && moves[i] === first && moves[i + 1] === second) {
      copies++
      i += 2
    }
    if (copies) tape += alphabet[35 + copies]
  }
  return tape
}

export function checkpoint(run: Run): Checkpoint {
  return { schema: 1, config: courseKey(run.config), tick: run.tick, tape: pack(run.moves) }
}

/** Recompute an in-progress or completed run from the trusted course and its inputs. */
export function replayCheckpoint(config: RunnerConfig, data: unknown, source: RunSource = 'demo'): Run | null {
  if (!isRunnerConfig(config) || !data || typeof data !== 'object' || Array.isArray(data)) return null
  const { schema, config: key, tick, tape } = data as Record<string, unknown>
  // Even while holding left, each tick covers at least stride - 1 pixels.
  // The longest possible run is 9,600 ticks, including the finish tick.
  const stride = STRIDE[config.speed]
  const maxTicks = Math.ceil(config.durationSeconds * TICK_RATE * stride / (stride - 1))
  if (Object.keys(data).length !== 4 || schema !== 1 || key !== courseKey(config) ||
      typeof tick !== 'number' || !Number.isInteger(tick) || tick < 0 || tick > maxTicks ||
      typeof tape !== 'string' || tape.length > Math.ceil(tick / 2)) return null

  const run = createRun(config, source)
  let pair = -1
  for (const symbol of tape) {
    const n = alphabet.indexOf(symbol)
    if (n < 0) return null
    if (n < 36) pair = n
    if (pair < 0) return null
    const copies = n < 36 ? 1 : n - 35
    for (let i = 0; i < copies; i++) {
      if (run.tick >= tick || run.status !== 'running') return null
      step(run, inputs[Math.floor(pair / 6)])
      if (run.tick < tick) step(run, inputs[pair % 6])
    }
  }
  // The engine records only legal jumps. Re-encoding also rejects noncanonical
  // padding, redundant repeats and inputs after a loss or the finish line.
  if (run.tick !== tick || pack(run.moves) !== tape) return null
  run.events = []
  pause(run)
  return run
}

/** Resume only a live round. Call resume() after the player explicitly continues. */
export function restoreCheckpoint(config: RunnerConfig, data: unknown, source: RunSource = 'demo'): Run | null {
  const run = replayCheckpoint(config, data, source)
  return run?.status === 'paused' ? run : null
}
