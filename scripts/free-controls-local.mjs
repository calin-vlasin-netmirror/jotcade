// Run with PLAYWRIGHT_BROWSERS_PATH=0. The release and API are local fixtures.
// Chromium touch events go through pointer capture and the real game worker.
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {mkdir,readFile} from 'node:fs/promises'
import react from '@vitejs/plugin-react'
import {chromium} from 'playwright'
import {createServer} from 'vite'

const server=await createServer({
  configFile:false,envDir:false,plugins:[react()],cacheDir:'.tmp/free-controls-vite',
  mode:'staging',logLevel:'error',
  define:{'import.meta.env.JOTCADE_VERSION':JSON.stringify('0.0.0-local'),
    'import.meta.env.JOTCADE_BUILT_AT':JSON.stringify('2026-01-01 00:00:00')},
  server:{host:'127.0.0.1',port:0,hmr:false,watch:null},
})
const report='local-report/free-controls'
const capture=process.argv.includes('--capture-only')
const only=process.argv.find(arg=>arg.startsWith('--only='))?.slice(7).split(',')
const issues=[]
let passed=0
let browser
try{
  await mkdir(report,{recursive:true})
  await server.listen()
  const origin=new URL(server.resolvedUrls.local[0]).origin
  const {creativeWorld}=await server.ssrLoadModule('/src/creative/project.ts')
  const {pearlbound}=await server.ssrLoadModule('/src/creative/free/pearlbound.ts')
  const {lighthouse}=await server.ssrLoadModule('/src/creative/free/lighthouse.ts')
  const read=async name=>JSON.parse(await readFile('docs/examples/'+name+'.json','utf8'))
  const projects={
    pearlbound,lighthouse,playground:lighthouse,cloud:await read('cloud-circuit'),vault:await read('arhiva-zorilor'),
    input:{
      title:'Controller test',version:1,format:'2d',audio:'silent',memory:'',scenes:[],
      objective:'Hold controls to show their combined score.',
      scripts:[
        {id:'init',source:'s.mask=0;'},
        {id:'update',source:'s.mask=i.left+i.right*2+i.up*4+i.down*8+i.a*16+i.b*32+i.c*64+i.click*128;score(s.mask);'},
        {id:'draw',source:"clear('#04142e');circle(320+s.mask,270,50,'#44ffee');"},
      ],
    },
  }
  browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']})
  for(const [slug,width,height] of [
    ['playground',844,390],['playground',390,844],['playground',1280,800],
    ['pearlbound',320,568],['pearlbound',390,844],['pearlbound',844,390],['pearlbound',1366,820],
    ['vault',568,320],['cloud',390,844],['lighthouse',320,568],['lighthouse',844,390],
    ['input',390,844],['input',1280,800],
  ]){
    if(only&&!only.includes(slug))continue
    const config=creativeWorld(projects[slug])
    const release={gameId:randomUUID(),compatibility:'bc'.repeat(32),number:1}
    const game={config,release,slug,creator:'local_tester',title:config.title,description:config.description}
    const mobile=width<1000
    const page=await browser.newPage({baseURL:origin,serviceWorkers:'block',viewport:{width,height},isMobile:mobile,hasTouch:mobile})
    page.setDefaultTimeout(20000)
    page.on('pageerror',e=>issues.push(e.message))
    if(slug==='input'&&!mobile)await page.addInitScript(()=>{
      window.pad=null
      Object.defineProperty(navigator,'getGamepads',{value:()=>[window.pad]})
    })
    await page.route('**/*',route=>{
      const req=route.request(),url=new URL(req.url()),path=url.pathname
      if(url.origin!==origin)return route.abort()
      if(!path.startsWith('/api/'))return route.continue()
      const send=json=>route.fulfill({json})
      if(path==='/api/play/'+slug)return send({game})
      if(path.startsWith('/api/player/progress/'))return send({player:null,save:null,release})
      if(path.startsWith('/api/reviews/')&&req.method()==='GET')return send({
        summary:{count:0,average:null,written:0},gameId:release.gameId,reviews:[],mine:null,username:null,owner:false,
        eligibleRelease:null,hidden:false,
      })
      return send({})
    })
    const button=name=>page.getByRole('button',{name,exact:true})
    const snap=name=>page.screenshot({path:report+'/'+slug+'-'+width+'-'+name+'.png'})
    try{
      const playground=slug==='playground'
      await page.goto(playground?'/try':'/play/'+slug)
      await button(playground?'Play your version':'Play now').click()
      const running=page.locator('.free-player[data-phase=running]')
      await running.waitFor()
      await page.evaluate(()=>document.fonts.ready)
      await snap('play')
      const canvas=page.getByTestId('free-play')
      const pad=page.getByTestId('free-touch')
      const mask=await pad.locator('button').evaluateAll(items=>items.map(item=>item.dataset.padKey).join(','))
      console.log(slug,width,mask)
      if(capture){passed++;continue}
      const score=page.getByTestId('free-score')
      const pause=page.locator('.free-player[data-phase=paused]')
      const key=id=>pad.locator('[data-pad-key='+id+']')
      const assertInput=async bits=>{
        const first=Number(await canvas.getAttribute('data-tick'))
        await page.waitForFunction(n=>Number(document.querySelector('[data-testid=free-play]').dataset.tick)>n+3,first)
        assert.equal(await score.textContent(),String(bits),'The worker must receive the expected input mask')
        const active=await pad.locator('[data-pressed=true]').evaluateAll(items=>items.reduce((mask,b)=>mask|Number(b.dataset.bit),0))
        assert.equal(active,bits&127,'The highlighted controls match the sampled input')
      }
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1))
      assert.equal(await pad.isVisible(),mobile)
      assert(await canvas.getAttribute('aria-describedby'))
      const board=await canvas.boundingBox()
      assert(board&&board.y>=0&&board.y+board.height<=height,'The game must fit in the viewport')
      if(width===844)assert(board.width>=570,'The side controls should not shrink the game twice')
      if(mobile)for(const item of await pad.locator('button').all()){
        const box=await item.boundingBox()
        assert(box&&box.x>=0&&box.y>=0&&box.x+box.width<=width&&box.y+box.height<=height)
        assert(box.width>=44&&box.height>=44,'Each button must remain thumb-sized')
        assert(box.y>=board.y+board.height||box.x+box.width<=board.x||box.x>=board.x+board.width,'No button obscures play')
      }
      if(slug==='pearlbound'||slug==='lighthouse'||playground){
        assert.equal(mask,'Left,Up,Down,Right,A')
        const action=slug==='pearlbound'?'Boost':'Shield'
        assert.equal(await key('A').getAttribute('aria-description'),action)
        if(mobile)assert(await key('A').getByText(action).isVisible())
        const [x,y]=slug==='pearlbound'?[160,155]:[775,396]
        const point={position:{x:x*board.width/960,y:y*board.height/540}}
        if(mobile)await canvas.tap(point)
        else await canvas.click(point)
        await score.getByText('50',{exact:true}).waitFor()
        if(!mobile){
          await button('Mute sound').click()
          assert(await canvas.evaluate(c=>c===document.activeElement),'Mute must not intercept the next Space')
          await page.keyboard.down('Space')
          await page.locator('.control-rows [data-pressed=true]').filter({hasText:'Space'}).waitFor()
          await page.keyboard.up('Space')
        }
        if(width===320){
          await button('How to play').tap()
          const help=page.getByRole('dialog',{name:'How to play'})
          await help.getByText('Gamepad controls').tap()
          const resume=await help.getByRole('button',{name:'Resume'}).boundingBox()
          assert(resume&&resume.y+resume.height<height,'Resume stays in view on short phones')
          await snap('help')
          await help.getByRole('button',{name:'Resume'}).tap()
          await running.waitFor()
          assert(await canvas.evaluate(c=>c===document.activeElement))
        }
      }
      if(slug==='input'&&mobile){
        const cdp=await page.context().newCDPSession(page)
        const touch=(type,...touchPoints)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints})
        const location=async(k,id)=>{
          const box=await key(k).boundingBox()
          return {id,x:box.x+box.width/2,y:box.y+box.height/2}
        }
        const right=await location('Right',1),up=await location('Up',1),left=await location('Left',1)
        const action=await location('A',2)
        const corner={...right,y:up.y},centre={...right,x:up.x}
        await touch('touchStart',right)
        await assertInput(2)
        await touch('touchMove',corner)
        await assertInput(6)
        await touch('touchStart',corner,action)
        await assertInput(22)
        const fill=await key('A').evaluate(el=>getComputedStyle(el).backgroundColor)
        assert.equal(fill,await key('Up').evaluate(el=>getComputedStyle(el).backgroundColor))
        await snap('diagonal')
        await touch('touchMove',left,action)
        await assertInput(17)
        await touch('touchMove',centre,action)
        await assertInput(16)
        await touch('touchCancel')
        await assertInput(0)
        await touch('touchStart',centre)
        await touch('touchMove',up)
        await assertInput(4)
        await page.keyboard.press('p')
        await pause.waitFor()
        await touch('touchEnd')
        await button('Resume').tap()
        await running.waitFor()
        await assertInput(0)
        await cdp.detach()
      }
      if(slug==='input'&&!mobile){
        const gamepad=(buttons,axes=[0,0])=>page.evaluate(({buttons,axes})=>{
          window.pad=buttons?{connected:true,mapping:'standard',axes,
            buttons:Array.from({length:17},(_,n)=>({pressed:buttons.includes(n)}))}:null
        },{buttons,axes})
        await gamepad([0,12,15])
        await assertInput(22)
        await gamepad([2,3],[-.8,.5])
        await assertInput(105)
        await gamepad([])
        await assertInput(0)
        await gamepad([9])
        await pause.waitFor()
        await button('How to play').click()
        const help=page.getByRole('dialog',{name:'How to play'})
        const paint=()=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))))
        await gamepad([])
        await paint()
        await gamepad([9])
        await paint()
        assert(await help.isVisible(),'Start must not resume behind an open dialog')
        await help.getByRole('button',{name:'Resume'}).click()
        await running.waitFor()
        await assertInput(0)
        await gamepad([])
        await paint()
        await gamepad([9])
        await pause.waitFor()
        await paint()
        assert(await pause.isVisible(),'Holding Start keeps the game paused')
        await gamepad([])
        await paint()
        await gamepad([9])
        await running.waitFor()
        await gamepad([0])
        await assertInput(16)
        await gamepad(null)
        await assertInput(0)
        await page.locator('.free-extras summary').focus()
        await page.keyboard.press('Space')
        assert(await page.locator('.free-extras details[open]').isVisible(),'Space activates the focused disclosure')
        await canvas.focus()
        await page.keyboard.down('ArrowRight')
        await page.keyboard.down('Space')
        await assertInput(18)
        await page.keyboard.up('Space')
        await page.keyboard.up('ArrowRight')
        await assertInput(0)
      }
      passed++
    }catch(error){
      await snap('failure')
      throw error
    }finally{await page.close()}
  }
  assert.deepEqual(issues,[])
  assert(passed,'No games matched the supplied filter')
  console.log(passed+' local controls scenarios passed')
}finally{
  await browser?.close()
  await server.close()
}
