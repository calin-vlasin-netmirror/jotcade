import { expect, test, type Page, type TestInfo } from '@playwright/test'

const portraits = [[320, 568], [390, 844], [430, 932], [768, 1024], [820, 1180]]
const draft = 'A fox races across the rooftops at sunset. Give it a double jump, widely spaced gaps and coins worth twenty points each. Finish in ninety seconds.'
const idea = (page: Page) => page.getByRole('textbox', { name: 'Game idea' })
const create = (page: Page) => page.getByRole('button', { name: 'Create game' })
const menu = (page: Page) => page.getByRole('button', { name: 'Menu' })

async function openHome(page: Page, width: number, height: number, screenshot?: TestInfo) {
  await page.setViewportSize({ width, height })
  await page.goto('/')
  await expect(idea(page)).toBeVisible()
  await page.evaluate(() => document.fonts.ready.then(() => undefined))
  if (screenshot) {
    await screenshot.attach(`home-${width}x${height}`, {
      body: await page.screenshot({ fullPage: true, animations: 'disabled', caret: 'hide' }),
      contentType: 'image/png',
    })
  }
}

async function checkLayout(page: Page) {
  const width = page.viewportSize()!.width
  const controls = [
    idea(page), create(page), page.getByRole('button', { name: 'Surprise me' }),
    page.getByRole('link', { name: 'Play Frostveil' }), page.getByRole('link', { name: 'Explore all' }),
  ]
  if (width <= 680) controls.push(menu(page))
  for (const control of controls) {
    // Trial clicks check hit testing and scrolling without submitting the prompt.
    await control.click({ trial: true })
    const box = (await control.boundingBox())!
    const label = `${control} at ${width}px`
    expect(box.x, label).toBeGreaterThanOrEqual(-0.5)
    expect(box.x + box.width, label).toBeLessThanOrEqual(width + 0.5)
    expect(Math.min(box.width, box.height), label).toBeGreaterThanOrEqual(44)
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
}

test.describe('Responsive homepage', () => {
  test.skip(({ browserName }) => browserName !== 'chromium')
  test.use({ reducedMotion: 'reduce' })

  for (const [width, height] of portraits) {
    test(`preserves a draft from ${width}×${height} to ${height}×${width}`, async ({ page }, info) => {
      await openHome(page, width, height, width === 390 || width === 768 ? info : undefined)
      await idea(page).fill(draft)
      await checkLayout(page)
      await page.setViewportSize({ width: height, height: width })
      await checkLayout(page)
      await expect(idea(page)).toHaveValue(draft)
    })
  }

  test('desktop controls at 1440×900', async ({ page }, info) => {
    await openHome(page, 1440, 900, info)
    await expect(menu(page)).toBeHidden()
    await checkLayout(page)
  })

  test('keeps the prompt across tablet split view and layout breakpoints', async ({ page }) => {
    await openHome(page, 820, 1024)
    await idea(page).fill(draft)
    for (const width of [599, 600, 680, 681, 959, 960, 820]) {
      await page.setViewportSize({ width, height: 1024 })
      await checkLayout(page)
      await expect(idea(page)).toHaveValue(draft)
    }
  })

  test('supports 200% root text size on a narrow phone and tablet', async ({ page }) => {
    await openHome(page, 320, 568)
    await page.evaluate(() => { document.documentElement.style.fontSize = '200%' })
    await idea(page).fill(draft)
    await checkLayout(page)
    await page.setViewportSize({ width: 768, height: 1024 })
    await checkLayout(page)
  })

  test('retains typing and submit access when the viewport shrinks for a keyboard', async ({ page }) => {
    await openHome(page, 390, 844)
    await idea(page).fill(draft)
    await page.setViewportSize({ width: 390, height: 420 })
    await expect(idea(page)).toBeFocused()
    await page.keyboard.insertText(' Add coins.')
    await create(page).click({ trial: true })
    await expect(create(page)).toBeInViewport({ ratio: 0.95 })
    await expect(idea(page)).toBeInViewport()
    await page.setViewportSize({ width: 390, height: 844 })
    await expect(idea(page)).toHaveValue(draft + ' Add coins.')
  })

  test('Escape closes mobile navigation and returns keyboard focus', async ({ page }) => {
    await openHome(page, 390, 844)
    const mobile = page.getByRole('navigation', { name: 'Mobile' })
    await menu(page).press('Enter')
    await expect(mobile.getByRole('link', { name: 'Explore' })).toBeVisible()
    await expect(menu(page)).toHaveAttribute('aria-expanded', 'true')
    await page.keyboard.press('Escape')
    await expect(mobile).toBeHidden()
    await expect(menu(page)).toHaveAttribute('aria-expanded', 'false')
    await expect(menu(page)).toBeFocused()
  })
})
