// PLAYWRIGHT_BROWSERS_PATH=0 node scripts/creative-camera-local.mjs
// Only the loopback server and in-memory draft receive requests.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdir,readFile } from 'node:fs/promises'
import react from '@vitejs/plugin-react'
import { chromium } from 'playwright'
import { createServer } from 'vite'

const server=await createServer({
  configFile:false,envDir:false,plugins:[react()],cacheDir:'.tmp/creative-camera-vite',
  mode:'staging',logLevel:'error',
  define:{'import.meta.env.JOTCADE_VERSION':JSON.stringify('0.0.0-local'),
    'import.meta.env.JOTCADE_BUILT_AT':JSON.stringify('2026-01-01 00:00:00')},
  server:{host:'127.0.0.1',port:0,hmr:false,watch:null},
})
let browser
try{
  await server.listen()
  const origin=new URL(server.resolvedUrls.local[0]).origin
  const {creativeWorld,checkProject}=await server.ssrLoadModule('/src/creative/project.ts')
  const {compatibilitySource}=await server.ssrLoadModule('/src/catalog.ts')
  const {runLab}=await server.ssrLoadModule('/src/creative/lab.ts')
  const {lighthouse}=await server.ssrLoadModule('/src/creative/free/lighthouse.ts')
  const cloud=JSON.parse(await readFile('docs/examples/cloud-circuit.json','utf8'))
  const folder='local-report/creative-camera'
  await mkdir(folder,{recursive:true})
  browser=await chromium.launch({args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']})
  for(const width of [1366,320]){
    const phone=width<600
    const page=await browser.newPage({baseURL:origin,serviceWorkers:'block',hasTouch:phone,
      viewport:{width,height:phone?700:850}})
    const issues=[]
    page.on('pageerror',e=>issues.push(e.message))
    page.setDefaultTimeout(20000)
    const make=project=>({config:creativeWorld(project),id:randomUUID(),title:project.title,description:project.objective,
      prompt:'',live:null,version:1,updated:Date.now(),plays:0})
    let game=make(cloud)
    let saves=0
    await page.route('**/*',route=>{
      const req=route.request(),url=new URL(req.url())
      if(url.origin!==origin)return route.abort()
      if(!url.pathname.startsWith('/api/'))return route.continue()
      const send=json=>route.fulfill({json})
      if(req.method()==='POST'&&url.pathname==='/api/games/'+game.id){
        const update=req.postDataJSON()
        saves++
        if(update.version!==game.version)issues.push('Unexpected draft version')
        game={...game,...update.draft,version:game.version+1}
        return send({game})
      }
      if(req.method()!=='GET')issues.push('Unexpected write to '+url.pathname)
      if(url.pathname==='/api/session')return send({username:'camera_tester'})
      if(url.pathname.startsWith('/api/studio-chat/'))return send({messages:[],cursor:0})
      if(url.pathname==='/api/preview')return send({enabled:true,unlimited:true,remaining:99})
      if(url.pathname==='/api/games/'+game.id)return send({game})
      return send({})
    })
    const activate=locator=>phone?locator.tap():locator.click()
    const button=name=>page.getByRole('button',{name,exact:true})
    const press=name=>activate(button(name))
    const dialog=page.getByRole('dialog',{name:'Art direction'})
    const open=async()=>{
      await page.goto('/studio/'+game.id+'#preview')
      await press('Art direction')
      await dialog.locator('canvas[data-renderer]').waitFor()
    }
    const pixelID=()=>dialog.locator('canvas').evaluate(canvas=>{
      const pixels=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data
      let id=0
      for(let i=0;i<pixels.length;i+=137)id=(Math.imul(id,31)+pixels[i])>>>0
      return id
    })
    const picture=async name=>{
      await page.screenshot({path:folder+'/'+name+'-'+width+'.png'})
      const overflow=await page.locator('html,dialog[open],.dialog-body,.look-pane,.look-camera,.camera-actions').evaluateAll(nodes=>
        nodes.filter(n=>n.clientWidth&&n.scrollWidth>n.clientWidth+2).map(n=>n.className||n.tagName))
      assert.deepEqual(overflow,[])
    }
    try{
      await open()
      const original=await pixelID()
      const toggle=dialog.locator('.look-camera:not(.light-picker) summary')
      const slider=key=>dialog.getByRole('slider',{name:'Camera '+key})
      assert.equal(await slider('orbit').count(),0)
      await activate(toggle)
      await slider('orbit').fill('45')
      await slider('elevation').fill('10')
      await slider('zoom').fill('150')
      await press('Fit opening')
      assert.notEqual(await slider('zoom').inputValue(),'150')
      await slider('zoom').scrollIntoViewIfNeeded()
      assert.notEqual(await pixelID(),original)
      await picture('opening')
      await press('Compare')
      await button('Show edits').waitFor()
      assert.equal(await pixelID(),original)
      await press('Show edits')
      await press('Reset camera')
      assert.equal(await slider('zoom').inputValue(),'100')
      assert(await button('Preview changes').isDisabled())
      await slider('orbit').fill('-30')
      await press('Grove')
      await press('Reset')
      assert.equal(await slider('orbit').inputValue(),'0')
      assert(await button('Preview changes').isDisabled())
      await slider('orbit').fill('25')
      await slider('elevation').fill('15')
      await press('Fit opening')
      await press('Grove')
      await dialog.getByLabel('Object color').fill('#dd2277')
      assert.equal(saves,0)
      await press('Preview changes')
      if(phone)await page.getByRole('tab',{name:'Chat'}).tap()
      assert.equal(saves,0)
      await press('Apply changes')
      await page.getByText('Changes saved to your private draft.').waitFor()
      assert.equal(saves,1)
      assert.equal(game.version,2)
      assert.equal(compatibilitySource(game.config),compatibilitySource(creativeWorld(cloud)))
      const changed=game.config.creative
      assert.deepEqual(checkProject(changed),[])
      assert.match(changed.scripts[2].source,/jotcade-palette-v1 .*#dd2277/)
      assert.match(changed.scripts[2].source,/backdrop\('grove'\)/)
      assert.doesNotMatch(changed.scripts[2].source,/camera\(-5,8,8,/)
      const reports=runLab({project:changed,summary:true})
      assert.equal(reports.rows.length,3)
      assert(reports.rows.every(r=>r.passed))
      assert(reports.rows.some(r=>r.status==='won'))
      game=make(lighthouse)
      await open()
      await dialog.getByText(/Camera locked/).waitFor()
      assert.equal(await toggle.count(),0)
      await press('Orbit')
      assert(await button('Preview changes').isEnabled())
      assert.equal(saves,1)
      assert.deepEqual(issues,[])
      console.log('Passed camera, compare, fit, palette, private save, win simulation, locked Northlight mapping at',width)
    }catch(error){
      await page.screenshot({path:folder+'/failure-'+width+'.png'})
      console.log(issues)
      throw error
    }finally{await page.close()}
  }
}finally{
  await browser?.close()
  await server.close()
}
