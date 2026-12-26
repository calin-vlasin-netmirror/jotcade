import { describe, expect, it } from 'vitest'
import { checkpoint, replayCheckpoint, restoreCheckpoint } from './checkpoint'
import {
  baseConfig, createRun, FLIGHT_TICKS, pause, resume, step, STRIDE, type Run,
} from './engine'
import { checkCourse } from './validator'

function advance(run: Run, ticks: number) {
  for (let i = 0; i < ticks; i++) step(run)
}

function roundTrip(run: Run) {
  const data = JSON.parse(JSON.stringify(checkpoint(run)))
  const restored = restoreCheckpoint(run.config, data, run.source)
  if (!restored) throw new Error('Expected a live checkpoint')
  expect(restored).toEqual({ ...run, status: 'paused', jumpBuffer: 0, events: [] })
  expect(checkpoint(restored)).toEqual(data)
  return restored
}

describe('Runner checkpoints', () => {
  it('restores a midair double jump, releases controls and never emits a second start', () => {
    const run = createRun({ ...baseConfig, jumpCount: 2 }, 'test')
    advance(run, 75)
    step(run, { left: true, right: true, jump: true })
    step(run, { left: true })
    step(run, { right: true, jump: true })
    expect(run.score).toBeGreaterThan(0)
    expect(run.jumps).toBe(2)
    const restored = roundTrip(run)
    expect(run.status).toBe('running')
    step(restored, { jump: true, right: true })
    expect(restored.tick).toBe(run.tick)
    resume(restored)
    advance(run, 300)
    advance(restored, 300)
    expect(restored).toEqual({ ...run, events: run.events.slice(1) })
    expect(restored.events.map(e => e.type)).toEqual(['loss'])
  })

  it('replays a buffered jump only if it executed, even across repeated pauses and saves', () => {
    const run = createRun()
    step(run, { jump: true })
    advance(run, FLIGHT_TICKS - 3)
    step(run, { jump: true })
    const uninterrupted = structuredClone(run)
    expect(run.jumpBuffer).toBeGreaterThan(0)
    const restored = roundTrip(run)
    pause(run)
    resume(run)
    resume(restored)
    advance(run, 2)
    advance(restored, 2)
    advance(uninterrupted, 2)
    expect(restored).toEqual({ ...run, events: [] })
    expect(restored.grounded).toBe(true)
    expect(uninterrupted.grounded).toBe(false)
    roundTrip(uninterrupted)
    pause(restored)
    roundTrip(restored)
  })

  it('preserves late-jump grace and rejects mismatched course settings or schema', () => {
    const run = createRun()
    advance(run, 186)
    expect(run.grounded).toBe(false)
    const restored = roundTrip(run)
    resume(restored)
    step(restored, { jump: true })
    expect(restored.vy).toBeLessThan(0)
    const data = checkpoint(restored)
    expect(restoreCheckpoint({ ...baseConfig, seed: 43 }, data)).toBeNull()
    expect(restoreCheckpoint({ ...baseConfig, pointsPerItem: 5 }, data)).toBeNull()
    expect(restoreCheckpoint(baseConfig, { ...data, schema: 2 })).toBeNull()
  })

  it('recomputes all coins and the final score of the recorded course across multiple resumes', () => {
    let run = createRun(baseConfig, 'test')
    const { jumpTicks, score } = checkCourse()
    for (let tick = 0; tick < 3600; tick++) {
      if ([0, 165, 726, 2987, 3599].includes(tick)) {
        run = roundTrip(run)
        resume(run)
      }
      step(run, { jump: jumpTicks.includes(tick) })
    }
    const data = checkpoint(run)
    expect(run.status).toBe('won')
    expect(run.score).toBe(score)
    expect(run.events).toEqual([{ type: 'win', tick: 3600, score, source: 'test' }])
    expect(JSON.stringify(data).length).toBeLessThan(350)
    expect(restoreCheckpoint(baseConfig, data)).toBeNull()
    expect(replayCheckpoint(baseConfig, data, 'test')).toEqual({ ...run, events: [] })
  })

  it('accepts a verified loss only for replay and rejects extra moves after the loss', () => {
    const run = createRun()
    advance(run, 300)
    expect(run.status).toBe('lost')
    const data = checkpoint(run)
    expect(restoreCheckpoint(baseConfig, data)).toBeNull()
    expect(replayCheckpoint(baseConfig, data)).toEqual({ ...run, events: [] })
    expect(replayCheckpoint(baseConfig, { ...data, tick: data.tick + 1 })).toBeNull()
    expect(replayCheckpoint(baseConfig, { ...data, tick: data.tick + 2, tape: data.tape + 'H' })).toBeNull()
  })

  it('covers the maximum 9,600-tick course while holding left', () => {
    const run = createRun({ ...baseConfig, durationSeconds: 120, speed: 'slow' })
    const flight = (STRIDE.slow - 1) * FLIGHT_TICKS
    for (let i = 0; i < 9600; i++) {
      const roof = run.roofs[run.nextRoof]
      const next = run.roofs[run.nextRoof + 1]
      const jump = run.grounded && !!next && run.x >= (roof.end + next.x - flight) / 2
      step(run, { left: true, jump })
      if (i === 9598) roundTrip(run)
    }
    expect(run.status).toBe('won')
    expect(run.tick).toBe(9600)
    const data = checkpoint(run)
    expect(JSON.stringify(data).length).toBeLessThan(5000)
    expect(replayCheckpoint(run.config, data)).toEqual({ ...run, events: [] })
    expect(replayCheckpoint(run.config, { ...data, tick: 9601 })).toBeNull()
  })

  it('limits dense changes to one ASCII byte per two ticks without losing a movement', () => {
    const run = createRun({ ...baseConfig, durationSeconds: 120 })
    const jumps = new Set(checkCourse(run.config).jumpTicks)
    // Each pair covers the normal stride, but adjacent pairs always differ.
    for (let tick = 0; tick < 7200; tick++) {
      const left = tick % 4 === 0 || tick % 4 === 3
      step(run, { left, right: !left, jump: jumps.has(tick) })
    }
    expect(run.status).toBe('won')
    const data = checkpoint(run)
    expect(data.tape).toMatch(/^[a-zA-Z0-9_-]{3600}$/)
    expect(replayCheckpoint(run.config, data)).toEqual({ ...run, events: [] })
  })

  it('rejects invalid data, forged state, impossible jumps, invalid padding and excessive repeats', () => {
    const saved = checkpoint(createRun())
    const invalid = [
      null, false, 1, [], {}, 'data', { ...saved, score: 9000 }, { ...saved, x: 1000 },
      { ...saved, config: null }, { ...saved, tick: '2' }, { ...saved, tick: -1 },
      { ...saved, tick: 2.5 }, { ...saved, tick: Infinity }, { ...saved, tape: [] },
      { ...saved, tick: 4, tape: 'H' }, { ...saved, tick: 1, tape: 'A' },
      { ...saved, tick: 4, tape: 'HH' }, { ...saved, tick: 2, tape: 'c' },
      { ...saved, tick: 2, tape: '!' }, { ...saved, tick: 2, tape: '_' },
      { ...saved, tick: 4, tape: 'H_' }, { ...saved, tick: 10, tape: 'H'.repeat(5000) },
      { ...saved, tick: 1_000_000_000, tape: 'H_' },
    ]
    for (const value of invalid) expect(replayCheckpoint(baseConfig, value)).toBeNull()
  })
})
