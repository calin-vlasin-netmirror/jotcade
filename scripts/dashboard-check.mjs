import assert from 'node:assert/strict'

const button = (page, name) => page.getByRole('button', { name, exact: true })
const link = (page, name) => page.getByRole('link', { name, exact: true })
const field = (page, name) => page.getByLabel(name, { exact: true })

async function toggleFavorite(page, add) {
  const on = 'Remove from favorites'
  const off = 'Add to favorites'
  const [response] = await Promise.all([
    page.waitForResponse(r => r.request().method() === 'POST' && r.url().endsWith('/api/player/favorite')),
    button(page, add ? off : on).tap(),
  ])
  assert(response.ok())
  await button(page, add ? on : off).waitFor()
}

// Run before the tablet advances the checkpoint so the phone still holds the original cloud revision.
export async function checkDashboard(phone, path, score, fits) {
  const capture=async name=>{
    if(path==='/play/rooftop-rush' && new URL(phone.url()).hostname==='127.0.0.1'){
      await phone.evaluate(()=>document.fonts.ready)
      await phone.screenshot({path:'.tmp/'+name+'.png',fullPage:true,animations:'disabled'})
    }
  }
  await toggleFavorite(phone, true)
  await phone.goto('/dashboard')
  await link(phone, 'Edit profile').tap()

  const name = 'Sky Runner'
  const bio = 'I collect coins and chase high scores.'
  const avatar = phone.getByRole('radio', { name: 'Frog', exact: true })
  await avatar.tap()
  await field(phone, 'Display name').fill(name)
  await field(phone, 'Bio').fill(bio)
  await button(phone, 'Save profile').tap()
  await phone.getByText('Profile saved.', { exact: true }).waitFor()
  await phone.reload()
  await field(phone, 'Display name').waitFor()
  assert.equal(await field(phone, 'Display name').inputValue(), name)
  assert.equal(await field(phone, 'Bio').inputValue(), bio)
  assert(await avatar.isChecked())
  await fits(phone)
  await capture('my-profile')

  await link(phone, 'Dashboard').tap()
  await phone.getByRole('heading', { name, exact: true }).waitFor()
  await phone.getByText(bio, { exact: true }).waitFor()
  for (const view of ['saved', 'favorites']) {
    assert.equal(await phone.locator('a[href="/library?view=' + view + '"] strong').textContent(), '1')
  }
  await fits(phone)
  await capture('my-dashboard')
  await phone.locator('a[href="/library?view=saved"]').tap()
  await button(phone, 'Cloud saves').waitFor()
  assert.equal(await button(phone, 'Cloud saves').getAttribute('aria-pressed'), 'true')
  const card = phone.getByRole('article')
  await card.getByRole('progressbar', { name: 'Saved progress' }).waitFor()
  await capture('my-library')
  await card.getByText('Score ' + score + ' · Best ', { exact: false }).waitFor()
  assert.equal(await link(card, 'Continue').getAttribute('href'), path)
  await fits(phone)

  await button(phone, 'Favorites').tap()
  await phone.waitForURL('/library?view=favorites')
  await button(card, 'Remove from favorites').waitFor()
  await link(card, 'Continue').tap()
  await phone.waitForURL(path)
  await button(phone, 'Continue game').waitFor()
  await toggleFavorite(phone, false)
  await phone.goto('/library?view=favorites')
  await phone.getByRole('heading', { name: 'Nothing here yet' }).waitFor()
  await button(phone, 'Cloud saves').tap()
  await button(card, 'Add to favorites').waitFor()
  await link(card, 'Continue').tap()
  await phone.waitForURL(path)
  await button(phone, 'Continue game').waitFor()
}
