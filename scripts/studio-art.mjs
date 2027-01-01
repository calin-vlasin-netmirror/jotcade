// Test both Workers through the browser. Staging only creates one private draft and
// requires --generate to spend on a single image. Never publish anything there.
import assert from 'node:assert/strict'
import {openStudioTool} from './studio-controls.mjs'
import {randomUUID} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {chromium} from 'playwright'
import sharp from 'sharp'
import {Response} from 'miniflare'
import {creativeLocal} from './creative-local.mjs'

const staging=process.argv.includes('--staging'), r2=process.argv.includes('--r2')
const generate=!staging || process.argv.includes('--generate')
const creator={username:'art_'+randomUUID().slice(0,8),password:randomUUID()}
const draft={title:'Lantern Trail',description:'Bring the lanterns home.',prompt:'Private draft.',
  config:{player:'fox',scene:'rooftops',lighting:'sunset',jumpCount:1,speed:'normal',obstacles:'normal',
    collectible:'coin',pointsPerItem:10,durationSeconds:60,seed:42}}
const concept='A small original teal fox explorer in a saffron cape and boots, big expressive ears and a star clasp. Side-view platform game.'
let fixture, calls=0, mode='valid', phase='setup', registered=false, sent=0
const issues=[]
function provider(body) {
  calls++
  assert.equal(body.model,'gpt-image-2.6-flare')
  assert.equal(body.n,1)
  assert.equal(body.size,'1024x1024')
  assert.equal(body.output_format,'webp')
  assert.equal(body.background,'transparent')
  assert(body.prompt.includes(concept) && !body.prompt.includes(creator.username))
  if (mode==='decline') return Response.json({error:{message:'private provider details'}},{status:400})
  return Response.json({usage:{input_tokens:300,output_tokens:1200},data:[{b64_json:mode==='valid'?fixture:'PGh0bWw+'}]})
}
const {origin,login,local}=staging ? {origin:'https://staging.jotcade.com',
  login:JSON.parse(readFileSync('.dev.vars.staging-login.txt','utf8'))} : await creativeLocal(provider,issues,{images:true,r2})
const browser=await chromium.launch()
const options={baseURL:origin,ignoreHTTPSErrors:!staging,serviceWorkers:'block'}
const studio={...options,httpCredentials:{...login,origin,send:'always'}}
const ctx=await browser.newContext({...studio,viewport:{width:1440,height:950}})
const guest=await browser.newContext(options)
const page=await ctx.newPage()
page.setDefaultTimeout(18000)
page.on('pageerror',err=>issues.push(err.name))
const el=id=>page.getByTestId('art-'+id)
const hero=()=>page.locator('[data-art-slot="hero"]').click()
const button=name=>page.getByRole('button',{name,exact:true})
let path,requestId
await page.route('**/*',route=>{
  const req=route.request(), url=new URL(req.url())
  if(url.origin!==origin) return route.abort()
  if(req.method()==='POST') {
    if(url.pathname==='/api/artwork' && generate && !sent && req.postDataJSON().prompt===concept) {
      sent++
      requestId=req.headers()['idempotency-key']
      return route.continue()
    }
    if(url.pathname!==path) {
      issues.push('Unexpected write to '+url.pathname)
      return route.abort()
    }
  }
  return route.continue()
})
async function api(url,data,context=ctx,status=200,id) {
  const res=await context.request.fetch(url,{method:data?'POST':'GET',data,maxRetries:0,maxRedirects:0,
    headers:{Origin:origin,...(id?{'Idempotency-Key':id}:{})}})
  assert.equal(res.status(),status,'HTTP '+res.status()+' for '+url+' in '+phase)
  return res.json()
}
async function image(id,status,context=guest) {
  const res=await context.request.get('/api/artwork/'+id,{maxRedirects:0})
  assert.equal(res.status(),status)
  if(status===200) {
    assert.equal(res.headers()['content-type'],'image/webp')
    assert.equal(res.headers()['cache-control'],'private, no-cache')
    assert.equal(res.headers()['cross-origin-resource-policy'],'same-origin')
    if(!staging){
      // The picture that was stored, with the mark for pictures made with AI.
      const body=await res.body(),pixels=data=>sharp(data).ensureAlpha().raw().toBuffer()
      assert(body.includes('trainedAlgorithmicMedia'))
      assert((await pixels(body)).equals(await pixels(Buffer.from(fixture,'base64'))))
    }
  }
}
async function run() {
  phase='signup'
  await api('/api/signup',creator)
  registered=true
  const initial=(await api('/api/games',{draft})).game
  path='/api/games/'+initial.id
  phase='open'
  await page.goto('/studio/'+initial.id)
  await openStudioTool(page,el('open'))
  await hero()
  assert.equal((await api('/api/artwork')).assets.length,0)
  await el('style').selectOption({label:'Storybook'})
  await el('prompt').fill(concept)
  if(!generate) {
    assert(await el('generate').isEnabled())
    return
  }
  phase='generate'
  if(!staging) {
    // Synthetic WebP only, no network. Exercise chunk assembly with a noisy sheet.
    fixture=await page.evaluate(()=>{
      const canvas=document.createElement('canvas')
      canvas.width=canvas.height=1024
      const c=canvas.getContext('2d')
      const data=c.createImageData(1024,1024)
      let rng=317
      for(let i=0;i<data.data.length;i+=4){
        rng=(Math.imul(rng,1664525)+1013904223)>>>0
        data.data.set([rng&255,rng>>>8&255,rng>>>16&255,255],i)
      }
      c.putImageData(data,0,0)
      return canvas.toDataURL('image/webp',0.96).split(',')[1]
    })
    assert(Buffer.from(fixture,'base64').length>524288)
  }
  const [response]=await Promise.all([
    page.waitForResponse(r=>r.url()===origin+'/api/artwork' && r.request().method()==='POST',{timeout:160000}),
    el('generate').click(),
  ])
  const receipt=await response.json()
  assert.equal(response.status(),200,'Image endpoint '+response.status()+' '+(receipt.error||''))
  assert.equal(sent,1)
  if(!staging) assert.equal(receipt.costMicros,37500)
  console.log('Image request completed, USD micros:',receipt.costMicros??'usage under review')
  const asset=receipt.asset
  assert.equal(asset.prompt,concept)
  assert.equal(asset.slot,'hero')
  assert.notEqual(asset.id,requestId)
  await el('preview').evaluate(img=>img.decode())
  if (staging) {
    const coverage=await el('preview').evaluate(img=>{
      const canvas=document.createElement('canvas')
      canvas.width=canvas.height=256
      const c=canvas.getContext('2d')
      c.drawImage(img,0,0,256,256)
      return [[0,0],[128,0],[0,128],[128,128]].map(([x,y])=>{
        const pixels=c.getImageData(x,y,128,128).data
        let opaque=0
        for(let i=3;i<pixels.length;i+=4) if(pixels[i]>30) opaque++
        return Math.round(opaque/16384*100)
      })
    })
    console.log('Hero coverage per pose (%)',coverage)
  }
  await button('Jump').click()
  assert.match(await el('preview').getAttribute('alt'),/Jump/)
  await page.screenshot({path:'.tmp/art-studio-'+(staging?'staging':r2?'r2':'sqlite')+'.png'})
  phase='apply'
  await el('try').click()
  assert.equal((await api(path)).game.version,1)
  await image(asset.id,404)
  await image(asset.id,200,ctx)
  const [save]=await Promise.all([page.waitForResponse(r=>r.url()===origin+path&&r.request().method()==='POST'),
    button('Apply changes').click()])
  assert.equal(save.status(),200)
  const saved=(await api(path)).game
  assert.deepEqual(saved.artwork,{hero:asset.id})
  assert.equal(saved.version,2)
  assert.deepEqual(saved.config,draft.config)
  await button('Play preview').click()
  await page.getByTestId('game').waitFor()
  await page.waitForFunction(()=>!!document.querySelector('[data-testid=game] canvas,canvas[data-testid=game]'))
  // Embedded Runner starts automatically when its scene and custom textures are ready.
  await button('Pause').waitFor({state:'visible'})
  await page.locator('[data-testid="game"]:not(.hidden) canvas').waitFor({state:'visible'})
  await page.screenshot({path:'.tmp/art-player-'+(staging?'staging':'local')+'.png'})
  await button('Stop preview').click()
  await page.reload()
  await openStudioTool(page,el('open'))
  await hero()
  await el('preview').evaluate(img=>img.decode())
  assert.equal((await api('/api/artwork')).assets.length,1)
  await page.setViewportSize({width:375,height:780})
  await el('remove').click()
  await el('library').locator('[data-art-id="'+asset.id+'"]').click()
  await el('preview').evaluate(img=>img.decode())
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
  await page.screenshot({path:'.tmp/art-studio-phone-'+(staging?'staging':'local')+'.png'})
  assert.equal(sent,1)
  if(staging) return
  phase='privacy'
  const other=await browser.newContext(studio)
  const input={slot:'hero',prompt:concept,style:'Storybook'}
  await api('/api/artwork',input,other,401,randomUUID())
  await api('/api/signup',{username:'second_artist',password:randomUUID()},other)
  assert.equal((await api('/api/artwork',undefined,other)).assets.length,0)
  await image(asset.id,404,other)
  await api('/api/games',{draft:saved},other,400)
  await api('/api/games',{draft:{...draft,artwork:{pickup:asset.id}}},ctx,400)
  const second=(await api('/api/games',{draft:{...draft,artwork:saved.artwork}})).game
  assert.deepEqual(second.artwork,saved.artwork)
  await api('/api/artwork',input,ctx,409,requestId)
  await api('/api/artwork',{...input,slot:'script'},ctx,400,randomUUID())
  assert.equal(calls,1)
  phase='release'
  const first=(await api(path+'/publish',{version:2,visibility:'unlisted',expectedRelease:null})).game.live
  await image(asset.id,200)
  const released=await api('/api'+first.path,undefined,guest)
  assert(!JSON.stringify(released).includes(concept))
  assert(JSON.stringify(released).includes(asset.id))
  await api('/api/games',{draft:saved},other,400)
  await api(path,{version:2,draft:{...draft,artwork:{}}})
  await image(asset.id,200)
  const next=(await api(path+'/publish',{version:3,visibility:'unlisted',expectedRelease:first.number})).game.live
  assert.equal(next.compatibility,first.compatibility)
  await image(asset.id,404)
  const reverted=(await api(path+'/rollback',{version:3,number:first.number,expectedRelease:next.number})).game.live
  await image(asset.id,200)
  await api(path+'/unpublish',{version:3,expectedRelease:reverted.number})
  await image(asset.id,404)
  phase='failures'
  mode='decline'
  const decline=await api('/api/artwork',input,ctx,502,randomUUID())
  assert(!JSON.stringify(decline).includes('private provider details'))
  mode='bad bytes'
  await api('/api/artwork',input,ctx,502,randomUUID())
  assert.equal((await api('/api/artwork')).assets.length,1)
  assert.equal(calls,3)
  await api('/api/account/delete',{password:creator.password})
  registered=false
  await api('/api/signup',creator)
  registered=true
  assert.equal((await api('/api/artwork')).assets.length,0)
  await image(asset.id,404,ctx)
}
try {
  await run()
  assert.deepEqual(issues,[])
  console.log('Art Studio OK',staging?'staging private':r2?'local R2':'local SQLite',generate?'generation, preview, apply and reuse':'UI only')
} catch(error) {
  console.error('Art test failed in',phase,staging?'':issues)
  throw error
} finally {
  try {
    if(registered) {
      await api('/api/account/delete',{password:creator.password})
      console.log('Disposable creator removed.')
    }
  } finally {
    await browser.close()
    await local?.dispose()
  }
}
