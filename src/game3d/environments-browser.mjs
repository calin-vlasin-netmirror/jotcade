// node src/game3d/environments-browser.mjs [--capture]
// Private local fixtures only. Check rendered pixels across stage transitions,
// isolated previews, posters, and restart with an existing WebGL canvas.
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { buildSync } from 'esbuild'
if(!process.env.PLAYWRIGHT_BROWSERS_PATH && existsSync('node_modules/playwright-core/.local-browsers'))
  process.env.PLAYWRIGHT_BROWSERS_PATH='0'
const {chromium}=await import('playwright')
const bundle=buildSync({
  bundle:true,write:false,format:'iife',globalName:'api',stdin:{resolveDir:process.cwd(),contents:[
    "export { createRenderer,renderPoster } from './src/game3d/renderer'",
    "export { moonlitAdventure } from './src/game3d/adventure'",
    "export { stageWorld } from './src/game2d/stages'",
    "export { createWorld,frame } from './src/game2d/rules'",
  ].join('\n')},
}).outputFiles[0].text
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader']})
try{
  for(const mobile of [false,true]){
    const page=await browser.newPage(mobile?{viewport:{width:375,height:790},hasTouch:true,isMobile:true}:{})
    const errors=[]
    page.on('pageerror',e=>errors.push(e))
    page.on('console',msg=>{if(msg.type()==='error')errors.push(Error(msg.text()))})
    await page.addScriptTag({content:bundle})
    const {images,results}=await page.evaluate(({capture,mobile})=>{
      const {moonlitAdventure,createWorld,stageWorld,frame,createRenderer,renderPoster}=window.api
      const expect=(v,msg)=>{if(!v)throw new Error(msg)}
      const adventure=moonlitAdventure(),images={},results=[]
      const scenes=[
        ['forest','moonlight','mushrooms','rain','grass','none','#88ffcd',['waterfall','lanterns','fireflies','flowers']],
        ['tundra','dawn','pines','snow','stone','castle','#51f4ff',['crystals','lanterns','rocks']],
        ['volcanic','sunset','crystals','embers','metal','tower','#ff5919',['lava','torches','arches']],
        ['desert','day','cacti','sand','stone','temple','#04ecdf',['ruins','torches','arches','rocks']],
        ['coast','day','palms','clear','grass','none','#00dcff',['waterfall','flowers']],
        ['meadow','sunset','oaks','leaves','grass','castle','#ffe770',['flowers','mushrooms']],
        ['cosmic','moonlight','crystals','fireflies','crystal','tower','#ff6cd9',['crystals','arches']],
        ['ruins','overcast','none','fog','stone','temple','#7ddbaa',['ruins','rocks','torches']],
      ]
      scenes.forEach(([biome,lighting,vegetation,weather,surface,landmark,accent,decor],i)=>{
        adventure.stages[i].environment={biome,lighting,vegetation,weather,surface,landmark,accent,decor,
          density:vegetation==='none'?0:3,intensity:3,mist:i===7?2:1}
      })
      const make=()=>{
        const c=document.createElement('canvas')
        c.width=mobile?640:960;c.height=c.width*.6
        return c
      }
      const canvas=make(),poster=make(),copy=make()
      const ctx=copy.getContext('2d',{willReadFrequently:true})
      const sample=(c,label)=>{
        ctx.drawImage(c,0,0,copy.width,copy.height)
        if(label && capture)images[label+(mobile?'-phone':'')]=copy.toDataURL()
        return ctx.getImageData(0,0,copy.width,copy.height).data
      }
      function diff(a,b){
        let count=0
        for(let i=0;i<a.length;i+=4)if(Math.abs(a[i]-b[i])+Math.abs(a[i+1]-b[i+1])+Math.abs(a[i+2]-b[i+2])>36)count++
        return count*4/a.length
      }
      const before=JSON.stringify(adventure)
      const stage=i=>frame(createWorld(stageWorld(adventure,i)))
      const view=createRenderer(canvas,adventure)
      const first=frame(createWorld(adventure))
      let last,rain
      for(let i=0;i<=scenes.length;i++){
        const label=scenes[i]?.[0]??'legacy'
        const f=i===0?first:{...stage(i),stage:i+1,stageTick:0}
        const original=JSON.stringify(f)
        view.render(f)
        const pixels=sample(canvas,label)
        if(!rain)rain=pixels
        if(last)expect(diff(last,pixels)>.15,label+' kept the previous environment')
        last=pixels
        const start=performance.now()
        for(let j=1;j<=5;j++)view.render({...f,stageTick:j*9})
        const ms=Math.round((performance.now()-start)*2)/10
        const calls=+canvas.dataset.drawCalls,triangles=+canvas.dataset.triangles
        results.push({label,calls,triangles,submitMs:ms})
        expect(calls>0&&calls<160&&triangles>0&&triangles<180000,label+' exceeded geometry budget')
        if(i===0 || i===1)expect(diff(pixels,sample(canvas))>.001,'No visible motion for '+label)
        expect(JSON.stringify(f)===original,label+' mutated a frame')
      }
      view.render(first)
      expect(diff(rain,sample(canvas))<.01,'Rain changed after returning to the first level')
      view.dispose()
      const standalone=stageWorld(adventure,0)
      const standaloneFrame=frame(createWorld(standalone))
      const single=createRenderer(canvas,standalone)
      single.render(standaloneFrame)
      expect(diff(rain,sample(canvas))<.01,'Isolated stage preview differs from live campaign')
      single.dispose()
      renderPoster(poster,standalone,standaloneFrame)
      const cover=sample(poster,'poster')
      renderPoster(poster,adventure,first)
      expect(diff(cover,sample(poster))<.01,'Isolated and campaign covers differ')
      renderPoster(poster,moonlitAdventure(),first)
      expect(diff(cover,sample(poster))>.22,'Cover lost the selected environment')
      const legacy=createRenderer(canvas,moonlitAdventure())
      legacy.render(first)
      expect(diff(rain,sample(canvas))>.22,'Legacy stage retained the custom environment')
      legacy.dispose()
      expect(before===JSON.stringify(adventure),'Renderer mutated the saved campaign')
      return {results,images}
    },{mobile,capture:process.argv.includes('--capture')})
    console.log(mobile?'Phone':'Desktop')
    console.table(results)
    if(Object.keys(images).length){
      mkdirSync('.tmp',{recursive:true})
      for(const [name,data] of Object.entries(images))
        writeFileSync('.tmp/env-'+name+'.png',Buffer.from(data.split(',')[1],'base64'))
    }
    await page.close()
    if(errors.length)throw errors[0]
  }
}finally{await browser.close()}
