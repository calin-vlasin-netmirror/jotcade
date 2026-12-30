// Miniflare by default. --staging exercises only a new temporary creator
// and its private drafts. Publication and anonymous play are local only.
import assert from 'node:assert/strict'
import {createHash, randomUUID} from 'node:crypto'
import {existsSync, readFileSync} from 'node:fs'
import {Miniflare, Response, convertV4MiniflareOptions} from 'miniflare'

const live=process.argv.includes('--staging')
const creator={username:'manage_'+randomUUID().slice(0,8),password:randomUUID()}
const login=live?JSON.parse(readFileSync('.dev.vars.staging-login.txt','utf8')):{username:'local',password:randomUUID()}
const draft={
  title:'Lantern Trail',description:'Bring the lanterns home.',prompt:'A private test prompt.',
  config:{player:'fox',scene:'rooftops',lighting:'sunset',jumpCount:1,speed:'normal',obstacles:'normal',
    collectible:'coin',pointsPerItem:10,durationSeconds:60,seed:42},
}
const renamed='Lantern Trail at Dusk',duplicate='Lantern Trail Encore'
const manage='/api/games/manage'
let origin='https://staging.jotcade.com',local,browser,ctx,page,guest,registered=false
let phase='startup',expected,errors=0

async function boot(){
  const options=workers=>convertV4MiniflareOptions({host:'127.0.0.1',port:0,https:true,cf:false,workers})
  const common={modules:true,compatibilityDate:'2026-03-01'}
  local=new Miniflare(options([{...common,name:'site',script:'export default {fetch(){return Response.error()}}'}]))
  origin=(await local.ready).origin
  assert.match(origin,/^https:\/\/127\.0\.0\.1:\d+$/)
  await local.setOptions(options([{
    ...common,name:'site',compatibilityFlags:['nodejs_compat'],
    script:readFileSync('.tmp/worker/site.js','utf8').replaceAll('https://staging.jotcade.com',origin),
    bindings:{STAGING_TEST_MODE:'open',STAGING_LOGIN:JSON.stringify({
      digest:createHash('sha256').update(login.username+':'+login.password).digest('hex'),expiresAt:Date.now()+300000,
    })},
    assets:{directory:'dist-staging',binding:'ASSETS',run_worker_first:true,
      routerConfig:{has_user_worker:true,invoke_user_worker_ahead_of_assets:true},assetConfig:{html_handling:'none'}},
    durableObjects:{STUDIO:{className:'StudioStore',useSQLite:true,unsafeUniqueKey:'manage'}},
    serviceBindings:{GENERATOR:()=>{errors++;return new Response(null,{status:403})}},
    outboundService:()=>{errors++;return new Response(null,{status:403})},
  }]))
  await local.ready
}
async function api(path,data,context=ctx,status=200){
  const res=await context.request.fetch(path,{method:data?'POST':'GET',headers:{Origin:origin},
    data,maxRetries:0,maxRedirects:0})
  assert.equal(res.status(),status,'HTTP '+res.status()+' for '+path)
  if(status===200)return res.json()
}

const card=id=>page.getByTestId('manage-card-'+id)
const button=(name,root=page)=>root.getByRole('button',{name,exact:true})
const dialog=()=>page.getByRole('dialog')
const tab=name=>page.getByTestId('games-'+name)
const interact=locator=>page.viewportSize().width<600?locator.tap():locator.click()
const ordered=ids=>[...ids].sort().join(',')

async function openLibrary(mobile=false){
  const context=mobile?await browser.newContext({
    baseURL:origin,ignoreHTTPSErrors:!live,serviceWorkers:'block',httpCredentials:{...login,origin,send:'always'},
    storageState:await ctx.storageState(),viewport:{width:360,height:780},isMobile:true,hasTouch:true,
  }):ctx
  page=await context.newPage()
  page.setDefaultTimeout(16000)
  page.on('pageerror',err=>{errors++;console.error('Page error',err.name,live?'':err.message)})
  // No generation, publication or account edits may come from the UI.
  // Each allowed mutation is single-use and tied to this test's exact IDs.
  await page.route('**/*',route=>{
    const req=route.request(),url=new URL(req.url())
    if(url.origin===origin && req.method()==='GET')return route.continue()
    // The coins in the header are read with a POST. It changes nothing.
    if(req.method()==='POST' && req.url()===origin+'/api/creator/plans' && req.postDataJSON()?.action==='status')return route.continue()
    if(expected && req.url()===origin+manage && req.method()==='POST'){
      const body=req.postDataJSON()
      if(body.action===expected.action && Array.isArray(body.targets) &&
         ordered(body.targets.map(t=>t.id))===expected.targets &&
         (body.action!=='delete'||body.confirm==='DELETE')){
        expected=undefined
        return route.continue()
      }
    }
    errors++
    return route.abort()
  })
  await page.goto('/my-games')
  await tab('active').waitFor()
}

async function snapshot(name){
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Library overflows viewport')
  await page.screenshot({path:'.tmp/manage-'+(live?'live-':'')+name+'.png'})
}
async function menuItem(id,name){
  await interact(card(id).getByTestId('game-menu'))
  const action=page.getByRole('menuitem',{name,exact:true})
  await action.waitFor()
  const box=await action.boundingBox()
  assert(box && box.x>=-1 && box.x+box.width<=page.viewportSize().width+1,'Menu overflows viewport')
  return action
}
async function openDialog(id,name){
  await interact(await menuItem(id,name))
  await dialog().waitFor()
}
async function commit(action,ids,control){
  expected={action,targets:ordered(ids)}
  const [response]=await Promise.all([
    page.waitForResponse(r=>r.url()===origin+manage && r.request().method()==='POST'),
    interact(control),
  ])
  assert.equal(expected,undefined)
  assert.equal(response.status(),200,action+' failed with HTTP '+response.status())
  const collection=await response.json()
  await dialog().waitFor({state:'hidden'})
  return collection
}
const submit=(action,ids,label)=>commit(action,ids,button(label,dialog()))
async function guestGame(path,status=200){
  const result=await api('/api'+path,undefined,guest,status)
  if(result)assert(!('prompt' in result.game))
  return result?.game
}

async function verify(){
  if(!live)await boot()
  if(!process.env.PLAYWRIGHT_BROWSERS_PATH && existsSync('node_modules/playwright-core/.local-browsers'))process.env.PLAYWRIGHT_BROWSERS_PATH='0'
  const {chromium}=await import('playwright')
  browser=await chromium.launch()
  ctx=await browser.newContext({baseURL:origin,ignoreHTTPSErrors:!live,serviceWorkers:'block',
    httpCredentials:{...login,origin,send:'always'},viewport:{width:1366,height:900}})
  phase='temporary creator'
  await api('/api/signup',creator)
  registered=true
  assert.equal((await api('/api/session')).username,creator.username)
  const empty=await api(manage)
  assert.equal(empty.games.length+empty.trash.length,0)
  const {game}=await api('/api/games',{draft})
  const id=game.id,path='/api/games/'+id
  let link
  if(!live){
    guest=await browser.newContext({baseURL:origin,ignoreHTTPSErrors:true})
    link=(await api(path+'/publish',{version:1,visibility:'unlisted',expectedRelease:null})).game.live.path
    assert.equal((await guestGame(link)).title,draft.title)
  }
  phase='desktop rename'
  await openLibrary()
  await openDialog(id,'Rename')
  const field=()=>dialog().getByRole('textbox',{name:'Game title'})
  assert.equal(await field().inputValue(),draft.title)
  await field().fill(renamed)
  const renamedGame=(await submit('rename',[id],'Rename')).games.find(g=>g.id===id)
  assert.equal(renamedGame.title,renamed)
  assert.equal(renamedGame.version,2)
  await card(id).getByText(renamed,{exact:true}).waitFor()
  if(link)assert.equal((await guestGame(link)).title,draft.title)

  phase='duplicate as a separate private draft'
  await openDialog(id,'Duplicate')
  await field().fill(duplicate)
  const copies=await submit('duplicate',[id],'Duplicate')
  assert.equal(copies.games.length,2)
  const copy=copies.games.find(g=>g.id!==id)
  assert.equal(copy.title,duplicate)
  assert.equal(copy.live,null)
  assert.equal(copy.version,1)
  assert.equal(copy.plays,0)
  assert.deepEqual(copy.config,draft.config)
  await card(copy.id).waitFor()
  await snapshot('desktop')

  phase='archive without withdrawing the live release'
  const archived=await commit('archive',[id],await menuItem(id,'Archive'))
  assert(archived.games.find(g=>g.id===id).archivedAt>0)
  await interact(tab('active'))
  await card(id).waitFor({state:'hidden'})
  await interact(tab('archived'))
  await card(id).waitFor()
  if(link)assert.equal((await guestGame(link)).title,draft.title)
  await commit('unarchive',[id],await menuItem(id,'Unarchive'))
  await interact(tab('active'))
  await card(id).waitFor()
  await card(copy.id).waitFor()

  phase='select all and move both into Trash'
  await interact(button('Select'))
  await interact(button('Select all'))
  await interact(button('Move to Trash'))
  await dialog().waitFor()
  await snapshot('multi')
  const trashed=await submit('trash',[id,copy.id],'Move to Trash')
  assert.equal(trashed.games.length,0)
  assert.equal(trashed.trash.length,2)
  for(const entry of trashed.trash){
    assert.equal(entry.expiresAt-entry.trashedAt,30*86400000)
    assert(!('config' in entry) && !('prompt' in entry))
  }
  if(link)await guestGame(link,404)
  await page.close()

  phase='restore as private on a phone'
  await openLibrary(true)
  await interact(tab('trash'))
  await card(id).waitFor()
  await card(copy.id).waitFor()
  await snapshot('trash-phone')
  await openDialog(id,'Restore')
  const restored=await submit('restore',[id],'Restore')
  assert.equal(restored.games.length,1)
  assert.equal(restored.games[0].id,id)
  assert.equal(restored.games[0].live,null)
  assert.equal(restored.games[0].title,renamed)
  assert.deepEqual(restored.games[0].config,draft.config)
  const {versions}=await api(path+'/history')
  assert(versions.some(v=>v.version===1 && v.title===draft.title))
  assert(versions.some(v=>v.version===2 && v.title===renamed))
  if(link){
    await guestGame(link,404)
    const published=await api(path+'/publish',{version:restored.games[0].version,visibility:'unlisted',expectedRelease:null})
    assert.equal((await guestGame(published.game.live.path)).title,renamed)
  }

  phase='cancel permanent deletion'
  await interact(tab('trash'))
  await openDialog(copy.id,'Delete permanently')
  const confirm=()=>button('Delete permanently',dialog())
  assert(await confirm().isDisabled())
  await dialog().getByRole('textbox').fill('delete')
  assert(await confirm().isDisabled())
  await snapshot('delete-phone')
  await interact(button('Cancel',dialog()))
  await dialog().waitFor({state:'hidden'})
  assert.equal((await api(manage)).trash[0].id,copy.id)

  phase='permanent deletion and fresh reload'
  await openDialog(copy.id,'Delete permanently')
  await dialog().getByRole('textbox').fill('DELETE')
  const removed=await submit('delete',[copy.id],'Delete permanently')
  assert.equal(removed.trash.length,0)
  await api('/api/games/'+copy.id,undefined,ctx,404)
  await page.reload()
  await interact(tab('active'))
  await card(id).waitFor()
  await snapshot('active-phone')
  const final=await api(manage)
  assert.deepEqual(final.games.map(g=>g.id),[id])
  assert.equal(final.trash.length,0)
  assert.equal(errors,0)
  console.log('Passed My Games. Rename, duplicate, archive, bulk trash, private restore, cancel and permanent delete.',
    live?'Private staging fixtures only.':'Unlisted access verified with a guest.')
}

try{
  await verify()
}catch(error){
  process.exitCode=1
  console.error('Failure during',phase,error.name,error.stack?.match(/manage-games.mjs:(\d+)/)?.[1],live?'':error.message)
  if(page && !page.isClosed())await page.screenshot({path:'.tmp/manage-failed.png'}).catch(()=>{})
}finally{
  try{
    if(registered){
      await api('/api/account/delete',{password:creator.password})
      console.log('Temporary creator removed.')
    }
  }finally{await browser?.close();await local?.dispose()}
}
