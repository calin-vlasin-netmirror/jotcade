// Run with PLAYWRIGHT_BROWSERS_PATH=0. Every account, API response and save is local.
// The creator points at something in the running game, on a computer and a phone.
import assert from 'node:assert/strict'
import {mkdirSync} from 'node:fs'
import {randomUUID} from 'node:crypto'
import react from '@vitejs/plugin-react'
import {chromium} from 'playwright'
import {createServer} from 'vite'

const out='local-report/point/'
mkdirSync(out,{recursive:true})
const server=await createServer({
  configFile:false,envDir:false,plugins:[react()],cacheDir:'.tmp/workbench-vite',mode:'staging',logLevel:'error',
  define:{'import.meta.env.JOTCADE_VERSION':JSON.stringify('0.0.0-local'),'import.meta.env.JOTCADE_BUILT_AT':JSON.stringify('2026-01-01 00:00:00')},
  server:{host:'127.0.0.1',port:0,hmr:false,watch:null},
})
let browser
try{
  await server.listen()
  const origin=new URL(server.resolvedUrls.local[0]).origin
  const {creativeWorld}=await server.ssrLoadModule('/src/creative/project.ts')
  const {rally,orbit}=await server.ssrLoadModule('/src/creative/free/examples.ts')
  const files=(base,sources,more)=>({...base,...more,scripts:base.scripts.filter(s=>['init','update','draw'].includes(s.id)).map(s=>({...s,source:sources[s.id]}))})
  // Three guards from one list, a player and a label. The guards walk, so a tap needs the current moment.
  const flat=files(orbit,{
    init:"s.hero={x:480,y:300};s.guards=[{x:200,y:150,speed:40},{x:480,y:150,speed:60},{x:760,y:150,speed:80}];s.left=3;",
    update:"s.hero.x+=(i.right-i.left)*4;for(const g of s.guards){g.y+=g.speed/30;if(g.y>430)g.y=150;if(Math.hypot(g.x-s.hero.x,g.y-s.hero.y)<20)lose();}if(time>200)win();",
    draw:"clear('#10263a');rect(0,440,960,100,'#2f5d3a');for(const g of s.guards){circle(g.x,g.y,26,'#c94f4f');rect(g.x-10,g.y-44,20,18,'#ffcf9a')}circle(s.hero.x,s.hero.y,22,'#5ad1ff');text('Guards '+s.left,30,40,26,'#ffffff');",
  },{title:'Point test',keyboard:undefined})
  const solid=files(rally,{
    init:"s.car={x:0,z:4};s.crate={x:-2.4,z:0};",
    update:"s.car.x+=(i.right-i.left)*0.05;if(time>200)win();",
    draw:"sky('#7fb8e8','#d8efff');camera(0,6,11,0,0,0,55);box(0,-.2,0,16,.4,14,'#4d7a4f');box(s.crate.x,.8,s.crate.z,1.6,1.6,1.6,'#b8854a');sphere(s.car.x,.6,s.car.z,.6,'#ff5a5a');",
  },{title:'Point test 3D',keyboard:undefined})
  browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']})
  for(const [name,project,viewport,phone,wide] of [['2d-wide',flat,{width:1366,height:900},false,true],['2d-phone',flat,{width:390,height:844},true,false],['3d-wide',solid,{width:1366,height:900},false,true],['3d-phone',solid,{width:390,height:844},true,false]]){
    const game={id:randomUUID(),title:project.title,config:creativeWorld(project),prompt:'',description:project.objective,updated:Date.now(),plays:0,version:2}
    const context=await browser.newContext({baseURL:origin,serviceWorkers:'block',viewport,hasTouch:phone,isMobile:phone,locale:name==='2d-phone'?'ro-RO':'en-GB',deviceScaleFactor:phone?2:1})
    if(name==='2d-phone')await context.addInitScript(()=>{localStorage['jotcade.language']??='ro'})
    const page=await context.newPage()
    const errors=[],builds=[],saves=[]
    page.on('pageerror',e=>errors.push(e.message))
    page.setDefaultTimeout(20000)
    let current=game,build,finish=false
    await page.route('**/*',async route=>{
      const req=route.request(),url=new URL(req.url())
      if(url.origin!==origin)return route.abort()
      const path=url.pathname,reply=json=>route.fulfill({json})
      if(!path.startsWith('/api/'))return route.continue()
      if(path==='/api/session')return reply({username:'tester'})
      if(path==='/api/builds'){
        const body=req.postDataJSON()
        if(body.action==='history')return reply({recent:[]})
        if(body.action==='start'){
          builds.push(body)
          build={id:randomUUID(),seq:1,mode:'autonomous',status:'running',phase:'build',prompt:body.prompt,format:'2d',projectId:game.id,version:current.version,
            index:0,milestones:[],created:Date.now(),updated:Date.now(),costMicros:0,calls:1,unknown:0,repairs:0}
        }else if(body.action==='status'&&build&&finish&&build.status==='running'){
          // The answer of the AI, saved by the queue.
          const scripts=current.config.creative.scripts.map(s=>s.id==='draw'?{...s,source:s.source+(project===flat?"text('NEW',480,270,60,'#ffffff','center');":"text('NEW',480,120,60,'#ffffff','center');")}:s)
          current={...current,version:current.version+1,config:{...current.config,creative:{...current.config.creative,scripts}}}
          build={...build,seq:2,status:'complete',phase:'build',version:current.version,playableVersion:current.version,verifiedVersion:current.version,index:1,updated:Date.now()}
        }
        return build?reply({build}):route.fulfill({status:404,json:{error:'No build.'}})
      }
      if(path.startsWith('/api/studio-chat/'))return reply({messages:[],cursor:0})
      if(path==='/api/preview'&&req.method()==='GET')return reply({enabled:true,remaining:100,personalRemaining:4,coins:900,claude:true})
      if(path==='/api/games/'+game.id){
        if(req.method()==='POST'){
          const body=req.postDataJSON()
          saves.push(body)
          current={...current,...body.draft,version:current.version+1}
        }
        return reply({game:current})
      }
      return reply({})
    })
    await page.goto('/studio/'+game.id)
    const ro=name==='2d-phone'
    const button=text=>page.getByRole('button',{name:text,exact:true})
    if(phone)await page.getByRole('tab',{name:/Preview|Previzualizare|Joc/}).click()
    await page.locator('.studio-bench button').first().click()
    const layer=page.getByTestId('point-layer'),label=page.getByTestId('point-label')
    await layer.waitFor()
    await page.screenshot({path:out+name+'-0.png'})
    // Play a little, then point again at a guard that has moved.
    const resume=page.locator('.free-player .creative-bar button').last()
    await resume.click()
    await page.waitForTimeout(1300)
    await page.locator('.free-player .creative-bar button').nth(-3).click()
    await layer.waitFor()
    await layer.scrollIntoViewIfNeeded()
    const at=async(x,y)=>{
      const b=await layer.boundingBox()
      const px=b.x+x/960*b.width,py=b.y+y/540*b.height
      if(phone)await page.touchscreen.tap(px,py);else await page.mouse.click(px,py)
    }
    if(project===flat){
      // The slowest guard is somewhere below its first place. Look for it.
      let hit=false
      for(let y=170;y<430&&!hit;y+=22){await at(200,y);hit=await label.count()>0&&(await label.textContent())==='guards'}
      assert(hit,'the guard was found at its current place')
    }else{
      await at(377,238)
      assert.match(await label.textContent()??'',/crate|box/)
    }
    await page.screenshot({path:out+name+'-1.png'})
    const wish=page.locator('.point-sheet textarea')
    // Free: a color by tapping, then a color in words, then undo.
    await page.locator('.point-tones button').nth(3).click()
    const status=page.locator('.point-sheet p[role=status]')
    await status.waitFor()
    await page.screenshot({path:out+name+'-2.png'})
    await wish.fill(ro?'fă-l galben':'make it yellow')
    await page.locator('.point-actions button[type=submit]').click()
    await page.waitForFunction(()=>document.querySelector('.point-sheet textarea').value==='')
    assert.equal(builds.length,0)
    await wish.fill('make it chase the player')
    await page.locator('.point-actions button[type=submit]').click()
    await page.locator('.point-sheet p[role=alert]').waitFor()
    assert.equal(builds.length,0,'a request waits until the free change is kept or undone')
    await wish.fill('')
    await page.locator('.point-actions button.primary').click()
    await page.waitForFunction(()=>!document.querySelector('.point-sheet'))
    // Kept: a new version, the same round, paused.
    await page.locator('.free-player[data-phase=paused]').waitFor()
    assert.equal(saves.length,1)
    assert.match(saves[0].draft.config.creative.scripts.find(s=>s.id==='draw').source,/#fdda4e/)
    assert.match(saves[0].localChange.prompt,/^(Pointed at the game|Am arătat)/)
    await page.screenshot({path:out+name+'-3.png'})
    // Paid: the words of the creator go first, the measured part follows.
    await page.locator('.creative-overlay').getByRole('button',{name:/Point and change|Arată și schimbă/}).click()
    await layer.waitFor();await layer.scrollIntoViewIfNeeded()
    if(project===flat){
      let hit=false
      for(let y=170;y<430&&!hit;y+=22){await at(200,y);hit=await label.count()>0&&(await label.textContent())==='guards'}
      assert(hit)
    }else await at(377,238)
    await wish.fill('make it chase the player')
    await page.screenshot({path:out+name+'-4.png'})
    await page.locator('.point-actions button[type=submit]').click()
    await page.waitForFunction(()=>true)
    for(let i=0;i<60&&!builds.length;i++)await page.waitForTimeout(100)
    assert.equal(builds.length,1,'one tap starts one build')
    assert(builds[0].prompt.includes('make it chase the player'))
    if(project===flat)assert.match(builds[0].prompt,/State s\.guards\[0\]/)
    else assert.match(builds[0].prompt,/State s\.crate/)
    await page.waitForTimeout(400)
    await page.screenshot({path:out+name+'-5.png'})
    // The new version replaces the paused round by itself.
    await page.locator('.creative-overlay strong').filter({hasText:/on its way|pe drum/}).waitFor({timeout:6000})
    await page.locator('.free-player[data-phase=paused]').waitFor()
    finish=true
    await page.locator('.free-player').waitFor({state:'detached'})
    assert.match(await page.locator('.build-preview-status [role=status]').textContent()??'',/v4/)
    await page.waitForTimeout(700)
    await page.screenshot({path:out+name+'-6.png'})
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1),'no sideways scrolling')
    assert.deepEqual(errors,[])
    console.log(name,'ok',JSON.stringify(builds[0].prompt).slice(0,420),builds[0].coins)
    await context.close()
  }
}finally{await browser?.close();await server.close()}
