import {
  baseConfig, createRun, FLIGHT_TICKS, isRunnerConfig, step, STRIDE, TICK_RATE,
  type Run,
} from './engine'

export type CourseCheck = {
  ok: boolean
  reason?: string
  /** Tick numbers immediately before the recorded button presses. */
  jumpTicks: number[]
  score: number
}

/** Play a fresh test round using only the same jump button available to visitors. */
export function playThrough(
  run: Run,
  maxTicks = run.config.durationSeconds * TICK_RATE,
): CourseCheck {
  const jumpTicks: number[] = []
  const fail = (reason: string) => ({ ok: false, reason, jumpTicks, score: run.score })
  if (run.source !== 'test' || run.tick !== 0) return fail('Expected a fresh test round.')

  const flightDistance = STRIDE[run.config.speed] * FLIGHT_TICKS
  let gap = 0
  while (run.status === 'running') {
    if (run.tick >= maxTicks) return fail('Inconclusive. Playthrough exceeded its tick budget.')
    // Aim for the middle of each gap at the apex. Even a double-jump game
    // must have one demonstrated route. A failed attempt holds the course.
    const roof = run.roofs[gap]
    const next = run.roofs[gap + 1]
    const jump = run.grounded && !!next &&
      run.x >= Math.min(roof.end, (roof.end + next.x - flightDistance) / 2)
    const tick: number = run.tick
    if (jump) jumpTicks.push(tick)
    step(run, { jump })
    if (run.tick !== tick + 1) return fail(`Simulation stalled at tick ${tick}.`)
    if (next && run.grounded && run.x >= next.x) gap++
  }
  if (run.status === 'won') return { ok: true, jumpTicks, score: run.score }
  if (run.status === 'lost') return fail(`Jump failed at gap ${gap + 1} on tick ${run.tick}.`)
  return fail('Inconclusive. Playthrough was interrupted.')
}

export function checkCourse(config = baseConfig): CourseCheck {
  if (!isRunnerConfig(config)) {
    return { ok: false, reason: 'Unsupported runner configuration.', jumpTicks: [], score: 0 }
  }
  return playThrough(createRun(config, 'test'))
}
