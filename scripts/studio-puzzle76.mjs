// Offline proof of the original regression. The worker, draw code and
// game data come from Studio. No network, account or provider needed.
import {build} from 'esbuild'
import {readFileSync, writeFileSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
import {chromium} from 'playwright'

const dir='local-report/quality/'
const latest=process.argv.includes('--final')
const path=dir+(latest?'puzzle-final76.html':'puzzle76.html')
const project=JSON.parse(readFileSync(dir+'loop-5-5-'+(latest?'confirm76':'puzzle76')+'-game.json','utf8'))
assert.equal(project.format,'2d')
const opts={bundle:true,platform:'browser',target:'es2022',format:'iife',minify:true,write:false,legalComments:'inline'}
const worker=(await build({...opts,entryPoints:['src/creative/free/free.worker.ts']})).outputFiles[0].text
const source=`import {drawFlat,colorReader} from './src/creative/free/drawing.ts'
const game=${JSON.stringify(project)}
const file=new Blob([${JSON.stringify(worker)}],{type:'text/javascript'})
const uri=URL.createObjectURL(file)
const el=id=>document.getElementById(id)
const canvas=el('board')
const ctx=canvas.getContext('2d'),color=colorReader()
let worker,finished,waiting,started=false
const keys={ArrowLeft:1,ArrowRight:2,ArrowUp:4,ArrowDown:8,Space:16,KeyE:32,KeyQ:64}
const queue=[]
const center=128<<8|128<<16
function reset(){
  worker?.terminate()
  queue.length=0;finished=false;waiting=true;started=false
  el('result').textContent='Start'
  el('result').dataset.won='false'
  el('history').textContent='Nicio tastă apăsată'
  canvas.dataset.tick='-1'
  const current=worker=new Worker(uri)
  worker.onmessage=({data})=>{
    if(worker!==current)return
    if(data.error){finished=true;el('result').textContent='Eroare de simulare';return}
    const {frame:f}=data
    drawFlat(ctx,f.commands,color,false,undefined,f.tick,canvas.clientWidth)
    canvas.dataset.tick=f.tick
    finished=f.status!=='running'
    el('result').textContent=(f.status==='won'?'Victorie':finished?'Final':'În joc')+' · '+f.score+' puncte'
    el('result').dataset.won=String(f.status==='won')
    waiting=false
  }
  worker.postMessage({project:game,resume:''})
}
function press(code){
  if(finished||!Object.hasOwn(keys,code)||queue.length>=24)return
  queue.push(center|keys[code],center)
  const labels={ArrowLeft:'←',ArrowRight:'→',ArrowUp:'↑',ArrowDown:'↓',Space:'Spațiu',KeyE:'E',KeyQ:'Q'}
  const previous=started?el('history').textContent.split(' ').slice(-9):[]
  el('history').textContent=[...previous,labels[code]].join(' ')
  started=true
}
document.addEventListener('keydown',e=>{
  if(e.altKey||e.ctrlKey||e.metaKey||!Object.hasOwn(keys,e.code))return
  e.preventDefault();if(!e.repeat)press(e.code)
})
document.querySelectorAll('[data-key]').forEach(btn=>btn.onclick=()=>press(btn.dataset.key))
el('restart').onclick=reset
reset()
setInterval(()=>{
  if(finished||waiting||document.hidden)return
  waiting=true;worker.postMessage([queue.shift()??center])
},1000/30)
window.addEventListener('pagehide',()=>{worker.terminate();URL.revokeObjectURL(uri)},{once:true})`
const js=(await build({...opts,stdin:{contents:source,resolveDir:process.cwd(),loader:'js'}})).outputFiles[0].text
writeFileSync(path,`<!doctype html><html lang="ro"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; worker-src blob:; style-src 'unsafe-inline'; img-src data:">
<title>Jotcade · Puzzle cu trei sigilii</title>
<style>
*{box-sizing:border-box}body{background:#0b0d13;color:#edf4fa;margin:0;font:16px/1.5 system-ui,sans-serif}main{max-width:920px;margin:3vh auto;padding:0 16px}header,footer,.controls{display:flex;gap:10px;align-items:center;justify-content:space-between;flex-wrap:wrap}header{padding-bottom:16px;border-bottom:1px solid #313440}b{letter-spacing:-1px;font-size:23px}b,output[data-won=true]{color:#c7f853}h1{font-size:clamp(25px,4vw,38px);letter-spacing:-.04em;margin:18px 0 0}p{margin:4px 0 15px;color:#c2ccda}canvas{width:100%;height:auto;display:block;border-radius:16px}button{background:#212737;color:#fff;border:1px solid #49556d;font:bold 16px system-ui;min-height:46px;padding:0 16px;cursor:pointer;border-radius:10px;touch-action:manipulation}button:hover,button:focus-visible{outline:2px solid #a6cbff}button:active{transform:translateY(1px)}.go{background:#c7f853;color:#151c0d}section{display:flex;gap:8px;flex-wrap:wrap}.controls{margin:16px 0}small,footer{font-size:14px;color:#aeb8ca}footer{border-top:1px solid #313440;padding-top:12px}#history{letter-spacing:.14em;color:#e5edfa}output{font-weight:700}details{margin:20px 0;color:#c2ccda}summary{cursor:pointer;color:#9adceb} @media(max-width:580px){button{padding:0 12px}section{gap:5px}main{margin-top:14px}p{font-size:14px}header{gap:4px}}
</style><main><header><b>Jotcade</b><small>Studio · Joc 2D · Copie locală</small></header>
<h1>${latest?'Lagoon Relic Vault':'Lagoon Seal Relic'}</h1><p>Aprinde cele trei sigilii în ordine și deschide seiful cu E. O tastă greșită stinge sigiliile.</p>
<canvas id="board" width="960" height="540" aria-label="Joc cu trei sigilii"></canvas>
<div class="controls"><section><button data-key="ArrowLeft" aria-label="Stânga">←</button><button data-key="ArrowUp" aria-label="Sus">↑</button><button data-key="ArrowDown" aria-label="Jos">↓</button><button data-key="ArrowRight" aria-label="Dreapta">→</button><button data-key="KeyE" class="go">E · Deschide</button></section><button id="restart">Reîncepe</button></div>
<footer><span id="history"></span><output id="result" aria-live="polite"></output></footer>
<details><summary>Cum verific secvența?</summary><p>Apasă ↑, ←, ↓ și apoi E pentru 159 de puncte. Încearcă să confirmi prea devreme, apoi introdu din nou codul complet.</p>
<small>Joc generat în Jotcade pe staging. Această copie rulează local cu motorul 2D Jotcade, fără sunet, publicare sau salvare în cont.</small></details></main>
<script>${js.replaceAll('</script','<\\/script')}</script></html>`)

const browser=await chromium.launch()
try{
  for(const mobile of [false,true]){
    const page=await browser.newPage({isMobile:mobile,hasTouch:mobile,viewport:{width:mobile?360:1280,height:850}})
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    page.on('console',m=>{if(m.type()==='error')console.log(m.text().slice(0,170))})
    await page.route('http**/*',route=>route.abort())
    await page.goto(pathToFileURL(path).href)
    await page.waitForFunction(()=>Number(document.querySelector('canvas')?.dataset.tick)>0,null,{timeout:8000})
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false)
    const tap=code=>mobile?page.locator('[data-key="'+code+'"]').tap():page.keyboard.press(code==='KeyE'?'e':code)
    for(const k of ['ArrowUp','KeyE','ArrowLeft','ArrowDown','KeyE'])await tap(k)
    await page.waitForFunction(()=>+document.querySelector('canvas').dataset.tick>=12)
    assert.match(await page.locator('#result').innerText(),/În joc · 0/)
    for(const k of ['ArrowUp','ArrowLeft','ArrowDown','KeyE'])await tap(k)
    await page.waitForSelector('output[data-won=true]',{timeout:5000})
    assert.match(await page.locator('#result').innerText(),/Victorie · 159/)
    await page.screenshot({path:'.tmp/puzzle76-'+(mobile?'mobile':'desktop')+'.png'})
    await page.locator('#restart').click()
    await page.waitForFunction(()=>document.querySelector('output').textContent.includes('În joc · 0'))
    assert.deepEqual(errors,[])
    await page.close()
    console.log(mobile?'Touch':'Keyboard','incorrect input, re-entry, score 159 and restart passed')
  }
}finally{await browser.close()}
