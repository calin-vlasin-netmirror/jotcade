// Run from the project root. No network, sockets or account creation.
import {build} from 'esbuild'
import {chromium,webkit} from '@playwright/test'
import {strict as assert} from 'node:assert'
import {readFileSync} from 'node:fs'

const js=(await build({bundle:true,write:false,jsx:'automatic',loader:{'.css':'empty','.wav':'dataurl'},define:{'import.meta.env.MODE':'"staging"','process.env.NODE_ENV':'"production"'},
  stdin:{resolveDir:process.cwd(),loader:'tsx',contents:`
    import {createRoot} from 'react-dom/client'
    import {defaultArena} from './src/arena/spec'
    import ArenaPlayer from './src/arena/ui/ArenaPlayer'
    const spec=defaultArena()
    spec.theme=new URL(location.href).searchParams.get('theme')||'forest'
    createRoot(document.getElementById('root')).render(<ArenaPlayer spec={spec} title="Riftbound" release="sample" releaseNumber={3}/>)
  `}})).outputFiles[0].text
const css=['src/style.css','src/arena/ui/arena.css'].map(n=>readFileSync(n,'utf8')).join('\n')
for(const engine of [chromium,webkit]){
  const browser=await engine.launch()
  try{
    const page=await browser.newPage({viewport:{width:1280,height:900}})
    const errors=[],counts=[]
    page.on('pageerror',err=>errors.push(err.toString()))
    page.setDefaultTimeout(6500)
    await page.route('**/*',async route=>{
      const url=new URL(route.request().url())
      if(url.pathname==='/')return route.fulfill({contentType:'text/html',body:'<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><style>'+css+'</style><div id="root"></div><script src="play.js"></script>'})
      if(url.pathname==='/play.js')return route.fulfill({contentType:'text/javascript',body:js})
      if(url.pathname==='/api/play/sample'){counts.push(route.request().postDataJSON());return route.fulfill({json:{ok:true}})}
      return route.abort()
    })
    const id=name=>page.getByTestId('arena-'+name)
    const btn=name=>page.getByRole('button',{name,exact:true})
    async function shot(name){
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'page overflow at '+name)
      if(engine===chromium)await page.screenshot({path:'.tmp/arena-'+name+'.png',fullPage:true})
    }
    for(const [width,height,theme] of [[1280,900,'forest'],[375,812,'ice'],[812,375,'desert'],[320,720,'volcanic'],[768,1024,'neon']]){
      await page.setViewportSize({width,height})
      await page.goto('https://arena.test/?theme='+theme+(width===375?'&room=ABCDEF234567':''))
      await id('practice').waitFor()
      if(width===375)assert.equal(await id('code').inputValue(),'ABCDEF234567')
      await page.locator('.rf-roster button').nth(1).click()
      await shot('pick-'+width)
      await id('practice').click()
      await id('board').waitFor()
      await page.waitForFunction(()=>+document.querySelector('.rf-match').dataset.tick>=4)
      assert.equal(counts.at(-1)?.release,3)
      assert(await id('board').evaluate(c=>c.width>250&&c.height>155))
      await shot('live-'+width)
      await id('shop').click()
      await id('buy-hp-1').click()
      await btn('Sell River Heart').waitFor()
      await shot('shop-'+width)
      await id('buy-hp-2').click()
      await btn('Sell Jade Heart').waitFor()
      assert.equal(await btn('Sell River Heart').count(),0,'Consumed component still in inventory')
      await btn('Sell Jade Heart').click()
      await btn('Sell Jade Heart').waitFor({state:'hidden'})
      await btn('Close shop').click()
      await id('projection').click()
      assert.equal(await id('projection').getAttribute('aria-pressed'),'true')
      await page.waitForTimeout(90)
      if(width===1280||width===375)await shot('top-'+width)
      await btn('Slipstream').click()
      assert.equal(await btn('Slipstream').getAttribute('aria-pressed'),'true')
      await id('board').click()
      await page.waitForFunction(()=>document.querySelector('[aria-label="Slipstream"]')?.disabled)
      assert.equal(await btn('Slipstream').getAttribute('aria-pressed'),'false')
      await page.keyboard.press('v')
      assert.equal(await id('projection').getAttribute('aria-pressed'),'false')
      await id('board').click()
      await btn('Zoom out').click()
      await id('radar').click()
      await btn('Follow hero').click()
      await id('pause').click()
      const now=await page.locator('.rf-match').getAttribute('data-tick')
      await page.waitForTimeout(225)
      assert.equal(await page.locator('.rf-match').getAttribute('data-tick'),now)
      await page.locator('.rf-dialog button').click()
      await id('leave').click();await id('confirm').click()
      await id('practice').waitFor()
      assert.deepEqual(errors,[])
      console.log(engine.name(),width,theme,'passed')
    }
    assert.equal(counts.length,5)
  }finally{await browser.close()}
}
