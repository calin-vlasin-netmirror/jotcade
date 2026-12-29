// Local engine snapshots. Optional archived AI outputs stay in local-report.
import assert from 'node:assert/strict'
import {existsSync,mkdirSync,readFileSync,readdirSync,writeFileSync} from 'node:fs'
import {build} from 'esbuild'
import {chromium} from 'playwright'
import {hardwareLaunch,physicalGPU} from './arena-hardware.mjs'

const before=process.argv.includes('--before')
const hardware=process.argv.includes('--hardware')
const dir='local-report/hud-layout',archive='local-report/quality'
mkdirSync(dir,{recursive:true})
const samples=new Map([['northlight',null],['pearlbound',null]])
for(const name of ['cloud-circuit','arhiva-zorilor'])samples.set(name,JSON.parse(readFileSync('docs/examples/'+name+'.json','utf8')))
if(existsSync(archive))for(const name of readdirSync(archive)){
  if(!name.endsWith('-game.json'))continue
  const project=JSON.parse(readFileSync(archive+'/'+name,'utf8'))
  if(project.format==='2d'||project.format==='3d')samples.set(name.slice(0,-10),project)
}

const bundle=await build({stdin:{resolveDir:process.cwd(),contents:`
  import {lighthouse} from './src/creative/free/lighthouse'
  import {pearlbound} from './src/creative/free/pearlbound'
  import {createFree} from './src/creative/free/game'
  import {freeRenderer} from './src/creative/free/render'
  import {gameFont,layoutHUD} from './src/creative/free/hud'
  import {settleText} from './src/creative/free/textFlow'
  const brush=document.createElement('canvas').getContext('2d')
  brush.textBaseline='middle'
  window.paint=({name,input})=>{
    const project=input??(name==='northlight'?lighthouse:pearlbound)
    const game=createFree(project),frame=game.frame()
    const canvas=document.createElement('canvas')
    document.body.replaceChildren(canvas)
    const view=freeRenderer(canvas,project.format,false,undefined,project)
    view.draw(frame)
    const measure=()=>{
      const labels=layoutHUD(brush,frame.commands,canvas.clientWidth)
      settleText(brush,frame.commands,labels)
      return labels
    }
    const hud=measure(),rects=[]
    for(const command of frame.commands){
      if(command.op!=='text')continue
      const [s,x,y,f,,align]=command.args
      const text=String(s)
      if(!text||y>150&&y<390)continue
      const l=hud.get(command)??{x,y,size:f,limit:Infinity}
      brush.font=gameFont(l.size)
      brush.textAlign=align==='left'||align==='right'?align:'center'
      const m=brush.measureText(text),scale=Math.min(1,l.limit/m.width)
      rects.push({text,x:l.x,y:l.y,size:l.size,limit:l.limit,
        left:l.x-m.actualBoundingBoxLeft*scale,right:l.x+m.actualBoundingBoxRight*scale,
        top:l.y-m.actualBoundingBoxAscent,bottom:l.y+m.actualBoundingBoxDescent})
    }
    const problems=[]
    for(const [idx,a] of rects.entries()){
      if(a.left<0||a.right>960||a.top<0||a.bottom>540)problems.push(a.text+' clipped')
      for(const b of rects.slice(idx+1)){
        if(a.text===b.text)continue
        if(Math.min(a.right,b.right)>Math.max(a.left,b.left)&&Math.min(a.bottom,b.bottom)>Math.max(a.top,b.top))
          problems.push(a.text+' + '+b.text)
      }
    }
    const clock=performance.now()
    for(let i=0;i<100;i++)measure()
    const us=Math.round((performance.now()-clock)*10)
    window.release=()=>{
      view.dispose()
      if(project.format==='3d')canvas.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext()
    }
    return {rects,problems,us}
  }
`},bundle:true,format:'iife',write:false,platform:'browser',define:{'import.meta.env':'{"MODE":"portable","SSR":false}'}})
const font=set=>readFileSync('node_modules/@fontsource-variable/dm-sans/files/dm-sans-'+set+'-wght-normal.woff2').toString('base64')
const browser=await chromium.launch(hardware?hardwareLaunch:{executablePath:process.env.JOTCADE_CHROMIUM,args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']})
const failed=[]
try{
  const page=await browser.newPage({serviceWorkers:'block'})
  page.on('pageerror',err=>failed.push(err.message))
  await page.route('**/*',route=>route.abort())
  await page.setContent('<style>'+['latin','latin-ext'].map(set=>
    '@font-face{font-family:"DM Sans Variable";font-weight:100 900;unicode-range:'+(set==='latin'?'U+0000-00FF,U+2000-206F':'U+0100-02FF')+';src:url(data:font/woff2;base64,'+font(set)+') format("woff2")}'
  ).join('')+'body{margin:0}canvas{display:block;width:100vw;aspect-ratio:16/9}</style>')
  await page.evaluate(()=>document.fonts.load('700 24px "DM Sans Variable"','ȘƛȚÀa').then(()=>true))
  if(hardware)console.log(await page.evaluate(`(${physicalGPU})(document.createElement('canvas'))`))
  await page.addScriptTag({content:bundle.outputFiles[0].text})
  for(const width of [864,320]){
    await page.setViewportSize({width,height:width*9/16})
    let comparisons=0,peak=0
    for(const [name,input] of samples){
      const root=dir+'/'+name+'-'+width
      const file=root+(before?'-before':'')
      const result=await page.evaluate(data=>window.paint(data),{name,input})
      await page.locator('canvas').screenshot({path:file+'.png'})
      await page.evaluate(()=>window.release())
      writeFileSync(file+'.json',JSON.stringify(result,null,2))
      peak=Math.max(peak,result.us)
      if(result.problems.length)console.log(name,width,result.problems)
      if(before)continue
      if(existsSync(root+'-before.json')){
        const saved=JSON.parse(readFileSync(root+'-before.json','utf8'))
        if(name==='northlight'||name==='pearlbound')assert.deepEqual(result.rects,saved.rects)
        if(result.problems.length>saved.problems.length)failed.push(name+' new text collisions at '+width)
        comparisons++
      }
      if(name.endsWith('-r9')||!input)failed.push(...result.problems.map(s=>name+' '+width+' '+s))
    }
    console.log(width,samples.size+' samples, '+comparisons+' comparisons, peak mean layout '+peak+' µs')
  }
  assert.deepEqual(failed,[])
}finally{await browser.close()}
