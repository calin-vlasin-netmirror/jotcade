import assert from 'node:assert/strict'
import { isDeepStrictEqual } from 'node:util'

// Runs inside the Studio smoke test after it has made the second release public.
// The guest has a paused game from release 1. No account or project is created here.
export async function checkReleases(owner, guest, project) {
  const button = (root, name) => root.getByRole('button', { name, exact: true })
  const modal = owner.getByRole('dialog')
  const release = number => modal.getByRole('article').filter({
    has: owner.getByRole('heading', { name: 'Release ' + number, exact: true }),
  })
  const fits = async () => assert(await modal.evaluate(el => el.scrollWidth <= el.clientWidth + 1))
  const size = owner.viewportSize()
  const { live, ...draft } = await project()
  assert(live?.number === 2 && live.visibility === 'public')
  const url = new URL(guest.url())
  assert(url.pathname === live.path && url.origin === new URL(owner.url()).origin)
  await owner.setViewportSize({ width: 390, height: 844 })
  try {
    await button(owner, 'Releases').click()
    await release(2).getByText('Live · public', { exact: true }).waitFor()
    assert.equal(await modal.getByRole('article').count(), 2)
    if(url.hostname==='127.0.0.1'||url.hostname==='localhost'){
      await owner.screenshot({path:'.tmp/release-mobile.png',animations:'disabled'})
    }
    await fits()
    await button(release(1), 'Compare').click()
    await modal.getByRole('row', { name: 'Jumps 1 2', exact: true }).waitFor()
    await modal.getByText('Gameplay changes.', { exact: true }).waitFor()
    await fits()
    await button(modal, 'Back to releases').click()
    await button(release(1), 'Preview').click()
    await owner.getByText('Private preview', { exact: true }).waitFor()
    await button(owner, 'Play now').click()
    await button(owner, 'Pause').waitFor()
    await button(owner, 'Back').click()
    await release(1).waitFor()
    assert.equal((await project()).plays, draft.plays)

    for (const target of [1, 2]) {
      const number = target + 2
      const notes = 'Smoke test of release ' + target
      await button(release(target), 'Roll back').click()
      await modal.getByText('Gameplay changes.', { exact: true }).waitFor()
      await modal.getByLabel('Release notes', { exact: true }).fill(notes)
      await fits()
      await button(modal, 'Roll back now').click()
      const link = await modal.getByLabel('Game link', { exact: true }).inputValue()
      assert(link === url.href, 'Rollback changed the public link')
      await button(modal, 'Close').click()
      const { live: next, ...after } = await project()
      assert(next?.path === live.path && next.visibility === 'public' && next.number === number)
      assert(isDeepStrictEqual(after, draft), 'Rollback changed the draft or play count')
      assert((next.compatibility === live.compatibility) === (target === 2))

      const response = await guest.request.get('/api' + live.path, { maxRedirects: 0 })
      assert(response.ok())
      const { game } = await response.json()
      assert(game.release.number === number && game.config.jumpCount === target)
      assert(!JSON.stringify(game).includes(notes) && !('prompt' in game))
      await guest.reload()
      await guest.getByRole('heading', { name: game.title, exact: true }).waitFor()
      await button(guest, target === 1 ? 'Continue game' : 'Play now').waitFor()
      await button(owner, 'Releases').click()
      await release(number).getByText(notes, { exact: true }).waitFor()
      assert.equal(await modal.getByRole('article').count(), number)
    }
    await button(modal, 'Close').click()
  } finally {
    if (size) await owner.setViewportSize(size)
  }
}
