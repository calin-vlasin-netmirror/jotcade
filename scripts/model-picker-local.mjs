// PLAYWRIGHT_BROWSERS_PATH=0 node scripts/model-picker-local.mjs
// Swaps models of a 3D game in Studio. Only the loopback server and an
// in-memory draft receive requests.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {randomUUID} from 'node:crypto'
import {mkdir} from 'node:fs/promises'
import react from '@vitejs/plugin-react'
import {chromium} from 'playwright'
import {createServer} from 'vite'

const people=Object.values(JSON.parse(readFileSync('src/models3d/list.json','utf8'))).filter(model=>model.group==='people').length

const server=await createServer({
  configFile:false,envDir:false,plugins:[react({jsxImportSource:'/src/i18n'})],cacheDir:'.tmp/model-picker-vite',
  mode:'staging',logLevel:'error',
  define:{'import.meta.env.JOTCADE_VERSION':JSON.stringify('0.0.0-local'),'import.meta.env.JOTCADE_BUILT_AT':JSON.stringify('2026-01-01 00:00:00')},
  server:{host:'127.0.0.1',port:0,hmr:false,watch:null},
})
let browser
try{
  await server.listen()
  const origin=new URL(server.resolvedUrls.local[0]).origin
  const {creativeWorld,checkProject}=await server.ssrLoadModule('/src/creative/project.ts')
  const {compatibilitySource}=await server.ssrLoadModule('/src/catalog.ts')
  const {mendAction}=await server.ssrLoadModule('/server/director/waveAction.ts')
  const {waveSamples}=await server.ssrLoadModule('/server/director/waveSamples.ts')
  const {buildAction,readAction}=await server.ssrLoadModule('/src/bases/action/index.ts')
  const {usedModels}=await server.ssrLoadModule('/src/creative/free/usedModels.ts')
  const {title,answer}=waveSamples[0]
  const foes=['skeleton','skeletonwarrior','skeletonmage']
  const arena=buildAction(mendAction({...answer,camera:'arena3d',hero:{...answer.hero,figure:'knight'},foes:answer.foes.map((foe,k)=>({...foe,figure:foes[k%3]})),
    look:{...answer.look,decor:['spruce','boulder','house']}},title,'3d'))
  assert.deepEqual(checkProject(arena),[])
  const folder='local-report/model-picker'
  await mkdir(folder,{recursive:true})
  browser=await chromium.launch({args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']})
  for(const {width,language,search,first,chosen,close,reset} of [
    {width:1366,language:'en',search:'mage',first:'Mage',chosen:'Knight',close:'Preview changes',reset:'Original'},
    {width:390,language:'ro',search:'arcaș',first:/^Trăgător$/,chosen:'Cavaler',close:null,reset:'Original'}]){
    const phone=width<600
    const page=await browser.newPage({baseURL:origin,serviceWorkers:'block',hasTouch:phone,viewport:{width,height:phone?800:900}}),issues=[],files=new Set()
    await page.addInitScript(l=>localStorage.setItem('jotcade.language',l),language)
    page.on('pageerror',e=>issues.push(e.message))
    page.setDefaultTimeout(20000)
    let game={config:creativeWorld(arena),id:randomUUID(),title:arena.title,description:arena.objective,prompt:'',live:null,version:1,updated:Date.now(),plays:0},saves=0
    await page.route('**/*',route=>{
      const req=route.request(),url=new URL(req.url())
      if(url.origin!==origin)return route.abort()
      if(url.pathname.startsWith('/models/'))files.add(url.pathname.split('/').pop().split('-')[0])
      if(!url.pathname.startsWith('/api/'))return route.continue()
      const send=json=>route.fulfill({json})
      if(req.method()==='POST'&&url.pathname==='/api/games/'+game.id){
        saves++
        game={...game,...req.postDataJSON().draft,version:game.version+1}
        return send({game})
      }
      if(url.pathname==='/api/session')return send({username:'model_tester'})
      if(url.pathname.startsWith('/api/studio-chat/'))return send({messages:[],cursor:0})
      if(url.pathname==='/api/preview')return send({enabled:true,unlimited:true,remaining:99})
      if(url.pathname==='/api/games/'+game.id)return send({game})
      return send({})
    })
    const go=locator=>phone?locator.tap():locator.click()
    await page.goto('/studio/'+game.id+'#preview')
    await go(page.locator('.look-open'))
    const dialog=page.locator('dialog[open]')
    await dialog.locator('canvas[data-renderer]').waitFor()
    const cast=dialog.locator('.model-cast button')
    assert(await cast.count()>=6,'the cast is listed')
    const picture=async name=>{
      await page.waitForTimeout(700)
      await page.screenshot({path:folder+'/'+name+'-'+width+'.png'})
      const wide=await page.locator('html,dialog[open],.dialog-body,.look-pane,.model-shelf,.model-cast').evaluateAll(nodes=>nodes.filter(n=>n.clientWidth&&n.scrollWidth>n.clientWidth+2).map(n=>n.className||n.tagName))
      assert.deepEqual(wide,[])
    }
    await go(cast.filter({hasText:chosen}).first())
    const grid=dialog.locator('.model-grid button')
    assert.equal(await grid.count(),people)
    assert(await grid.evaluateAll(nodes=>nodes.every(n=>n.lastElementChild.getBoundingClientRect().bottom<=n.getBoundingClientRect().bottom+1)),'every model shows its name')
    await dialog.locator('.model-shelf').scrollIntoViewIfNeeded()
    await picture('people')
    await dialog.locator('input[type=search]').fill(phone?'tragator':search)
    await go(grid.filter({hasText:first}).first())
    assert.match(await cast.filter({has:page.locator('.lucide-arrow-right')}).innerText(),phone?/Trăgător/:/Mage/)
    await go(dialog.locator('.model-search button'))
    assert.equal(await cast.locator('.lucide-arrow-right').count(),0)
    await go(grid.filter({hasText:first}).first())
    await dialog.locator('input[type=search]').fill('zzz')
    assert.equal(await grid.count(),0)
    await picture('swapped')
    await go(dialog.locator('footer .primary'))
    assert.equal(saves,0)
    if(!phone){
      await go(page.getByRole('button',{name:'Apply changes',exact:true}))
      await page.getByText('Changes saved to your private draft.').waitFor()
      const changed=game.config.creative
      assert.deepEqual(checkProject(changed),[])
      assert.match(changed.scripts[2].source,/jotcade-models-v1 knight:mage/)
      assert(usedModels(changed).includes('mage')&&!usedModels(changed).includes('knight'))
      assert(readAction(changed),'the quick settings still understand the game')
      assert.equal(compatibilitySource(game.config),compatibilitySource(creativeWorld(arena)),'earlier results stay valid')
      assert(files.has('mage'))
    }
    assert.deepEqual(issues,[])
    await page.close()
    console.log(width+' px, '+language+': models swapped, '+files.size+' model files loaded')
  }
}finally{await browser?.close();await server.close()}
