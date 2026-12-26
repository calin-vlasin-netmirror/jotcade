// node src/game3d/bunker-environments-browser.mjs [--capture]
// Real WebGL renders from deterministic local fixtures, no provider requests.
import {existsSync,mkdirSync,writeFileSync} from 'node:fs'
import {buildSync} from 'esbuild'
if(!process.env.PLAYWRIGHT_BROWSERS_PATH&&existsSync('node_modules/playwright-core/.local-browsers'))
  process.env.PLAYWRIGHT_BROWSERS_PATH='0'
const {chromium}=await import('playwright')
const bundle=buildSync({bundle:true,write:false,format:'iife',globalName:'game',stdin:{resolveDir:process.cwd(),contents:[
  "export {createRenderer,renderPoster} from './src/game3d/renderer'",
  "export {mazeAdventure} from './src/game3d/adventure'",
  "export {createWorld,frame} from './src/game2d/rules'",
].join('\n')}}).outputFiles[0].text
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader']})
try {
  for(const phone of [false,true]){
    const page=await browser.newPage(phone?{viewport:{width:375,height:812},isMobile:true,hasTouch:true}:{})
    const errors=[]
    page.on('pageerror',error=>errors.push(error))
    page.on('console',msg=>{if(msg.type()==='error')errors.push(new Error(msg.text()))})
    await page.addScriptTag({content:bundle})
    const {images,stats}=await page.evaluate(({capture,phone})=>{
      const {mazeAdventure,createWorld,frame,createRenderer,renderPoster}=window.game
      const cases=[
        ['neon','moonlight','grid','none','sparks',['lights','vents','pipes','cables'],'#16f3ff'],
        ['ice','overcast','ice','crystals','snow',['crystals','rocks','panels'],'#24d8ff'],
        ['overgrown','day','stone','vines','rain',['mushrooms','vines','lights'],'#85ff4e'],
        ['volcanic','emergency','stone','crystals','embers',['lava','rocks','torches'],'#ff6521'],
        ['bunker','emergency','metal','none','fog',['cables','vents','pipes','lights'],'#ff392a'],
        ['orbital','moonlight','metal','pines','clear',['pipes','panels','vents'],'#f590ff'],
        ['desert','sunset','brick','palms','sand',['ruins','rocks','lights'],'#f9b566'],
        ['ruins','sunset','wood','mushrooms','fireflies',['ruins','vines','torches'],'#ffc875'],
      ]
      const images={},stats=[]
      const expect=(condition,m)=>{if(!condition)throw Error(m)}
      const make=()=>{
        const c=document.createElement('canvas')
        c.width=phone?480:900;c.height=c.width*.6
        return c
      }
      const canvas=make(),buffer=make(),poster=make()
      const ctx=buffer.getContext('2d',{willReadFrequently:true})
      function sample(c,name){
        ctx.drawImage(c,0,0,buffer.width,buffer.height)
        if(capture&&name)images[name+(phone?'-mobile':'')]=buffer.toDataURL()
        return ctx.getImageData(0,0,buffer.width,buffer.height).data
      }
      function diff(a,b){
        let different=0
        for(let i=0;i<a.length;i+=4)if(Math.abs(a[i]-b[i])+Math.abs(a[i+1]-b[i+1])+Math.abs(a[i+2]-b[i+2])>30)different++
        return 4*different/a.length
      }
      const legacy=mazeAdventure(),f=frame(createWorld(legacy))
      const original=JSON.stringify(f)
      function old(){
        const view=createRenderer(canvas,legacy)
        view.render(f)
        const result=sample(canvas)
        view.dispose()
        return result
      }
      const ref=old()
      let previous=ref
      for(const [theme,lighting,material,vegetation,weather,decor,accent] of cases){
        const atmosphere={theme,lighting,material,vegetation,weather,decor,accent,density:vegetation==='none'?0:3,intensity:3,mist:1}
        const spec={...legacy,atmosphere}
        const before=JSON.stringify(spec)
        const view=createRenderer(canvas,spec)
        view.render(f)
        const now=sample(canvas,theme)
        const calls=+canvas.dataset.drawCalls,triangles=+canvas.dataset.triangles
        const changed=diff(ref,now)
        expect(changed>.35&&diff(previous,now)>.28,'Missing theme '+theme)
        expect(calls>0&&calls<70&&triangles>0&&triangles<85000,theme+' over budget')
        previous=now
        view.render({...f,maze:{...f.maze,tick:76}})
        const animated=diff(now,sample(canvas))
        if(weather!=='clear')expect(animated>.0001,'Missing motion '+theme)
        expect(JSON.stringify(f)===original && JSON.stringify(spec)===before,'Mutated state '+theme)
        stats.push({theme,calls,triangles,changed:+changed.toFixed(2),animated:+animated.toFixed(4)})
        view.dispose()
        if(theme==='neon'){
          renderPoster(poster,spec,f)
          expect(diff(ref,sample(poster,'poster'))>.25,'Missing poster theme')
        }
      }
      expect(diff(ref,old())<.015,'Legacy game changed after reuse')
      return {images,stats}
    },{phone,capture:process.argv.includes('--capture')})
    if(errors.length)throw errors[0]
    console.log(phone?'Bunker mobile':'Bunker desktop')
    console.table(stats)
    if(Object.keys(images).length)mkdirSync('.tmp',{recursive:true})
    for(const [name,data] of Object.entries(images))
      writeFileSync('.tmp/bunker-env-'+name+'.png',Buffer.from(data.split(',')[1],'base64'))
    await page.close()
  }
}finally{await browser.close()}
