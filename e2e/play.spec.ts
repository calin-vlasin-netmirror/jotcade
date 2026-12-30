import { expect, test as base, type Page, type TestInfo } from '@playwright/test'
import { checkCourse } from '../src/game/validator'
import type { RoundEvent } from '../src/game/engine'

declare global {
  interface Window { rounds: RoundEvent[] }
}

const test = base.extend<{ guest: Page }>({
  guest: async ({ page, baseURL }, use) => {
    const unexpected: string[] = []
    page.on('pageerror', e => unexpected.push(e.message))
    await page.route('**/*', async route => {
      const url = new URL(route.request().url())
      if (url.origin !== baseURL || url.pathname.startsWith('/api/')) {
        unexpected.push(url.origin + url.pathname)
        await route.abort()
      } else await route.fallback()
    })
    await page.addInitScript(() => {
      window.rounds = []
      window.addEventListener('jotcade:round', event => window.rounds.push((event as CustomEvent).detail))
    })
    await use(page)
    expect(unexpected, 'Uncaught exceptions, AI or external network calls').toEqual([])
  },
})
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const stage = (page: Page) => page.getByTestId('game')
const touch = (info: TestInfo) => !!info.project.use.hasTouch

async function act(page: Page, info: TestInfo, name: string) {
  if (touch(info)) await button(page, name).tap()
  else await button(page, name).click()
}

async function tick(page: Page, goal: number) {
  await page.waitForFunction(target => {
    const actual = Number(document.querySelector<HTMLElement>('[data-testid=game]')?.dataset.tick)
    return actual >= target || !!document.querySelector('.finished')
  }, goal, { timeout: 10_000 })
}

async function capture(page: Page, info: TestInfo, name: string) {
  await info.attach(name, { body: await page.screenshot({ fullPage: true }), contentType: 'image/png' })
}

async function begin(page: Page, info: TestInfo) {
  await page.goto('/play/rooftop-rush')
  await expect(button(page, 'Play now')).toBeInViewport({ ratio: .99 })
  await act(page, info, 'Play now')
  await expect(button(page, 'Pause')).toBeVisible({ timeout: 15000 })
}

test('guest wins the full course with ordinary inputs', async ({ guest: page }, info) => {
  test.setTimeout(145_000)
  const route = checkCourse()
  expect(route.ok).toBe(true)
  await page.goto('/play/rooftop-rush')
  await act(page, info, 'Play now')
  await expect(button(page, 'Pause')).toBeVisible({ timeout: 15000 })
  await tick(page, 42)
  await expect(page.getByLabel('Score')).toHaveText(/^[1-9]/)
  const nonblank = await page.locator('canvas').evaluate(el => {
    const canvas = el as HTMLCanvasElement
    const pixels = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data
    return new Set(pixels.filter((_, i) => i % 320 === 0)).size
  })
  expect(nonblank).toBeGreaterThan(32)
  const where = (await button(page, 'Jump').boundingBox())!
  const pressed: number[] = []
  for (const target of route.jumpTicks) {
    await tick(page, target - 3)
    if (touch(info)) await page.touchscreen.tap(where.x + where.width / 2, where.y + where.height / 2)
    else await page.keyboard.press('Space')
    const actual = Number(await stage(page).getAttribute('data-tick'))
    pressed.push(actual)
    expect(actual, 'Lost before jump at tick ' + target).toBeGreaterThanOrEqual(target - 3)
    if (target === route.jumpTicks[0]) {
      await tick(page, target + 24)
      expect(Number(await stage(page).getAttribute('data-y'))).toBeLessThan(340)
      await capture(page, info, 'first-jump')
    }
  }
  await expect(page.getByText('You win!')).toBeVisible({ timeout: 10000 })
  const events = await page.evaluate(() => window.rounds)
  expect(events.map(e => [e.source, e.type, e.tick])).toEqual([['test', 'start', 0], ['test', 'win', 3600]])
  expect(events[1].score).toBeGreaterThan(1500)
  await expect(page.locator('.final-score strong')).toHaveText(String(events[1].score))
  await capture(page, info, 'finish')
  await info.attach('run', { contentType: 'application/json', body: JSON.stringify({
    viewport: page.viewportSize(), input: touch(info) ? 'touch' : 'keyboard', seed: 42, events, pressed,
  }) })
})

test('miss, replay twice, and share a score as a signed-out guest', async ({ guest: page }, info) => {
  await begin(page, info)
  for (let i = 0; i < 3; i++) {
    await expect(page.getByText('Game over')).toBeVisible({ timeout: 10000 })
    await expect(page.locator('.final-score strong')).toHaveText('70')
    if (i < 2) await act(page, info, 'Play again')
  }
  expect((await page.evaluate(() => window.rounds)).map(e => [e.type, e.score])).toEqual(
    Array(3).fill([['start', 0], ['loss', 70]]).flat())
  await act(page, info, 'Share score')
  await expect(page.getByLabel('Share link')).toHaveValue(/scored 70.*\/play\/rooftop-rush\?beat=70&v=1$/)
})

test('pauses, rotates, clears held input, resumes and restarts', async ({ guest: page }, info) => {
  await begin(page, info)
  await tick(page, 42)
  await page.keyboard.down('ArrowRight')
  await page.keyboard.press('ArrowUp')
  await tick(page, 60)
  await act(page, info, 'Pause')
  const atRest = await stage(page).evaluate(el => ({ ...el.dataset }))
  expect(Number(atRest.x)).toBeGreaterThan(200 + Number(atRest.tick) * 5)
  await page.keyboard.up('ArrowRight')
  await page.waitForTimeout(160)
  expect(await stage(page).evaluate(el => ({ ...el.dataset }))).toEqual(atRest)
  await act(page, info, 'Resume')
  await tick(page, Number(atRest.tick) + 4)
  const size = page.viewportSize()!
  await page.setViewportSize({ width: size.height, height: size.width })
  await expect(button(page, 'Resume')).toBeVisible()
  await act(page, info, 'Resume')
  await expect(button(page, 'Jump')).toBeInViewport({ ratio: .99 })
  const now = await stage(page).evaluate(el => ({ ...el.dataset }))
  expect(Number(now.x) - Number(atRest.x)).toBe((Number(now.tick) - Number(atRest.tick)) * 5)
  await act(page, info, 'Pause')
  await act(page, info, 'Restart')
  // A restart loads the game again, so it gets as long as the first start.
  await expect(button(page, 'Pause')).toBeVisible({ timeout: 15000 })
  await tick(page, 36)
  expect(await page.evaluate(() => window.rounds.map(e => e.type))).toEqual(['start', 'start'])
})
