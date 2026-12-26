// Run with PLAYWRIGHT_BROWSERS_PATH=0. Every account, API response and save is local.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import react from '@vitejs/plugin-react'
import { chromium } from 'playwright'
import { createServer } from 'vite'

const server = await createServer({
  configFile: false, envDir: false, plugins: [react()], cacheDir: '.tmp/guest-play-vite',
  mode: 'staging', logLevel: 'error',
  define: {
    'import.meta.env.JOTCADE_VERSION': JSON.stringify('0.0.0-local'),
    'import.meta.env.JOTCADE_BUILT_AT': JSON.stringify('2026-01-01 00:00:00'),
  },
  server: { host: '127.0.0.1', port: 0, hmr: false, watch: null },
})
let browser
try {
  await server.listen()
  const origin = new URL(server.resolvedUrls.local[0]).origin
  const { creativeWorld } = await server.ssrLoadModule('/src/creative/project.ts')
  const {builtin}=await server.ssrLoadModule('/src/progress.ts')
  const runner=builtin('rooftop-rush').release
  const issues=[]
  browser = await chromium.launch({args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']})
  for(const [width,height,three] of [[1440,900,false],[390,844,false],[844,390,false],[320,640,false],
    [1280,800,true],[412,896,true],[852,393,true]]){
    const slug=three?'cloud-circuit':'arhiva-zorilor'
    const config=creativeWorld(JSON.parse(await readFile('docs/examples/'+slug+'.json','utf8')))
    const release={gameId:randomUUID(),compatibility:'ab'.repeat(32),number:1}
    const game={config,release,slug,creator:'test_creator',title:config.title,description:config.description}
    let outage=false
    const mobile=width<1000
    const page=await browser.newPage({baseURL:origin,serviceWorkers:'block',viewport:{width,height},hasTouch:mobile})
    const writes=[]
    page.setDefaultTimeout(14000)
    page.on('pageerror',e=>issues.push(e.message))
    page.on('console',m=>{if(!outage&&m.type()==='error')console.log(m.text().slice(0,200))})
    await page.route('**/*',route=>{
      const req=route.request(), url=new URL(req.url()), path=url.pathname
      if(url.origin!==origin)return route.abort()
      if(!path.startsWith('/api/'))return route.continue()
      if(req.method()==='POST')writes.push(path)
      const send=json=>route.fulfill({json})
      if(path==='/api/play/'+game.slug&&outage)return route.fulfill({status:503,json:{error:'Release check unavailable.'}})
      if(path==='/api/play/'+game.slug)return send({game})
      const activeRelease=path.includes('/rooftop-rush')?runner:release
      if(path.startsWith('/api/player/progress/'))return send({player:null,save:null,release:activeRelease})
      if(path.startsWith('/api/reviews/')&&req.method()==='GET')return send({
        summary:{count:0,average:null,written:0},gameId:activeRelease.gameId,reviews:[],mine:null,username:null,owner:false,
        eligibleRelease:null,hidden:false,
      })
      if(path==='/api/reviews/'+game.slug+'/start')return send({ticket:'mock'})
      return send({})
    })
    const button=name=>page.getByRole('button',{name,exact:true})
    const snap=async label=>{
      await page.evaluate(()=>document.fonts.ready)
      await page.screenshot({path:'.tmp/guest-'+width+'-'+label+'.png'})
    }
    try{
      await page.goto('/play/'+game.slug)
      await button('Play now').waitFor()
      await page.getByText('No account needed').waitFor()
      await snap('launch')
      if(three)await page.locator('.play-help').getByText('Hold Up on frozen ice to cross').waitFor()
      await page.locator('.play-help').getByText(three?'Add one charge with each rain pulse':'Prinde o scânteie').waitFor()
      const cta=await button('Play now').boundingBox()
      assert(cta&&cta.y+cta.height<height,'Play now should fit on the first screen at '+width)
      console.log(width,'Play button starts at',Math.round(cta.y))
      await button('Play now').click()
      await page.locator('.free-player[data-phase=running]').waitFor()
      await snap('play')
      const canvas=page.getByTestId('free-play')
      const ticks=async n=>{
        const target=Number(await canvas.getAttribute('data-tick'))+n
        await page.waitForFunction(t=>Number(document.querySelector('[data-testid=free-play]')?.dataset.tick)>=t,target)
      }
      const running=page.locator('.free-player[data-phase=running]')
      const paused=page.locator('.free-player[data-phase=paused]')
      const pad=page.getByTestId('free-touch')
      assert.equal(await pad.locator('button').count(),3)
      assert.equal(await pad.isVisible(),mobile)
      if(width===390){
        await button('Română').click()
        await button('Cum se joacă').click()
        const guide=page.getByRole('dialog',{name:'Cum se joacă'})
        await guide.getByText('Creează cheia liftului').waitFor()
        await page.keyboard.press('Escape')
        await paused.waitFor()
        await button('English').click()
        await button('Resume').click()
        await running.waitFor()
      }
      await button('How to play').click()
      await paused.waitFor()
      const help=page.getByRole('dialog',{name:'How to play'})
      await help.getByText(three?'Spend two charges to freeze the bridge':'Creează cheia liftului').waitFor()
      await snap('help')
      await page.keyboard.press('p')
      await paused.waitFor()
      await help.getByRole('button',{name:'Resume'}).click()
      assert(await page.getByTestId('free-play').evaluate(c=>c===document.activeElement),'Resume returns keyboard controls to the canvas')
      await running.waitFor()
      await ticks(2)
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true)
      if(mobile){
        const pos=await button('Action A').boundingBox()
        assert(pos&&pos.x>=0&&pos.y>=0&&pos.x+pos.width<=width&&pos.y+pos.height<=height,'All actions must be in view')
        await button('Action A').tap()
      }else{
        await page.keyboard.down('Space')
        await page.locator('.control-rows [data-pressed=true]').filter({hasText:'Space'}).waitFor()
        await snap('key')
        await page.keyboard.up('Space')
        await page.locator('.control-rows [data-pressed=true]').waitFor({state:'detached'})
      }
      await ticks(5)
      await button('Pause').click()
      await paused.waitFor()
      await button('Save & exit').click()
      await button('Continue game').click()
      await paused.waitFor()
      await button('Resume').click()
      await running.waitFor()
      for(const [id,key] of [['A','Space'],['B','e']]){
        if(mobile)await button('Action '+id).tap()
        else await page.keyboard.press(key)
        await ticks(5)
      }
      if(three&&mobile){
        const up=await button('Up').boundingBox()
        assert(up&&up.x>=0&&up.y+up.height<=height)
        await page.mouse.move(up.x+up.width/2,up.y+up.height/2)
        await page.mouse.down()
      }else if(three)await page.keyboard.down('ArrowUp')
      else if(mobile)await button('Action C').tap()
      else await page.keyboard.press('q')
      try{await page.locator('.free-player[data-phase=won]').waitFor()}
      finally{
        if(three&&mobile)await page.mouse.up()
        else if(three)await page.keyboard.up('ArrowUp')
      }
      assert.equal((await page.getByTestId('free-score').innerText()).trim(),'100')
      await snap('won')
      assert.equal(await pad.isVisible(),false)
      await button('Share score').click()
      assert.match(await page.getByLabel('Share link').inputValue(),/\?beat=100&v=1$/)
      await page.keyboard.press('Escape')
      if(width===1440){
        outage=true
        await button('Play again').click()
        await page.getByRole('alert').filter({hasText:'Release check unavailable.'}).waitFor()
        await button('Exit').click()
        assert.equal(await button('Share score').count(),0)
      }
      assert.deepEqual(writes.filter(path=>path==='/api/play/'+game.slug),['/api/play/'+game.slug])
      assert.equal(writes.some(path=>path==='/api/preview'||path.startsWith('/api/games')),false)
      if(width===1440||width===390){
        outage=false
        await page.goto('/play/rooftop-rush')
        await button('Play now').waitFor()
        assert.equal(await page.getByRole('link',{name:'Make your own version'}).getAttribute('href'),'/studio?template=rooftop-rush')
        await page.getByRole('heading',{name:'Player reviews'}).waitFor()
        await page.getByText('No ratings yet').waitFor()
        assert.equal(await page.locator('.review-error').count(),0)
        await snap('runner')
        const action=await button('Play now').boundingBox()
        assert(action.y+action.height<=height)
        await button('Play now').click()
        await button('Pause').waitFor()
        await button('Share game').click()
        await page.getByRole('dialog').waitFor()
        await page.keyboard.press('p')
        await page.keyboard.press('Escape')
        await button('Resume').waitFor()
      }
    }catch(e){console.log(issues,(await page.locator('body').innerText()).slice(0,200));throw e}
    finally{await page.close()}
  }
  assert.deepEqual(issues,[])
  console.log('Guest play passed on both 2D and 3D fixtures at seven desktop and mobile sizes.')
}finally{
  await browser?.close()
  await server.close()
}
