// PLAYWRIGHT_BROWSERS_PATH=0 node scripts/model-export-local.mjs
// Downloads a 3D game with library models in both forms and plays it without a
// network: the single page from the disk and the archive from a local folder.
import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {createRequire} from 'node:module'
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
import {buildSync} from 'esbuild'
import {unzipSync} from 'fflate'
import {chromium} from 'playwright'

const {outputFiles:[code]}=buildSync({bundle:true,format:'cjs',platform:'node',write:false,logLevel:'error',
  loader:{'.webp':'empty','.png':'empty','.svg':'empty','.wav':'empty','.aac':'empty','.woff2':'empty','.css':'empty'},define:{'import.meta.env':'{"MODE":"staging"}'},
  stdin:{resolveDir:process.cwd(),contents:`
    export {gameBundle} from './src/exportBundle'
    export {standaloneProject} from './src/pocket/export'
    export {creativeWorld} from './src/creative/project'
    export {usedModels} from './src/creative/free/usedModels'
    export {modelFile} from './src/models3d/library'
    export {mendAction} from './server/director/waveAction'
    export {waveSamples} from './server/director/waveSamples'
    export {buildAction} from './src/bases/action'`}})
const mod={exports:{}}
new Function('module','exports','require',code.text)(mod,mod.exports,createRequire(import.meta.url))
const {gameBundle,standaloneProject,creativeWorld,usedModels,modelFile,mendAction,waveSamples,buildAction}=mod.exports
const {title,answer}=waveSamples[0]
const project=buildAction(mendAction({...answer,camera:'arena3d',hero:{...answer.hero,figure:'knight'},foes:answer.foes.map(foe=>({...foe,figure:'skeleton'})),look:{...answer.look,decor:['spruce','house']}},title,'3d'))
const kinds=usedModels(project)
assert(kinds.includes('knight')&&kinds.includes('spruce'))
const get=async url=>{
  const path=new URL(String(url),'https://jotcade.invalid').pathname
  return new Response(readFileSync('dist-staging'+path))
}
const folder='local-report/model-export'
mkdirSync(folder,{recursive:true})
const page1=await standaloneProject(project,get),html=typeof page1==='string'?page1:Buffer.from(page1 instanceof Blob?await page1.arrayBuffer():page1)
writeFileSync(folder+'/game.html',html)
const game={slug:'orchard',title:project.title,creator:'someone',config:creativeWorld(project),release:{number:1,gameId:'sample',engine:1,schema:1,compatibility:'demo'}}
const files=unzipSync(await gameBundle(game,get))
for(const kind of kinds)assert(files['web'+modelFile(kind)],'the archive has '+kind)
assert.match(new TextDecoder().decode(files[Object.keys(files).find(name=>/NOTICE|CREDIT/i.test(name))]),/KayKit/)
const server=createServer((req,res)=>{
  const name=req.url.startsWith('/sample/')?req.url.slice(8).split('?')[0]||'index.html':'invalid',file=files['web/'+name]
  const type={js:'text/javascript',html:'text/html',svg:'image/svg+xml',css:'text/css',woff2:'font/woff2',webmanifest:'application/manifest+json',webp:'image/webp',json:'application/json'}[name.split('.').at(-1)]
  res.writeHead(file?200:404,{'content-type':type||'application/octet-stream'});res.end(file)
})
await new Promise(done=>server.listen(0,'127.0.0.1',done))
let browser
try{
  browser=await chromium.launch({args:['--enable-unsafe-swiftshader']})
  for(const [name,address] of [['page',pathToFileURL(folder+'/game.html').href],['archive','http://127.0.0.1:'+server.address().port+'/sample/']]){
    const page=await browser.newPage({viewport:{width:1100,height:700}}),issues=[]
    page.setDefaultTimeout(15000)
    page.on('pageerror',e=>issues.push(e.message))
    page.on('response',r=>{if(r.status()>=400)issues.push(r.url())})
    await page.goto(address)
    const play=page.getByRole('button',{name:/play/i}).first()
    await play.waitFor()
    if(name==='archive'){
      await page.waitForFunction(()=>!!navigator.serviceWorker.controller)
      await page.context().setOffline(true);await page.reload();await play.waitFor()
    }
    await play.click()
    await page.locator('canvas').first().waitFor()
    await page.waitForTimeout(1200);await page.keyboard.press('Space');await page.waitForTimeout(2600)
    await page.screenshot({path:folder+'/'+name+'.png'})
    assert.deepEqual(issues,[])
    console.log(name+' plays without a network')
    await page.context().close()
  }
}finally{await browser?.close();server.close()}
