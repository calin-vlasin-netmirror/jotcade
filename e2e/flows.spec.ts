import { expect, test } from '@playwright/test'

test('failure to load the current showcase sky holds the round, then recovers', async ({ page }) => {
  await page.route('**/showcase-rooftop-rush.webp', route => route.abort())
  await page.goto('/play/rooftop-rush')
  await page.getByText('Play now').click()
  await expect(page.getByRole('alert')).toContainText('Missing game asset (sky)')
  await page.unroute('**/showcase-rooftop-rush.webp')
  await page.getByText('Try again').click()
  await expect(page.getByLabel('Pause')).toBeVisible()
})

test('a stalled browser animation is detected', async ({ page }) => {
  await page.goto('/play/rooftop-rush')
  await page.getByText('Play now').click()
  await expect(page.getByLabel('Pause')).toBeVisible()
  await page.evaluate(() => { window.requestAnimationFrame = () => 0 })
  await expect(page.getByRole('alert')).toHaveText('The game clock stopped.', { timeout: 9000 })
})

test('prompt stays in this tab and manual settings enable a double jump', async ({ page }) => {
  await page.goto('/')
  await page.getByText('Surprise me').click()
  const idea = page.getByLabel('Game idea')
  await expect(idea).toHaveValue(/30-second/)
  await idea.fill('Double jump on the rooftops')
  await page.reload()
  await expect(idea).toHaveValue('Double jump on the rooftops')
  await page.getByText('Create game').click()
  await expect(page.getByText('Generate with OpenAI')).toHaveCount(0)
  await page.getByLabel('Jumps').selectOption('2')
  await page.getByText('Preview settings').click()
  await expect(page.getByText('Private preview')).toBeVisible()
  await page.getByText('Play now').click()
  await expect(page.getByLabel('Pause')).toBeVisible()
  await page.keyboard.press('Space')
  await expect(page.getByTestId('game')).toHaveAttribute('data-jumps', '1')
  await page.keyboard.press('Space')
  await expect(page.getByTestId('game')).toHaveAttribute('data-jumps', '2')
  await page.getByText('Back').click()
  await expect(idea).toHaveValue('Double jump on the rooftops')
})

test('the public gallery filters the demo list while old play links remain valid', async ({ page }) => {
  const titles = ['Rooftop Rush','Pulse Patrol','Petal Post','Pearlbound']
  await page.goto('/')
  await expect(page.locator('.gallery .card h3')).toHaveText(titles)
  await page.getByText('Explore all').click()
  await expect(page.locator('.gallery .card h3')).toHaveText(titles)
  await expect(page.locator('.browse-count')).toHaveText('5 games')
  const search = page.getByRole('searchbox',{name:'Search games'})
  for(const title of ['Coast Dash','Blossom Leap','Moonlit Run','Ember Sprint']){
    await search.fill(title)
    await expect(page.locator('.browse-count')).toHaveText('0 games')
    await expect(page.getByRole('button',{name:'Play random'})).toBeDisabled()
  }
  for(const title of ['Coast Dash','Blossom Leap','Moonlit Run','Ember Sprint']){
    await page.goto('/play/'+title.toLowerCase().replace(' ','-'))
    await expect(page.locator('h1')).toHaveText(title)
    await expect(page.getByRole('button',{name:'Play now'})).toBeVisible()
  }
})

test('every gallery card opens a playable game', async ({ page }) => {
  test.setTimeout(60_000)
  await page.goto('/')
  await page.getByText('Explore all').click()
  const cards = page.locator('.card')
  await expect(cards).toHaveCount(4)
  const games = await cards.evaluateAll(list => list.map(a => ({
    title: a.querySelector('h3')!.textContent!, path: a.getAttribute('href')!,
  })))
  for (const game of games) {
    await page.goto(game.path)
    await expect(page.locator('h1')).toHaveText(game.title)
    await page.getByText('Play now').click()
    if (game.path === '/play/pearlbound') {
      const canvas = page.getByTestId('free-play')
      await expect(canvas).toBeVisible()
      await page.keyboard.press('ArrowRight',{delay:130})
      await expect(canvas).toHaveAttribute('data-tick', /^[1-9]/)
      continue
    }
    if (game.path === '/play/petal-post' || game.path === '/play/pulse-patrol') {
      const board = page.getByTestId('game')
      await expect(board).toHaveAttribute('data-tick', /^[1-9]/)
      if (game.path === '/play/petal-post') {
        for (const dir of ['Right','Right','Right','Left','Down','Down','Left','Left','Left']) {
          await page.keyboard.press('Arrow'+dir,{delay:90})
          await page.waitForTimeout(90)
        }
        await expect(page.getByText('You win!',{exact:true})).toBeVisible()
        continue
      }
      await page.keyboard.down('Space')
      await expect(page.getByLabel('Score')).toHaveText(/^[1-9]/)
      await page.keyboard.up('Space')
      continue
    }
    await expect(page.getByLabel('Score')).toHaveText(/^[1-9]/)
  }
})
