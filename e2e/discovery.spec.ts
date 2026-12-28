import { test,expect,type Page } from '@playwright/test'
import { createServer,type ViteDevServer } from 'vite'
import { baseConfig } from '../src/game/engine'

// Exercise the hosted UI with real components and a strictly local, read-only catalog.
let server:ViteDevServer
let origin:string
test.describe.configure({mode:'default'})
test.beforeAll(async()=>{
  server=await createServer({mode:'staging',envFile:false,logLevel:'error',
    cacheDir:'.tmp/vite-discovery-test',server:{host:'127.0.0.1',port:0,hmr:false,open:false,watch:null}})
  await server.listen()
  origin=new URL(server.resolvedUrls!.local[0]).origin
})
test.afterAll(async()=>{await server?.close()})

const games=[
  {slug:'green-river',title:'Pădurea verde',description:'Cross a river.',creator:'mia',config:baseConfig},
  {slug:'morning',title:'Morning',description:'Collect three stars.',creator:'eli',config:baseConfig},
]
const feed={
  viewer:'hero',following:['mia'],saved:[],weekly:{'green-river':2},ranked:{morning:5},authors:{mia:1,eli:2},
  today:'petal-post',releases:games.map((game,i)=>({slug:game.slug,owner:game.creator,release:1,published:i+1,remix:i===0,jam:i===0})),
}
const catalog={games,builtinRatings:{'pulse-patrol':{average:4.5,count:2,written:0}}}
const button=(page:Page,name:string)=>page.getByRole('button',{name,exact:true})
const search=(page:Page)=>page.getByRole('searchbox',{name:'Search games'})
const titles=(page:Page)=>page.locator('.gallery .card h3')
const count=(page:Page)=>page.locator('.browse-count')

test.beforeEach(async({page})=>{
  await page.route('**/*',route=>{
    const url=new URL(route.request().url())
    if(url.origin!==origin)return route.abort()
    if(!url.pathname.startsWith('/api/'))return route.continue()
    const replies:Record<string,object>={
      '/api/session':{username:null},
      '/api/preview':{enabled:true,remaining:4,unlimited:true},
      '/api/player/session':{player:{username:'hero',id:'fixture',creator:false,avatar:0}},
      '/api/player/discover':feed,
      '/api/explore':catalog,
      '/api/explore/mia':{games:games.filter(game=>game.creator==='mia')},
    }
    if(route.request().method()==='POST'&&url.pathname!=='/api/player/discover')return route.abort()
    return replies[url.pathname]?route.fulfill({json:replies[url.pathname]}):route.abort()
  })
})

test('find, filter, copy a clean public link, refresh, and clear',async({page})=>{
  await page.addInitScript(()=>{
    Object.defineProperty(navigator,'clipboard',{value:undefined})
  })
  await page.goto(origin+'/explore?campaign=spring#test')
  await expect(count(page)).toHaveText('7 games')
  await expect(page.getByText('Daily challenge')).toBeVisible()
  await page.keyboard.press('/')
  await expect(search(page)).toBeFocused()
  await search(page).fill('  PADUREA @mia 2D')
  await expect(titles(page)).toHaveText(['Pădurea verde'])
  await expect(page.getByText('Daily challenge')).toHaveCount(0)
  await button(page,'Filters').click()
  await button(page,'Remixable').click()
  await page.getByLabel('Sort games').selectOption('title')
  await button(page,'Copy link').click()
  const link=await page.getByLabel('Copy this link').inputValue()
  expect(new URL(link).searchParams.get('q')).toBe('  PADUREA @mia 2D')
  expect(link).not.toContain('campaign')
  expect(link).not.toContain('#test')
  await expect(page).toHaveURL(/sort=title/)
  await page.reload()
  await expect(titles(page)).toHaveText(['Pădurea verde'])
  await expect(button(page,'Remixable')).toHaveAttribute('aria-pressed','true')
  await expect(page.getByLabel('Sort games')).toHaveValue('title')
  await button(page,'Clear filters').click()
  await expect(search(page)).toBeFocused()
  await expect(count(page)).toHaveText('7 games')
  await expect(page).toHaveURL(origin+'/explore?campaign=spring#test')
  await search(page).fill('absent')
  await expect(count(page)).toHaveText('0 games')
  await expect(button(page,'Play random')).toBeDisabled()
  await search(page).press('Escape')
  await expect(count(page)).toHaveText('7 games')
})

test('creator profiles, following, weekly entries, demo templates and ratings',async({page})=>{
  await page.goto(origin+'/explore')
  await expect(page.getByText('Daily challenge')).toBeVisible()
  await button(page,'Filters').click()
  await page.getByLabel('Sort games').selectOption('rating')
  await expect(titles(page).first()).toHaveText('Pulse Patrol')
  await expect(page.locator('.game-rating')).toHaveText('4.5 · 2 ratings')
  await button(page,'Remixable').click()
  await expect(count(page)).toHaveText('5 games')
  await expect(titles(page)).not.toContainText(['Morning'])
  await expect(page.getByRole('link',{name:'Make your own version'})).toHaveCount(4)
  await button(page,'Weekly jam').click()
  await expect(titles(page)).toHaveText(['Pădurea verde'])
  await expect(page.getByText('2 verified rounds')).toBeVisible()
  await button(page,'Following').click()
  await expect(titles(page)).toHaveText(['Pădurea verde'])
  await expect(button(page,'Copy link')).toHaveCount(0)
  await expect(button(page,'Remix')).toBeVisible()
  await page.getByRole('link',{name:'@mia',exact:true}).click()
  await expect(page).toHaveURL(origin+'/explore?creator=mia')
  await expect(button(page,'Unfollow')).toBeVisible()
  await expect(titles(page)).toHaveText(['Pădurea verde'])
})

test('failed catalog and activity requests retry independently, retaining the query',async({page})=>{
  await page.route('**/api/explore',r=>r.fulfill({status:503,json:{error:'Unavailable'}}),{times:1})
  await page.route('**/api/player/discover',r=>r.fulfill({status:503,json:{error:'Unavailable'}}),{times:1})
  await page.goto(origin+'/explore')
  await expect(button(page,'Try again')).toBeVisible()
  await expect(button(page,'Reload activity')).toBeVisible()
  await expect(count(page)).toHaveText('5 games')
  await expect(page.getByRole('link',{name:'Play Frostveil'})).toBeVisible()
  await search(page).fill('river')
  await button(page,'Try again').click()
  await expect(titles(page)).toHaveText(['Pădurea verde'])
  await button(page,'Reload activity').click()
  await expect(button(page,'Remix')).toBeVisible()
  await expect(search(page)).toHaveValue('river')
  await expect(page.getByRole('alert')).toHaveCount(0)
})

test('the open play feed retains its current game when the catalog arrives late',async({page})=>{
  let release!:()=>void
  const delayed=new Promise<void>(resolve=>{release=resolve})
  await page.route('**/api/explore',async r=>{await delayed;await r.fulfill({json:catalog})})
  await page.route('**/embed/*',r=>r.fulfill({contentType:'text/html',body:'<main>Preview</main>'}))
  try{
    await page.goto(origin+'/explore')
    await button(page,'Play feed').click()
    const modal=page.getByRole('dialog')
    await expect(modal.locator('iframe')).toHaveAttribute('title','Rooftop Rush')
    await modal.getByRole('button',{name:/Next/}).click()
    await expect(modal.locator('iframe')).toHaveAttribute('title','Pulse Patrol')
    release()
    await expect(count(page)).toHaveText('7 games')
    await expect(modal.getByRole('status')).toHaveText('2 / 4')
    await expect(modal.locator('iframe')).toHaveAttribute('title','Pulse Patrol')
    await page.keyboard.press('Escape')
    await expect(modal).toHaveCount(0)
    await button(page,'Play feed').click()
    await expect(modal.locator('iframe')).toHaveAttribute('title','Pădurea verde')
  }finally{release()}
})

test('narrow and enlarged Explore layouts keep play controls accessible',async({page})=>{
  await page.goto(origin+'/explore')
  await expect(page.getByRole('link',{name:'Dashboard'})).toBeVisible()
  await expect(page.getByRole('link',{name:'Play Frostveil'})).toBeVisible()
  await expect(page.getByText('Daily challenge')).toBeVisible()
  for(const [width,font] of [[320,100],[390,100],[768,100],[1440,100],[320,200],[768,200]]){
    await page.setViewportSize({width,height:820})
    await page.evaluate(font=>{document.documentElement.style.fontSize=font+'%'},font)
    if(font===100)expect((await page.locator('.frostveil-feature').boundingBox())!.y).toBeLessThan(550)
    for(const label of ['Filters','Play random']){
      const box=(await button(page,label).boundingBox())!
      expect(Math.min(box.width,box.height)).toBeGreaterThanOrEqual(44)
    }
    await button(page,'Filters').click()
    expect(await page.evaluate(()=>document.documentElement.scrollWidth),width+' px at '+font+'%').toBeLessThanOrEqual(width)
    await button(page,'Filters').click()
  }
})

test('preserves a custom brief and hands it to Studio without generating',async({page})=>{
  const prompt='Creează un joc cu un iepure pe gheață.\nAjută-l să găsească o ieșire.'
  await page.route('**/studio?*',r=>r.fulfill({contentType:'text/html',body:'<h1>Studio destination</h1>'}))
  await page.goto(origin)
  const idea=page.getByLabel('Game idea',{exact:true})
  await idea.fill(prompt)
  await page.getByLabel('Preferred game format').selectOption('world')
  await button(page,'3D racing').click()
  await button(page,'Surprise me').click()
  await button(page,'Undo example').click()
  await expect(idea).toHaveValue(prompt)
  await expect(page.getByLabel('Preferred game format')).toHaveValue('world')
  await idea.press('Control+Enter')
  await expect(page).toHaveURL(origin+'/studio?mode=creative&format=2d')
  expect(await page.evaluate(()=>sessionStorage.getItem('jotcade.studio.idea'))).toBe(prompt)
})

test('Home offers an arena starting point and routes a 3D maze to the FPS editor',async({page})=>{
  await page.route('**/studio?*',r=>r.fulfill({contentType:'text/html',body:'<h1>Studio destination</h1>'}))
  for(const width of [1440,390]){
    await page.setViewportSize({width,height:850})
    await page.goto(origin)
    const arena=page.getByRole('link',{name:'Build a MOBA'})
    await expect(arena).toHaveAttribute('href','/studio?mode=creative&format=arena')
    await arena.click({trial:true})
    await page.getByRole('link',{name:'Play Frostveil'}).click({trial:true})
    await button(page,'FPS maze').click()
    await button(page,'Open in Studio').click()
    await expect(page).toHaveURL(origin+'/studio?mode=creative&format=fps')
    await page.goto(origin)
    await page.getByLabel('Preferred game format').selectOption('')
    await page.getByLabel('Game idea',{exact:true}).fill('A drifting raft and a hidden island')
    await button(page,'Open in Studio').click()
    await expect(page).toHaveURL(origin+'/studio?mode=creative&format=auto')
  }
})

test('blocked storage keeps the full idea available on both creation paths',async({page})=>{
  await page.addInitScript(()=>{
    Object.defineProperty(window,'sessionStorage',{get(){throw new Error('Storage disabled')}})
  })
  await page.goto(origin)
  const idea=page.getByLabel('Game idea',{exact:true})
  const prompt='Un joc de curse cu obstacole. '.repeat(30)
  await idea.fill(prompt)
  await button(page,'Open in Studio').click()
  await expect(page.getByRole('alert')).toContainText('browser blocked')
  await expect(idea).toHaveValue(prompt)
  await button(page,'Create game').click()
  await button(page,'Open Creative Studio').click()
  await expect(page.getByRole('dialog').getByRole('alert')).toContainText('browser blocked')
  await expect(page.getByLabel('Edit game idea')).toHaveValue(prompt)
})
