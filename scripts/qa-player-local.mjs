import assert from 'node:assert/strict'
import {existsSync} from 'node:fs'
import {mkdir,readFile,writeFile} from 'node:fs/promises'
import {resolve} from 'node:path'
import {build} from 'esbuild'

if(!process.env.PLAYWRIGHT_BROWSERS_PATH&&existsSync('node_modules/playwright-core/.local-browsers')){
  process.env.PLAYWRIGHT_BROWSERS_PATH='0'
}
const {chromium}=await import('playwright')
const {outputFiles}=await build({
  stdin:{contents:`
    import {baseConfig} from './src/game/engine'
    import {arenaWorld} from './src/arena/project'
    import {defaultArena} from './src/arena/spec'
    import {frostSpec} from './src/arena/frostveil/spec'
    import {mazeAdventure} from './src/game3d/adventure'
    import {pearlbound} from './src/creative/free/pearlbound'
    import {lighthouse} from './src/creative/free/lighthouse'
    import {creativeWorld} from './src/creative/world'
    export {playInBrowser} from './server/vision/browser'
    export {validDirectionEvidence} from './server/vision/validation'
    export {directionEdit} from './server/staging/directionEdit'
    export {creativeWorld}
    export {verifyVisualProof} from './server/director/visualProof'
    export const fixtures={runner:baseConfig,fps:mazeAdventure(),
      // A roster that was painted comes with its texts and without its pictures.
      moba:arenaWorld({...defaultArena(),cast:{flint:{title:'The Kiln Keeper',story:'He held the bridge alone for one night.'}}}),
      frostveil:arenaWorld(frostSpec,'Frostveil'),
      creative2d:creativeWorld(pearlbound),creative3d:creativeWorld(lighthouse)}
  `,resolveDir:process.cwd()},
  bundle:true,write:false,platform:'node',format:'esm',target:'node22',external:['@cloudflare/puppeteer'],
})
const {fixtures,playInBrowser,verifyVisualProof,validDirectionEvidence,directionEdit,creativeWorld}=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].contents).toString('base64'))
const viewport={width:960,height:720}
const origin='https://game.invalid'
const dir='local-report/qa-player'
const integration=process.argv.includes('--integration')
const direction=process.argv.indexOf('--direction')
if(direction>=0)assert(integration&&process.argv[direction+1],'Use --integration --direction <export.jotcade.json>')
const browser=await chromium.launch({
  channel:process.env.JOTCADE_BROWSER||(!existsSync(chromium.executablePath())&&process.platform==='win32'?'chrome':undefined),
  args:['--enable-unsafe-swiftshader','--use-angle=swiftshader',...(integration?['--enable-automation','--remote-debugging-address=127.0.0.1','--remote-debugging-port=0']:[])],
})
const results=[]
const keys={runner:['ArrowUp'],fps:['KeyW','KeyF'],moba:['KeyA'],frostveil:['KeyA'],creative2d:['ArrowRight','Space'],creative3d:['ArrowRight','Space']}

// Connect the Cloudflare Puppeteer client to this throwaway Chromium process.
// The real Worker code handles validation, CSP, request interception and screenshots.
async function integrationChecks(){
  const {Puppeteer}=await import('@cloudflare/puppeteer')
  const {arguments:flags}=await (await browser.newBrowserCDPSession()).send('Browser.getBrowserCommandLine')
  const profile=flags.find(flag=>flag.startsWith('--user-data-dir=')).slice('--user-data-dir='.length)
  const [port,endpoint]=(await readFile(resolve(profile,'DevToolsActivePort'),'utf8')).trim().split(/\r?\n/)
  assert(/^\d+$/.test(port)&&endpoint.startsWith('/devtools/browser/'))
  const client=await new Puppeteer({isPuppeteerCore:true}).connect({browserWSEndpoint:'ws://127.0.0.1:'+port+endpoint})
  const types={js:'text/javascript',html:'text/html',css:'text/css',woff2:'font/woff2',svg:'image/svg+xml',
    png:'image/png',webp:'image/webp',jpg:'image/jpeg',wav:'audio/wav',avif:'image/avif'}
  const assets={async fetch(request){
    const url=new URL(request.url)
    assert.equal(url.origin,origin)
    const file=resolve(process.env.JOTCADE_QA_DIR||'dist-qa',url.pathname.slice(1))
    if(!existsSync(file))return new Response(null,{status:404})
    return new Response(await readFile(file),{headers:{'content-type':types[file.split('.').at(-1)]??'application/octet-stream'}})
  }}
  try{
    // Explicit local regression. Only parse the exported game as data.
    // Send real keys through the browser to the old and corrected players.
    if(direction>=0){
      const prior=JSON.parse(await readFile(process.argv[direction+1],'utf8'))
      const prompt='Ai inversat săgețile. Corectează-le.'
      const base=creativeWorld(prior)
      const patch=directionEdit(base,prompt,[])
      assert(patch,'Could not reproduce the original reversed movement.')
      const {config:next,responseProbe}=patch.candidate
      assert(responseProbe,'Missing visual response check')
      for(const [version,config] of [['before',base],['after',next]]){
        const page=await client.newPage()
        try{
          const game={title:prior.title,description:prior.objective,config}
          const {images,browser:proof,browserMs}=await playInBrowser(page,{game,assets,directionPrior:prior,responseProbe})
          assert.equal(images.length,3)
          assert.equal(proof.input,'ArrowLeft then ArrowRight')
          assert(proof.response.pixels>=4)
          assert.equal(proof.direction?.after.length,2)
          assert.equal(validDirectionEvidence(proof),version==='after',JSON.stringify(proof))
          for(const [n,src] of images.entries())await writeFile(dir+'/directions-'+version+'-'+n+'.jpg',Buffer.from(src.split(',')[1],'base64'))
          results.push({version,proof,browserMs})
          console.log(version,proof.direction.after,browserMs)
        }finally{await page.close()}
      }
      await writeFile(dir+'/directions.json',JSON.stringify({browser:browser.version(),prompt,revisedTests:patch.revisedTests,results},null,2)+'\n')
      // A separate, local Studio export only after the comparison succeeded.
      await writeFile(dir+'/directions-fixed.jotcade.json',JSON.stringify(next.creative,null,2)+'\n')
      return
    }
    for(const [name,config] of Object.entries(fixtures)){
      const page=await client.newPage()
      page.on('pageerror',e=>console.error(name,e.message))
      page.on('console',m=>{if(m.type()==='error')console.error(name,m.text().slice(0,200))})
      try{
        // Use an existing local image to exercise the private artwork path.
        const artwork=name==='runner'?{background:'test-background'}:undefined
        const files=artwork?{[artwork.background]:await readFile('public/art/sunset.webp','base64')}:undefined
        const game={title:name,description:'Local integration test',config,artwork}
        const responseProbe=config.creative?.format?verifyVisualProof(config.creative,{ticks:0,runs:0,checks:[]},['right 18','up 18']):undefined
        const {images,browser:proof,browserMs}=await playInBrowser(page,{game,assets,files,responseProbe})
        if(responseProbe){
          assert.equal(proof.response.tick,responseProbe.tick)
          assert(proof.response.pixels>=4,JSON.stringify(proof))
        }
        assert(images.length>=2)
        for(const [n,src] of images.entries())await writeFile(dir+'/'+name+'-'+n+'.jpg',Buffer.from(src.split(',')[1],'base64'))
        results.push({name,proof,browserMs})
        console.log({name,proof,browserMs})
      }catch(error){
        console.error(name,error.message,await page.evaluate('window.jotcadeFrame?.()'))
        throw Error(name+' integration failed')
      }finally{await page.close()}
    }
    await writeFile(dir+'/integration.json',JSON.stringify({browser:browser.version(),results},null,2)+'\n')
  }finally{await client.disconnect()}
}
async function localChecks(){
  for(const [name,config] of Object.entries(fixtures)){
    const errors=[],blocked=[]
    const started=performance.now()
    const page=await browser.newPage({viewport,serviceWorkers:'block'})
    page.on('pageerror',error=>errors.push(error.message))
    await page.route('**/*',async route=>{
      const url=new URL(route.request().url())
      if(url.origin!==origin||!/^\/(qa-player\.html|(?:assets|art|brand)\/[\w./-]+)$/.test(url.pathname)){
        blocked.push(url.pathname)
        return route.abort()
      }
      const path=resolve('dist-qa',url.pathname.slice(1))
      if(!existsSync(path)){blocked.push(url.pathname);return route.abort()}
      return route.fulfill({path})
    })
    try{
      await page.goto(origin+'/qa-player.html')
      await page.evaluate(game=>window.mountJotcadeTest(game),{title:name,description:'Local playtest',config})
      await page.waitForFunction(()=>window.jotcadeFrame().ready||window.jotcadeFrame().error,null,{timeout:30_000})
      const before=await page.evaluate(()=>window.jotcadeFrame())
      assert(before.ready,JSON.stringify(before))
      assert.equal(before.renderer,config.scene3d||config.arena||config.creative?.format==='3d'?'webgl2':'canvas2d')
      for(const key of keys[name])await page.keyboard.down(key)
      await page.waitForFunction(tick=>window.jotcadeFrame().tick>=tick||window.jotcadeFrame().error,before.tick+(config.arena?4:12),{timeout:20_000})
      for(const key of keys[name])await page.keyboard.up(key)
      const after=await page.evaluate(()=>window.jotcadeFrame())
      assert(after.ready&&after.tick>before.tick,JSON.stringify(after))
      const {x,y,width,height}=after
      assert(x>=0&&y>=0&&width>=500&&height>=250&&x+width<=viewport.width&&y+height<=viewport.height)
      const png=await page.screenshot({path:dir+'/'+name+'.png',clip:{x,y,width,height}})
      assert(png.length>12_000)
      if(name==='runner')assert(after.jumps>before.jumps)
      if(name==='fps')assert(after.ammo<before.ammo&&after.keys>before.keys)
      if(config.arena)assert(after.heroX!==before.heroX||after.heroY!==before.heroY)
      if(name.startsWith('creative'))assert(after.lastInput>0&&after.drawCalls>0)
      assert.deepEqual(errors,[])
      assert.deepEqual(blocked,[])
      const result={name,elapsedMs:Math.round(performance.now()-started),before,after,bytes:png.length}
      console.log(result)
      results.push(result)
    }catch(error){
      console.error({name,errors,blocked,frame:await page.evaluate(()=>window.jotcadeFrame?.()),text:await page.locator('body').innerText()})
      await page.screenshot({path:dir+'/'+name+'-error.png',timeout:5000}).catch(()=>{})
      throw error
    }finally{await page.close()}
  }
  const guard=await browser.newPage({viewport,serviceWorkers:'block'})
  await guard.route('**/*',route=>{
    const url=new URL(route.request().url())
    if(url.origin!==origin||!/^\/(qa-player\.html|assets\/[\w.-]+)$/.test(url.pathname))return route.abort()
    return route.fulfill({path:resolve('dist-qa',url.pathname.slice(1))})
  })
  await guard.goto(origin+'/qa-player.html')
  await assert.rejects(guard.evaluate(config=>window.mountJotcadeTest({title:'Missing asset',description:'',config,artwork:{hero:'missing'}}),fixtures.runner),/required artwork/)
  await guard.close()
  await writeFile(dir+'/report.json',JSON.stringify({browser:browser.version(),results},null,2)+'\n')
}
try{
  await mkdir(dir,{recursive:true})
  if(integration)await integrationChecks()
  else await localChecks()
}finally{await browser.close()}
