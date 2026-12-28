// Draws every game kit from real simulated rounds. No external hosts or accounts.
// node scripts/kit-covers.mjs            refresh public/art/kit-*.webp
// node scripts/kit-covers.mjs --review   write several moments to .tmp/v2/shots
import {existsSync} from 'node:fs'
import {mkdir,writeFile} from 'node:fs/promises'
import {createServer} from 'vite'
import {chromium} from 'playwright'

const review=process.argv.includes('--review')
const only=process.argv.find(a=>a.startsWith('--kit='))?.slice(6)
const chrome='C:/Program Files/Google/Chrome/Application/chrome.exe'
const server=await createServer({server:{port:5189,strictPort:true,host:'127.0.0.1'},logLevel:'error'})
await server.listen()
const browser=await chromium.launch({executablePath:process.env.JOTCADE_CHROMIUM||(existsSync(chrome)?chrome:undefined)})
try{
  const page=await browser.newPage({viewport:{width:1000,height:640},deviceScaleFactor:1})
  await page.goto('http://127.0.0.1:5189/explore')
  await page.evaluate(()=>document.fonts.ready)
  const shots=await page.evaluate(async({review,only})=>{
    const {kits,starterSpec,buildKit}=await import('/src/kits/index.ts')
    const {playKit}=await import('/src/kits/bots.ts')
    const {createFree}=await import('/src/creative/free/game.ts')
    const {freeRenderer}=await import('/src/creative/free/render.ts')
    const {localizedFrame}=await import('/src/creative/free/rewards.ts')
    // A moment with plenty on screen for each format.
    const best={catch:700,swap:420,quiz:150,lanes:620,memory:500,stack:900,glide:700,bricks:560,pop:420,snake:900}
    const out=[]
    for(const kit of kits){
      if(only&&kit.id!==only)continue
      const project=buildKit(starterSpec(kit.id))
      const {tape}=playKit(kit.id,project,{start:12,check:false})
      const moments=review?[2,best[kit.id],Math.min(tape.length-3,best[kit.id]+320)]:[best[kit.id]]
      const canvas=document.createElement('canvas')
      canvas.width=960;canvas.height=540
      canvas.style.cssText='position:fixed;left:0;top:0;width:960px;height:540px;z-index:9'
      document.body.append(canvas)
      await document.fonts.load('700 24px "DM Sans Variable"')
      const view=freeRenderer(canvas,'2d',true)
      const sim=createFree(project)
      for(let t=1;t<=tape.length;t++){
        sim.step(tape[t-1])
        if(!moments.includes(t))continue
        view.resize();view.draw(localizedFrame(sim.frame(),'en'))
        out.push({name:kit.id+(review?'-'+moments.indexOf(t):''),data:canvas.toDataURL('image/webp',.86)})
      }
      view.dispose();canvas.remove()
    }
    return out
  },{review,only})
  const folder=review?'.tmp/v2/shots/':'public/art/'
  await mkdir(folder,{recursive:true})
  for(const {name,data} of shots){
    const file=folder+'kit-'+name+'.webp'
    await writeFile(file,Buffer.from(data.split(',')[1],'base64'))
    console.log(file)
  }
}finally{await browser.close();await server.close()}
