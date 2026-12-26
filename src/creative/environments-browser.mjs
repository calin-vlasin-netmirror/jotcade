// Local deterministic fixtures. Run with --capture to write reference views.
import {existsSync,mkdirSync,writeFileSync} from 'node:fs'
import {buildSync} from 'esbuild'

if(!process.env.PLAYWRIGHT_BROWSERS_PATH && existsSync('node_modules/playwright-core/.local-browsers'))
  process.env.PLAYWRIGHT_BROWSERS_PATH='0'
const {chromium}=await import('playwright')
const capture=process.argv.includes('--capture')
const bundle=buildSync({bundle:true,write:false,format:'iife',globalName:'api',stdin:{resolveDir:process.cwd(),contents:[
  "export {creativeRenderer,renderPoster} from './src/creative/renderer'",
  "export {createCreative} from './src/creative/physics'",
  "export {blackout} from './src/creative/blackout'",
  "export {freeRenderer} from './src/creative/free/render'",
  "export {createFree} from './src/creative/free/game'",
  "export {rally} from './src/creative/free/examples'",
].join('\n')}}).outputFiles[0].text
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader']})
try{
  for(const mobile of [false,true]){
    const page=await browser.newPage({viewport:mobile?{width:390,height:844}:{width:1280,height:840},hasTouch:mobile})
    const errors=[]
    page.on('pageerror',err=>errors.push(err))
    page.on('console',msg=>{if(msg.type()==='error')errors.push(Error(msg.text()))})
    await page.addScriptTag({content:bundle})
    const {images,metrics}=await page.evaluate(({mobile,capture})=>{
      const {creativeRenderer,renderPoster,createCreative,blackout,freeRenderer,createFree,rally}=window.api
      const size=mobile?390:960
      const make=()=>{
        const c=document.createElement('canvas')
        c.width=size;c.height=Math.round(size*9/16)
        c.style.cssText='width:'+size+'px;height:'+c.height+'px'
        document.body.append(c)
        return c
      }
      const canvas=make(),cover=make(),scratch=make()
      const ctx=scratch.getContext('2d',{willReadFrequently:true})
      const images={},metrics=[]
      const assert=(condition,message)=>{if(!condition)throw Error(message)}
      function inspect(view,name){
        ctx.drawImage(view,0,0,scratch.width,scratch.height)
        const data=ctx.getImageData(0,0,scratch.width,scratch.height).data
        const calls=+view.dataset.drawCalls,triangles=+view.dataset.triangles
        if(view===canvas){
          metrics.push({name,calls,triangles})
          assert(calls>0 && triangles>100 && calls<85 && triangles<165000,'Unexpected metrics for '+name+' '+calls+' / '+triangles)
        }
        if(capture && name)images[name]=scratch.toDataURL()
        return data
      }
      const diff=(a,b)=>{
        let delta=0
        for(let i=0;i<a.length;i+=16)delta+=Math.abs(a[i]-b[i])+Math.abs(a[i+1]-b[i+1])+Math.abs(a[i+2]-b[i+2])
        return delta*16/(3*a.length)
      }
      const base={theme:'neon',lighting:'moonlight',vegetation:'crystals',density:3,weather:'rain',intensity:2,
        mist:1,decor:['pipes','lights','crystals','panels'],material:'grid',accent:'#ff39b9'}
      const ice={...base,theme:'ice',vegetation:'pines',lighting:'day',material:'ice',weather:'snow',accent:'#52fdff',
        decor:['rocks','lights','crystals','ruins']}
      const fire={...base,theme:'volcanic',lighting:'sunset',material:'stone',weather:'embers',accent:'#ffa42c',
        decor:['lava','pipes','torches','ruins']}
      const garden={...base,theme:'overgrown',lighting:'overcast',vegetation:'vines',material:'brick',weather:'fireflies',
        decor:['mushrooms','cables','lights','vines'],accent:'#abfb38'}
      const artCanvas=make(),brush=artCanvas.getContext('2d')
      brush.fillStyle='#1af501';brush.fillRect(0,0,size,size)
      const art={texture:artCanvas,background:artCanvas}
      const [one,two]=blackout.scenes
      const fps={...blackout,environments:[{id:one.id,environment:base},{id:two.id,environment:garden}]}
      const state=createCreative(fps).state
      const next=createCreative({...fps,scenes:[two,one]}).state
      const original=JSON.stringify(state)
      renderPoster(cover,blackout)
      const clean=inspect(cover,'fps-classic')
      renderPoster(cover,fps,art)
      const poster=inspect(cover,'fps-cover')
      assert(diff(clean,poster)>8,'FPS cover did not reflect new scenery')
      renderPoster(cover,fps)
      assert(diff(poster,inspect(cover))<.5,'Shared texture took priority over scene override')
      renderPoster(cover,blackout)
      assert(diff(clean,inspect(cover))<.5,'FPS cover settings leaked')
      const player=creativeRenderer(canvas,fps)
      player.draw(state)
      const first=inspect(canvas,'fps-neon')
      player.draw({...state,tick:34})
      assert(diff(first,inspect(canvas,'fps-rain'))>.01,'Missing animation')
      player.draw(next)
      const second=inspect(canvas,'fps-overgrown')
      assert(canvas.dataset.scene===two.id && diff(first,second)>5,'Map transition failed')
      player.draw(state)
      assert(diff(first,inspect(canvas,'fps-return'))<.5,'Previous map did not restore')
      assert(JSON.stringify(state)===original,'Renderer edited physics state')
      player.dispose()
      const free=(env,poster=false,artwork)=>freeRenderer(poster?cover:canvas,'3d',poster,artwork,
        env?{...rally,environments:[{id:'world',environment:env}]}:rally)
      const frame=createFree(rally).frame()
      const fixed=JSON.stringify(frame)
      free(undefined,true).draw(frame)
      const before=inspect(cover,'free-classic')
      free(ice,true,art).draw(frame)
      const after=inspect(cover,'free-ice-cover')
      assert(diff(before,after)>10,'3D cover did not reflect scenery')
      free(ice,true).draw(frame)
      assert(diff(after,inspect(cover))<.5,'Shared art took priority over 3D environment')
      free(undefined,true).draw(frame)
      assert(diff(before,inspect(cover))<.5,'Free 3D cover did not reset')
      for(const env of [ice,base,fire,garden]){
        const view=free(env,false,art)
        view.draw(frame)
        const shot=inspect(canvas,'free-'+env.theme)
        assert(diff(before,shot)>8,'Missing '+env.theme+' environment')
        view.draw({...frame,tick:41})
        assert(diff(shot,inspect(canvas))>.01,'Missing weather for '+env.theme)
        view.dispose()
      }
      assert(JSON.stringify(frame)===fixed,'Renderer edited script output')
      return {images,metrics:metrics.filter(m=>m.name)}
    },{mobile,capture})
    console.log(mobile?'Phone':'Desktop')
    console.table(metrics)
    if(capture){
      mkdirSync('.tmp',{recursive:true})
      for(const [name,data] of Object.entries(images))
        writeFileSync('.tmp/creative-env-'+(mobile?'phone-':'')+name+'.png',Buffer.from(data.split(',')[1],'base64'))
    }
    if(errors.length)throw errors[0]
    await page.close()
  }
}finally{
  await browser.close()
}
