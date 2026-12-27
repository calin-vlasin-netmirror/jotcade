import {chromium} from 'playwright'
import {readFileSync,writeFileSync,existsSync,mkdirSync} from 'node:fs'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {build} from 'esbuild'
import {strFromU8,strToU8,unzipSync,zipSync} from 'fflate'
import assert from 'node:assert/strict'
import {classify} from './bench57-stats.mjs'
const root=process.env.JOTCADE_BENCHMARK==='58'?'local-report/quality/bench58/':'local-report/quality/bench57/'
const read=f=>JSON.parse(readFileSync(root+f+'.json','utf8'))
const rows=read('manifest').cases.filter(t=>existsSync(root+t.id+'.json')).map(t=>classify(read(t.id))).filter(t=>t.complete)
const built=await build({stdin:{resolveDir:process.cwd(),contents:"export {packData} from './src/pocket/export'"},bundle:true,write:false,format:'esm',platform:'node',target:'node22',define:{'import.meta.env.MODE':'"portable"','import.meta.env.PROD':'true'}})
const {packData}=await import('data:text/javascript;base64,'+Buffer.from(built.outputFiles[0].contents).toString('base64'))
const template=strFromU8(unzipSync(readFileSync('dist-staging/pocket-runtime.zip'))['player.html'])
assert(template.includes('__JOTCADE_PROJECT_BASE64__')&&template.includes('Content-Security-Policy'))
const files={},info=['Jotcade · Versiuni care au trecut fluxul automat pe staging','Extrage fișierele și deschide un joc în Chrome, Edge sau Firefox. Pentru 3D ai nevoie de WebGL 2.','Fiecare joc rulează local. Pornirea în browser nu garantează că jocul poate fi câștigat sau că respectă toate cerințele. Verifică observațiile din raport.','']
mkdirSync(root+'games',{recursive:true})
const notes=existsSync(root+'case-notes.json')?read('case-notes'):{}
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']})
try{
  const ctx=await browser.newContext({offline:true,viewport:{width:1280,height:890}})
  for(const row of rows){
    const game=read(row.id+'-game').config.creative
    if(!game||game.scenes.length){console.log('Unsupported export',row.id);continue}
    const filename=row.id+'-'+row.title.normalize('NFD').replace(/\p{M}/gu,'').replace(/[^a-z0-9]+/ig,'-').replace(/-$/,'')+'.html'
    const html=template.replace('__JOTCADE_PROJECT_BASE64__',()=>packData(game))
    const path=resolve(root+'games/'+filename)
    writeFileSync(path,html)
    const page=await ctx.newPage()
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    page.setDefaultTimeout(23000)
    try{
      await page.goto(pathToFileURL(path).href)
      await page.getByRole('button',{name:/play game/i}).click()
      await page.waitForFunction(()=>Number(document.querySelector('[data-testid=free-play]')?.dataset.tick)>4)
      const canvas=page.getByTestId('free-play')
      await canvas.screenshot({path:root+'games/'+row.id+'.png'})
      const tick=Number(await canvas.getAttribute('data-tick'))
      assert(tick>0)
      assert.deepEqual(errors,[])
      console.log('Passed',filename,tick)
      files[filename]=strToU8(html)
      info.push(filename,row.prompt,'Obiectiv din joc — '+game.objective,notes[row.id]??'','')
    }catch(e){console.error('Failed',row.id,e.message.slice(0,140),errors);process.exitCode=1}
    finally{await page.close()}
  }
}finally{await browser.close()}
files['Jocuri.txt']=strToU8(info.join('\r\n'))
writeFileSync(root+'jocuri.zip',zipSync(files))
console.log(Object.keys(files).length-1,'of',rows.length)
