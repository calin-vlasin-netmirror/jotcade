import {readFileSync} from 'node:fs'
import {createServer} from 'node:http'
import {buildSync} from 'esbuild'
import {unzipSync} from 'fflate'
import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'

const result=buildSync({stdin:{contents:"export {gameBundle} from './src/exportBundle'; export {builtins} from './src/catalog'",resolveDir:process.cwd()},bundle:true,format:'cjs',platform:'node',write:false,define:{'import.meta.env.MODE':'"staging"'}})
const mod={exports:{}}
new Function('module','exports','require',result.outputFiles[0].text)(mod,mod.exports,createRequire(import.meta.url))
const {builtins,gameBundle}=mod.exports
const runtime=readFileSync('dist-staging/portable-runtime.zip')
let files
const server=createServer((req,res)=>{
  const path=req.url.startsWith('/sample/')?req.url.slice(8):'invalid'
  const name=path||'index.html'
  const file=files['web/'+name]
  const type={js:'text/javascript',html:'text/html',svg:'image/svg+xml',css:'text/css',woff2:'font/woff2',webmanifest:'application/manifest+json',webp:'image/webp',json:'application/json'}[name.split('.').pop()]
  res.writeHead(file?200:404,{'content-type':type||'application/octet-stream'})
  res.end(file)
})
await new Promise(r=>server.listen(0,'127.0.0.1',r))
let browser
try{
  browser=await chromium.launch({executablePath:process.env.JOTCADE_CHROMIUM,args:['--enable-unsafe-swiftshader']})
  for(const slug of ['rooftop-rush','pulse-patrol']){
    const source=builtins.find(g=>g.slug===slug)
    const bytes=await gameBundle({...source,prompt:'never-shared',creator:'private-name',release:{number:1,gameId:'private-id',engine:1,schema:1,compatibility:'demo'}},async()=>new Response(runtime))
    files=unzipSync(bytes)
    assert(files['web/offline.js']&&files['desktop.cjs']&&files['capacitor.config.json'])
    assert(!/private-|never-shared/.test(new TextDecoder().decode(files['web/game.json'])))
    const page=await browser.newPage()
    page.setDefaultTimeout(12000)
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    page.on('response',r=>{if(r.status()>=400)errors.push(r.url())})
    await page.goto('http://127.0.0.1:'+server.address().port+'/sample/')
    await page.getByRole('button',{name:/Play now|Play game/i}).first().waitFor()
    await page.waitForFunction(()=>!!navigator.serviceWorker.controller)
    await page.context().setOffline(true)
    await page.reload()
    await page.getByRole('button',{name:/Play now|Play game/i}).first().click()
    await page.locator('canvas').first().waitFor()
    await page.waitForTimeout(1400)
    assert.equal(await page.getByRole('alert').count(),0)
    assert.deepEqual(errors,[])
    console.log(slug,'offline playback passed, ZIP',bytes.length)
    await page.context().close()
  }
}finally{await browser?.close();server.close()}
