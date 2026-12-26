import {expect,test} from '@playwright/test'

test('Frostveil launches from Home and filters correctly in Explore',async({page})=>{
  await page.goto('/')
  const feature=page.getByRole('link',{name:'Play Frostveil',exact:true})
  const gallery=page.getByRole('region',{name:'Featured games'})
  await expect(gallery.getByRole('heading',{name:'Made with Jotcade'})).toBeVisible()
  for(const [width,height] of [[1440,900],[768,1024],[320,568]]){
    await page.setViewportSize({width,height})
    const hero=page.locator('.hero')
    await expect(hero.getByRole('textbox',{name:'Game idea'})).toBeVisible()
    await expect(hero).not.toContainText('Frostveil')
    await expect(hero.getByRole('link',{name:'Play demo'})).toHaveCount(0)
    await expect(page.locator('a[href^="/play/frostveil"]')).toHaveCount(1)
    await expect(gallery.getByRole('link',{name:'Play Frostveil'})).toHaveAttribute('href','/play/frostveil')
    await expect(feature).toBeVisible()
  }
  await feature.click()
  await expect(page).toHaveURL(/\/play\/frostveil$/)
  await expect(page.getByRole('button',{name:'Enter battle'})).toBeVisible()
  await page.setViewportSize({width:1280,height:800})
  await page.goto('/explore')
  const search=page.getByRole('searchbox',{name:'Search games'})
  await search.fill('frostveil')
  await expect(feature).toBeVisible()
  await expect(page.locator('.browse-count')).toHaveText('1 game')
  await page.getByRole('button',{name:'2D',exact:true}).click()
  await expect(feature).toHaveCount(0)
  await page.getByRole('button',{name:'Arena',exact:true}).click()
  await expect(feature).toBeVisible()
  await page.getByRole('button',{name:'Play random'}).click()
  await expect(page).toHaveURL(/\/play\/frostveil$/)
  await expect(page.getByRole('button',{name:'Enter battle'})).toBeVisible()
  await page.getByRole('button',{name:'Exit',exact:true}).click()
  await expect(page).toHaveURL(/\/explore$/)
})

test('a shared demo link and the original preview open the same 3D game',async({page})=>{
  for(const path of ['/frostveil','/play/frostveil/']){
    await page.goto(path)
    await expect(page.getByRole('button',{name:'Enter battle'})).toBeVisible()
    await expect(page.locator('.fv-grid button')).toHaveCount(10)
  }
})
