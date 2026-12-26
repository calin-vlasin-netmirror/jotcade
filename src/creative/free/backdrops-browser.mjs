import {buildSync} from 'esbuild'
import {existsSync,mkdirSync,writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'

if(!process.env.PLAYWRIGHT_BROWSERS_PATH&&existsSync('node_modules/playwright-core/.local-browsers'))process.env.PLAYWRIGHT_BROWSERS_PATH='0'
const {chromium}=await import('@playwright/test')
const js=buildSync({stdin:{resolveDir:process.cwd(),contents:`
  import {drawFlat,colorReader} from './src/creative/free/drawing'
  import {backdropKinds} from './src/creative/free/api'
  window.runtime={drawFlat,color:colorReader(),themes:backdropKinds}
`},bundle:true,write:false,format:'iife'}).outputFiles[0].text

const output='local-report/backdrops'
mkdirSync(output,{recursive:true})
const browser=await chromium.launch({headless:true})
try{
  const page=await browser.newPage({viewport:{width:1440,height:540},reducedMotion:'no-preference'})
  const errors=[]
  page.on('pageerror',error=>errors.push(error.message))
  await page.setContent('<style>body{margin:0;display:grid;grid-template-columns:repeat(3,480px)}canvas{width:480px;height:270px}</style>')
  await page.addScriptTag({content:js})
  const results=await page.evaluate(()=>{
    const {drawFlat,color,themes}=window.runtime
    const canvas=document.createElement('canvas')
    canvas.width=960;canvas.height=540
    const c=canvas.getContext('2d',{willReadFrequently:true})
    const check=(condition,msg)=>{if(!condition)throw Error(msg)}
    const read=(x,y)=>Array.from(c.getImageData(x,y,1,1).data).join()
    const commands=name=>[{op:'backdrop',args:[name]}]
    const frame=(name,tick)=>drawFlat(c,commands(name),color,false,undefined,tick)
    function sample(){
      const pixels=c.getImageData(0,0,960,540).data
      let hash=1,total=0
      for(let i=0;i<pixels.length;i+=4){
        const sum=pixels[i]*65536+pixels[i+1]*256+pixels[i+2]
        hash=Math.imul(hash^sum,16777619)
        total+=pixels[i+3]
      }
      check(total===960*540*255,'illustration has holes')
      return hash
    }
    function measure(name){
      const batch=[]
      const ops=commands(name)
      for(let i=0;i<101;i++){
        const start=performance.now()
        drawFlat(c,ops,color,false,undefined,i)
        c.getImageData(0,0,1,1) // Include a synchronous flush, never PNG encoding.
        if(i>=5)batch.push(performance.now()-start)
      }
      batch.sort((a,b)=>a-b)
      return {warmMedianMs:+batch[48].toFixed(2),warmP95Ms:+batch[91].toFixed(2)}
    }
    const records=[]
    const known=new Set()
    for(const name of themes){
      const start=performance.now()
      check(frame(name,0)===1,name+' should be one background command')
      c.getImageData(0,0,1,1)
      const coldMs=+(performance.now()-start).toFixed(2)
      const hash=sample()
      check(!known.has(hash),name+' repeated another scene')
      known.add(hash)
      frame(name,17)
      check(hash!==sample(),name+' has frozen motion')
      frame(name,0)
      check(hash===sample(),name+' replay changed its pose')
      const panel=document.createElement('canvas')
      panel.width=960;panel.height=540;panel.id=name
      panel.getContext('2d').drawImage(canvas,0,0)
      document.body.append(panel)
      records.push({name,coldMs,...measure(name)})
    }
    // Verify cache reuse across projects, resizes, replay and alternating themes.
    const create=document.createElement.bind(document)
    let allocations=0
    document.createElement=(tag,...args)=>{
      if(tag==='canvas')allocations++
      return create(tag,...args)
    }
    for(const [w,h] of [[320,180],[480,480],[1920,1080],[1280,540]]){
      canvas.width=w;canvas.height=h
      for(const name of themes){
        c.imageSmoothingEnabled=false
        const count=drawFlat(c,[...commands(name),{op:'rect',args:[470,260,20,20,'#dd22cc']}],color)
        check(count===2&&read(w/2,h/2)==='221,34,204,255',name+' obscured the player')
        check(c.imageSmoothingEnabled===false,'did not restore image sampling')
        check(read(w/2+32,h/2).endsWith(',255'),name+' missing background')
        if(w*9!==h*16)check(read(0,0)==='0,0,0,0',name+' letterbox not transparent')
      }
    }
    document.createElement=create
    check(allocations===0,'unexpected extra scene allocations on resize')
    canvas.width=960;canvas.height=540
    const image=document.getElementById(themes[0])
    Object.assign(image,{naturalWidth:960,naturalHeight:540})
    drawFlat(c,commands(themes[1]),color,false,{background:image})
    check(sample()===known.values().next().value,'creator background replaced')
    drawFlat(c,commands(themes[1]),color,true)
    check(read(480,270)==='0,0,0,0','3D overlay received 2D background')
    drawFlat(c,[...commands(themes[1]),{op:'clear',args:['#803450']}],color)
    check(read(480,270)==='128,52,80,255','last color should win')
    window.checkReducedMotion=()=>{
      for(const name of themes){
        frame(name,0)
        const hash=sample()
        frame(name,17)
        check(sample()===hash,name+' ignores reduced motion')
      }
    }
    return records
  })
  await page.screenshot({path:output+'/overview.png'})
  for(const {name} of results){
    const png=await page.locator('#'+name).evaluate(canvas=>canvas.toDataURL().split(',')[1])
    writeFileSync(output+'/'+name+'.png',Buffer.from(png,'base64'))
  }
  await page.emulateMedia({reducedMotion:'reduce'})
  await page.evaluate(()=>window.checkReducedMotion())
  assert.deepEqual(errors,[])
  assert.equal(results.length,6)
  const report={browser:browser.version(),method:'960x540 Canvas2D CPU raster and 1px readback, warm n=96',results}
  writeFileSync(output+'/metrics.json',JSON.stringify(report,null,2))
  console.log(report.method)
  console.table(results)
}finally{await browser.close()}
