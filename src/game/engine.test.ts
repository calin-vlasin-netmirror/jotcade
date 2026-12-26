import { afterEach, describe, expect, it, vi } from 'vitest'
import * as engine from './engine'
import {
  baseConfig, createRun, FLIGHT_TICKS, isRunnerConfig, pause, resume, runnerOptions,
  START_X, step, STRIDE, TICK_RATE, type Input, type Run,
} from './engine'
import { checkCourse, playThrough } from './validator'

function advance(run: Run, ticks: number, input: Input = {}) {
  for (let i = 0; i < ticks; i++) step(run, input)
}

describe('Runner configuration and level generation', () => {
  it('accepts only supported, complete data with an integer seed', () => {
    expect(isRunnerConfig(baseConfig)).toBe(true)
    for (const change of [
      { jumpCount: 3 }, { player: 'bear' }, { pointsPerItem: '10' }, { seed: -1 },
      { seed: 0.5 }, { seed: 2 ** 31 }, { seed: NaN }, { code: 'extra field' },
      { durationSeconds: Infinity }, { speed: 'turbo' },
    ]) {
      const invalid = { ...baseConfig, ...change }
      expect(isRunnerConfig(invalid)).toBe(false)
      expect(() => createRun(invalid as engine.RunnerConfig)).toThrow(/unsupported/i)
    }
    for (const invalid of [null, false, 'fox', {}, [], { seed: 42 }]) {
      expect(isRunnerConfig(invalid)).toBe(false)
    }
  })

  it('repeats the course for a given seed and reduces gaps in sparse mode', () => {
    const { roofs, coins } = createRun()
    expect(createRun()).toMatchObject({ roofs, coins })
    expect(createRun({ ...baseConfig, seed: 43 }).roofs).not.toEqual(roofs)
    expect(createRun({ ...baseConfig, obstacles: 'sparse' }).roofs.length)
      .toBeLessThan(roofs.length)
  })
})

describe('Fixed-tick controls and scoring', () => {
  it('allows moving and jumping together and cancels opposing inputs', () => {
    const run = createRun()
    step(run, { right: true, jump: true })
    expect(run.x).toBe(START_X + STRIDE.normal + 1)
    expect(run.y).toBeLessThan(run.roofs[0].y)
    step(run, { left: true })
    step(run, { left: true, right: true })
    expect(run.x).toBe(START_X + 3 * STRIDE.normal)
  })

  it.each(runnerOptions.jumpCount)('limits a flight to %i jump(s) until landing', jumpCount => {
    const run = createRun({ ...baseConfig, jumpCount })
    step(run, { jump: true })
    advance(run, 29)
    expect(run.vy).toBeGreaterThan(0)
    step(run, { jump: true })
    expect(run.jumps).toBe(jumpCount)
    expect(run.vy < 0).toBe(jumpCount === 2)
    const velocity = run.vy
    step(run, { jump: true })
    expect(run.vy).toBeGreaterThan(velocity)
    advance(run, FLIGHT_TICKS + 16) // A second jump launches from above roof height.
    expect(run).toMatchObject({ grounded: true, jumps: 0 })
    step(run, { jump: true })
    expect(run.jumps).toBe(1)
  })

  it('forgives a late jump just after the edge and lands on the higher roof', () => {
    const run = createRun()
    advance(run, 186)
    expect(run.grounded).toBe(false)
    step(run, { jump: true })
    expect(run.vy).toBeLessThan(0)
    advance(run, FLIGHT_TICKS)
    expect(run).toMatchObject({ grounded: true, y: run.roofs[1].y })
  })

  it('buffers a press before landing but drops it across a pause', () => {
    const run = createRun()
    step(run, { jump: true })
    advance(run, FLIGHT_TICKS - 3)
    step(run, { jump: true })
    const uninterrupted = structuredClone(run)
    pause(run)
    const paused = structuredClone(run)
    advance(run, 90, { jump: true, right: true })
    expect(run).toEqual(paused)
    resume(run)
    advance(run, 2)
    advance(uninterrupted, 2)
    expect(run.grounded).toBe(true)
    expect(uninterrupted.vy).toBeLessThan(0)
  })

  it('scores a coin exactly once while overlapping it on multiple frames', () => {
    const run = createRun({ ...baseConfig, pointsPerItem: 15 })
    advance(run, 33)
    expect(run.score).toBe(0)
    step(run)
    expect(run.score).toBe(15)
    advance(run, 12)
    expect(run.score).toBe(15)
    expect(run.coins.filter(coin => coin.collected)).toHaveLength(1)
  })

  it('loses once after missing a gap and cleanly restarts twice', () => {
    const runs = [createRun(), createRun(), createRun()]
    for (const run of runs) {
      expect(run).toMatchObject({ score: 0, tick: 0, x: START_X, status: 'running' })
      expect(run.coins.every(coin => !coin.collected)).toBe(true)
      advance(run, 300)
      pause(run)
      resume(run)
      step(run, { jump: true })
      expect(run.status).toBe('lost')
      expect(run.events).toEqual([
        { type: 'start', source: 'demo', tick: 0, score: 0 },
        { type: 'loss', source: 'demo', tick: 215, score: 70 },
      ])
    }
  })
})

describe('Automated player', () => {
  afterEach(() => { vi.restoreAllMocks() })

  it('replays the recorded seed 42 run with ordinary button presses', () => {
    const jumpTicks = [
      165, 317, 441, 611, 759, 912, 1087, 1236, 1373, 1503, 1627, 1794,
      1936, 2096, 2241, 2387, 2543, 2675, 2812, 2985, 3139, 3268, 3439,
    ]
    expect(checkCourse()).toEqual({ ok: true, jumpTicks, score: 1780 })
    const run = createRun(baseConfig, 'preview')
    for (let tick = 0; tick < 3600; tick++) step(run, { jump: jumpTicks.includes(tick) })
    expect(run.status).toBe('won')
    expect(run.x).toBe(run.finishX)
    step(run)
    expect(run.events).toEqual([
      { type: 'start', source: 'preview', tick: 0, score: 0 },
      { type: 'win', source: 'preview', tick: 3600, score: 1780 },
    ])
  })

  it.each(runnerOptions.speed)('finishes at %s speed across durations and densities', speed => {
    for (const durationSeconds of runnerOptions.durationSeconds) {
      for (const obstacles of runnerOptions.obstacles) {
        const seed = obstacles === 'normal' ? 0 : 2_147_483_647
        const run = createRun({ ...baseConfig, speed, seed, durationSeconds, obstacles }, 'test')
        expect(playThrough(run).ok).toBe(true)
        expect(run.tick).toBe(durationSeconds * TICK_RATE)
        expect(run.events.map(e => e.source)).toEqual(['test', 'test'])
        expect(run.score).toBe(run.coins.length * run.config.pointsPerItem)
      }
    }
  })

  it('rejects a broken course and reports the exact gap', () => {
    const run = createRun(baseConfig, 'test')
    run.roofs.splice(2, 2) // remove two roofs, making gap 2 impossible
    expect(playThrough(run)).toMatchObject({ ok: false, reason: expect.stringMatching(/gap 2/) })
    expect(run.status).toBe('lost')
  })

  it('rejects a frozen simulation and withholds a pass on timeout', () => {
    vi.spyOn(engine, 'step').mockImplementationOnce(() => {})
    expect(checkCourse()).toMatchObject({ ok: false, reason: expect.stringMatching(/stalled/) })
    expect(playThrough(createRun(baseConfig, 'test'), 10)).toMatchObject({
      ok: false, reason: expect.stringMatching(/Inconclusive/),
    })
    const demo = createRun()
    expect(playThrough(demo).ok).toBe(false)
    expect(demo.tick).toBe(0)
  })
})
