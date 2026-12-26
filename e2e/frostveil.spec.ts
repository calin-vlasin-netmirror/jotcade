import {expect,test} from '@playwright/test'

test('Frostveil launches from Home and filters correctly in Explore',async({page})=>{
  await page.goto('/')
  const feature=page.getByRole('link',{name:'Play Frostveil'})
  await expect(feature).toHaveAttribute('href','/play/frostveil')
  await page.setViewportSize({width:320,height:568})
  const demo=page.getByRole('link',{name:'Play demo',exact:true})
  await expect(demo).toHaveAccessibleDescription('Frostveil')
  await expect(demo).toHaveAttribute('href','/play/frostveil')
  await demo.click()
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
