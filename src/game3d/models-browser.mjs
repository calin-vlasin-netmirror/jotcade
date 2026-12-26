// node src/game3d/models-browser.mjs [--capture]
// Local fixtures exercise the actual WebGL players and gallery covers. No API,
// provider, project files or saved games are required.
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { buildSync } from 'esbuild'

if(!process.env.PLAYWRIGHT_BROWSERS_PATH && existsSync('node_modules/playwright-core/.local-browsers'))
  process.env.PLAYWRIGHT_BROWSERS_PATH='0'
const {chromium}=await import('playwright')
const bundle=buildSync({
  bundle:true,write:false,format:'iife',globalName:'game',stdin:{resolveDir:process.cwd(),contents:[
    "export { createRenderer,renderPoster } from './src/game3d/renderer'",
    "export { moonlitAdventure,mazeAdventure } from './src/game3d/adventure'",
    "export { createWorld,frame } from './src/game2d/rules'",
    "export { createCreative } from './src/creative/physics'",
    "export { creativeRenderer,renderPoster as fpsPoster } from './src/creative/renderer'",
    "export { freeRenderer } from './src/creative/free/render'",
    "export { isModelSpec } from './src/modelSpec'",
  ].join('\n')},
}).outputFiles[0].text
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader']})
try{
  const page=await browser.newPage()
  const errors=[]
  page.on('pageerror',e=>errors.push(e))
  page.on('console',msg=>{if(msg.type()==='error')errors.push(Error(msg.text()))})
  await page.addScriptTag({content:bundle})
  const {results,images,failures}=await page.evaluate(capture=>{
    const api=window.game,results=[],images={},failures=[]
    const assert=(condition,msg)=>{if(!condition)throw Error(msg)}
    const make=()=>{
      const canvas=document.createElement('canvas')
      canvas.width=640;canvas.height=384
      return canvas
    }
    const pixelBuffer=make(),copy=pixelBuffer.getContext('2d',{willReadFrequently:true})
    const artwork={}
    const colors={modelHero:'#7cff43',modelEnemy:'#fa39d0',modelProp:'#1c3cff'}
    for(const [slot,color] of Object.entries(colors)){
      const piece=(joint,x,y,w,h,shape='box')=>({
        joint,x,y,z:0,w,h,d:14,rx:0,ry:0,rz:0,color,glow:false,shape,
      })
      const parts=slot==='modelProp'?
        [piece('body',0,20,32,40,'crystal'),{...piece('body',0,14,29,2),color:'#faaf34'},
          {...piece('body',0,27,25,2),color:'#faaf34'},
          {...piece('body',0,20,36,3),glow:true,d:17}]:
        [piece('body',0,22,20,18),piece('head',0,37,25,15),
          {...piece('head',0,37,19,8),z:7,color:'#181333',d:3},
          {...piece('body',0,16,21,4),color:'#181333',d:15},
          {...piece('body',0,23,14,12),z:-8,color:'#263756',d:5},
          {...piece('body',0,23,10,5),z:-11,glow:true,d:2},
          ...[-1,1].flatMap(side=>{
            const name=side===1?'left':'right'
            return [piece(name+'Arm',side*13,22,6,16,'capsule'),
              {...piece('head',side*4,37,3,4),z:9,color:'#82ffff',glow:true,d:1},
              {...piece(name+'Leg',side*6,7,7,14),color:'#293b5c'},
              {...piece(name+'Leg',side*6,3,9,6),z:1,d:16,glow:true}]
          })]
      const spec={version:1,parts}
      assert(api.isModelSpec(spec),'Invalid fixture')
      artwork[slot]=spec
    }
    function inspect(canvas,label,expected){
      copy.drawImage(canvas,0,0,640,384)
      const pixels=copy.getImageData(0,0,640,384).data
      const counts={modelHero:0,modelEnemy:0,modelProp:0}
      for(let i=0;i<pixels.length;i+=4){
        const r=pixels[i],g=pixels[i+1],b=pixels[i+2]
        if(r<165&&g>180&&b<110)counts.modelHero++
        if(r>160&&g<110&&b>155)counts.modelEnemy++
        if(r<100&&g<110&&b>210)counts.modelProp++
      }
      if(capture)images[label]=pixelBuffer.toDataURL()
      for(const slot of expected)if(counts[slot]<=32)failures.push(label+' missing '+slot+' '+JSON.stringify(counts))
      return counts
    }
    const slots=Object.keys(colors)
    const player=make()
    const poster=make()
    function run(label,frame,view,draw,expected=slots){
      const before=JSON.stringify(frame)
      inspect(poster,label+'-poster',expected)
      draw(frame)
      inspect(player,label+'-player',expected)
      const start=performance.now()
      let calls=0,triangles=0
      for(let i=0;i<12;i++){
        draw(frame)
        calls=Math.max(calls,+player.dataset.drawCalls)
        triangles=Math.max(triangles,+player.dataset.triangles)
      }
      results.push({label,calls,triangles,ms:Math.round((performance.now()-start)/12*10)/10})
      assert(calls>0&&calls<180&&triangles>0&&triangles<250000,label+' render budget exceeded')
      assert(before===JSON.stringify(frame),label+' modified simulation')
      view.dispose()
    }

    const adventure=api.moonlitAdventure()
    adventure.stages[0].enemies=true
    const stage=api.frame(api.createWorld(adventure))
    const hero=stage.objects.find(o=>o.id==='hero')
    Object.assign(stage.objects.find(o=>o.id.startsWith('foe')),{x:hero.x+53,y:hero.y,z:36})
    Object.assign(stage.objects.find(o=>o.shape==='coin'),{x:hero.x+47,y:hero.y-16,z:-37})
    api.renderPoster(poster,adventure,stage,artwork)
    const trail=api.createRenderer(player,adventure,{artwork})
    run('adventure',stage,trail,trail.render)

    const maze=api.mazeAdventure()
    const map=api.frame(api.createWorld(maze))
    const m=map.maze
    Object.assign(m.enemies[0],{x:m.x+.34,z:m.z-1.34})
    m.keys[0].x-=.3
    api.renderPoster(poster,maze,map,artwork)
    const bunker=api.createRenderer(player,maze,{artwork})
    run('maze',map,bunker,bunker.render,['modelEnemy','modelProp'])

    const room={
      id:'gallery',sky:'#0b173d',wall:'#987865',floor:'#898078',texture:'stone',
      map:['#######',...Array(5).fill('#.....#'),'#######'],spawn:{x:3.5,z:5.5,yaw:0},
      entities:['guard','npc','crate'].map((kind,i)=>({
        id:kind+'1',kind,x:2+i*1.5,z:2.5,y:0,width:1,depth:1,height:1.45,
        color:'#8e7654',yaw:180,speed:0,hp:1,radius:.7,label:kind,
      })),
    }
    const project={version:1,scenes:[room],scripts:[{id:'mission',source:'on touch crate1 -> win'}]}
    const state=api.createCreative(project).state
    api.fpsPoster(poster,project,artwork)
    const fps=api.creativeRenderer(player,project,false,artwork)
    run('creative',state,fps,fps.draw)

    const kinds=['hero','enemy','crate']
    const script={format:'3d',scripts:[{source:kinds.map(k=>"model('"+k+"',0,0,0,1,'white')").join(';')}]}
    const scene={tick:0,commands:[
      {op:'camera',args:[0,1.9,5,0,.8,0]},
      {op:'box',args:[0,-.1,0,10,.2,4,'#998875']},
      ...kinds.map((kind,i)=>({op:'model',args:[kind,(i-1)*1.8,.8,0,1.6,'#806461']})),
    ]}
    const free=(canvas,cover,art)=>api.freeRenderer(canvas,'3d',cover,art,script)
    free(poster,true,artwork).draw(scene)
    const game=free(player,false,artwork)
    run('free',scene,game,game.draw)
    const repeated={...scene,commands:scene.commands.concat(Array(240).fill(scene.commands[3]))}
    const crowd=free(player,false,artwork)
    crowd.draw(repeated)
    assert(+player.dataset.drawCalls===results.at(-1).calls,'Duplicate models increased draw calls')
    crowd.dispose()
    free(poster,true,undefined).draw(scene)
    const reset=inspect(poster,'free-reset',[])
    for(const n of Object.values(reset))assert(n<20,'Old models leaked into next cover')
    return {results,images,failures}
  },process.argv.includes('--capture'))
  console.table(results)
  if(Object.keys(images).length){
    mkdirSync('.tmp',{recursive:true})
    for(const [name,data] of Object.entries(images))
      writeFileSync('.tmp/models-'+name+'.png',Buffer.from(data.split(',')[1],'base64'))
  }
  if(errors.length)throw errors[0]
  if(failures.length)throw Error(failures.join('\n'))
}finally{await browser.close()}
