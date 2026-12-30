// Project list, editing links and recovery. Runs without accounts or external services.
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {mkdir,readFile} from 'node:fs/promises'
import react from '@vitejs/plugin-react'
import {chromium} from 'playwright'
import {createServer} from 'vite'

const output='.tmp/library50'
await mkdir(output,{recursive:true})
const server=await createServer({
  configFile:false,envDir:false,plugins:[react()],mode:'staging',logLevel:'error',
  cacheDir:output+'/vite',
  define:{
    'import.meta.env.JOTCADE_VERSION':JSON.stringify('0.0.0-local'),
    'import.meta.env.JOTCADE_BUILT_AT':JSON.stringify('2026-01-01 00:00:00'),
  },
  server:{host:'127.0.0.1',port:0,hmr:false,watch:null},
})
let browser,page
try{
  await server.listen()
  const origin=new URL(server.resolvedUrls.local[0]).origin
  const {demo,worlds}=await server.ssrLoadModule('/src/catalog.ts')
  const {creativeWorld}=await server.ssrLoadModule('/src/creative/project.ts')
  const creative=async name=>creativeWorld(JSON.parse(await readFile('docs/examples/'+name+'.json','utf8')))
  const project=(title,config,age,opts={})=>({
    id:randomUUID(),token:randomUUID(),archivedAt:null,title,config,updated:Date.now()-86400000*age,
    plays:0,version:1,live:null,description:'A test game',prompt:'private fixture',...opts,
  })
  const live={path:'/play/pulse-patrol',version:1,visibility:'public',number:1,compatibility:'abc'}
  const games=[
    project('Pădurea de Gheață',await creative('cloud-circuit'),0,{version:4,plays:271,live}),
    project('Rooftop Rush',demo.config,1,{plays:18}),
    project('Glass Arcade',await creative('arhiva-zorilor'),2,{live:{...live,visibility:'unlisted'},plays:301}),
    project('Pulse Patrol',worlds[0].config,3),
    project('A private archive',worlds[1].config,4,{archivedAt:Date.now()}),
    ...Array.from({length:43},(_,n)=>project('Workshop '+(n+1),worlds[1].config,n+5)),
  ]
  function discarded(title,days){
    return {id:randomUUID(),title,version:1,plays:7,token:randomUUID(),
      trashedAt:Date.now()-(30-days)*86400000,expiresAt:Date.now()+days*86400000}
  }
  const trash=[discarded('Old moon',2),discarded('Solar breeze',12)]
  let whiteList,reads=0,actions=0,issues=[]
  browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']})
  page=await browser.newPage({baseURL:origin,serviceWorkers:'block',viewport:{width:1440,height:900}})
  page.on('pageerror',e=>issues.push(e.message))
  page.setDefaultTimeout(14000)
  await page.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url())
    if(url.origin!==origin)return route.abort()
    if(!url.pathname.startsWith('/api/'))return route.continue()
    const send=(json,status=200)=>route.fulfill({json,status})
    if(url.pathname==='/api/session')return send({username:'project_tester'})
    if(url.pathname==='/api/games/manage'){
      if(req.method()==='GET'){
        if(++reads===1)return send({error:'Fixture list outage'},503)
      }else{
        const body=req.postDataJSON()
        if(JSON.stringify(body)!==JSON.stringify(whiteList)){
          issues.push('Unexpected management write')
          return send({error:'Unexpected write'},400)
        }
        actions++
        whiteList=undefined
        if(actions===1){
          trash[0].token=randomUUID()
          return send({error:'A newer version was saved. Review your selection.'},409)
        }
        const [restored]=trash.splice(0,1)
        games.push(project(restored.title,worlds[0].config,0,{id:restored.id}))
      }
      return send({games,trash})
    }
    // My Games reads the coins of the account with a status request.
    if(req.method()!=='GET'&&!(url.pathname==='/api/creator/plans'&&req.postDataJSON()?.action==='status'))issues.push('Unexpected write to '+url.pathname)
    return send({})
  })
  const btn=(name,scope=page)=>scope.getByRole('button',{name,exact:true})
  const select=(name,value)=>page.getByRole('combobox',{name,exact:true}).selectOption(value)
  const cards=page.locator('article.managed-game')
  const card=id=>page.getByTestId('manage-card-'+id)
  async function shot(name,width){
    await page.setViewportSize({width,height:width>760?900:812})
    await page.evaluate(()=>document.fonts.ready)
    await page.waitForTimeout(250)
    await page.screenshot({path:output+'/'+name+'-'+width+'.png'})
    const over=await page.locator('html,.personal-content,.project-tools,.project-folders,.managed-game,.project-caption,.manage-selection,.dialog-body').evaluateAll(nodes=>
      nodes.filter(n=>n.clientWidth&&n.scrollWidth>n.clientWidth+1).map(n=>n.className||n.tagName))
    assert.deepEqual(over,[],name+' '+width+' layout overflow '+over)
  }
  await page.goto('/my-games')
  await page.getByText('Fixture list outage').waitFor()
  await btn('Refresh games').click()
  const active=games[0].id
  await card(active).waitFor()
  await page.waitForFunction(()=>{
    const visible=[...document.querySelectorAll('.project-open canvas')].slice(0,2)
    return visible.length===2&&visible.every(canvas=>{
      if(!canvas.dataset.renderer)return false
      return canvas.getContext('2d').getImageData(canvas.width/2,canvas.height/2,1,1).data[3]>0
    })
  })
  assert.equal(await cards.count(),47)
  assert.equal(await page.locator('.project-resume a').getAttribute('href'),'/studio/'+active)
  assert.equal(await card(active).locator('.project-preview').getAttribute('href'),'/studio/'+active+'#preview')
  assert.equal(await card(active).locator('.project-pending').innerText(),'New draft · Players see v1')
  for(const width of [1440,1024,768,390,320])await shot('games',width)
  const canvasCount=await page.locator('.project-open canvas').count()
  assert(canvasCount<15,'Unexpectedly mounted offscreen art')
  await cards.last().scrollIntoViewIfNeeded()
  await card(active).locator('canvas').waitFor({state:'detached'})
  await page.locator('.project-resume').scrollIntoViewIfNeeded()
  await card(active).locator('canvas').waitFor({state:'attached'})
  console.log('Mounted canvases at 320 px:',canvasCount,'of 46, offscreen release and re-entry verified.')
  const search=page.getByRole('searchbox',{name:'Search projects'})
  await search.fill('gheata PADUREA')
  assert.equal(await cards.count(),1)
  await select('Game format','2d')
  await page.getByRole('heading',{name:'No matching games'}).waitFor()
  assert(await btn('Select').isDisabled())
  await btn('Clear filters').click()
  await select('Game format','creative')
  await select('Visibility','pending')
  assert.equal(await cards.count(),1)
  await btn('Select').click()
  await btn('Select all').click()
  assert.equal(await page.getByRole('checkbox',{checked:true}).count(),1)
  await shot('selected',320)
  await page.keyboard.press('Escape')
  await btn('Clear filters').click()
  await select('Sort projects','plays')
  assert.equal(await cards.first().getAttribute('data-game-id'),games[2].id)
  await page.getByTestId('games-trash').click()
  await select('Sort projects','expiring')
  const removed=trash[0].id
  assert.equal(await cards.first().getAttribute('data-game-id'),removed)
  await shot('trash',320)
  await shot('trash',1280)
  const dialog=page.getByRole('dialog')
  const begin=()=>btn('Restore Old moon').click()
  await begin()
  await btn('Cancel',dialog).click()
  assert.equal(actions,0)
  await btn('Actions for Old moon').click()
  await page.getByRole('menuitem',{name:'Delete permanently'}).click()
  assert(await btn('Delete permanently',dialog).isDisabled())
  await btn('Cancel',dialog).click()
  const restore=async()=>{
    await begin()
    whiteList={action:'restore',targets:[{id:removed,token:trash[0].token}]}
    await btn('Restore',dialog).click()
    await dialog.waitFor({state:'hidden'})
  }
  await restore()
  await page.getByText('A newer version was saved. Review your selection.').waitFor()
  await btn('Restore Old moon').waitFor()
  assert.equal(actions,1)
  assert.equal(reads,3)
  await restore()
  await btn('View My Games').click()
  await card(removed).waitFor()
  assert.equal(await card(removed).locator('[data-visibility]').getAttribute('data-visibility'),'draft')
  assert.equal(actions,2)
  assert.equal(whiteList,undefined)
  assert.deepEqual(issues,[])
  console.log('My Games passed across 5 widths. A list outage, 50 projects, 2D and 3D previews, Romanian search, pending releases, filtered selection, deletion safeguards and conflict recovery.')
}catch(e){
  if(page)await page.screenshot({path:output+'/failure.png'}).catch(()=>{})
  throw e
}finally{
  await browser?.close()
  await server.close()
}
