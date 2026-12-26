import {cinematic} from '../graphics/cinematic'
import {observeGraphics} from '../graphics/preferences'
import {detailed,paletteOutput,renderWidth} from './detail'
import {
  AdditiveBlending, BufferGeometry, CircleGeometry, Float32BufferAttribute, Group, Mesh,
  PerspectiveCamera, Points, Scene, ShaderMaterial, WebGLRenderer,
} from 'three'
import type { Sprite, WorldFrame, WorldSpec } from '../game2d/rules'
import type { LoadedArtwork } from '../loadArtwork'
import {redrawForCapture} from '../captureScene'
import {resolutionControl} from './resolution'
import { backdropMap, modelCopies, surfaceMap } from './artwork'
import { poseModel } from './generatedModel'
import { adventurer, collectible, firstWeapon, foe, guide, portal, speech, token } from './figures'
import {actorPool} from './actorRig'
import { magic } from './magic'
import { mazeLevel } from './mazeRenderer'
import { landscape, platform } from './scenery'
import { Sculpt, random, surfaceShader, turn } from './sculpt'
import { makeSky, palette, environmentPalette } from './sky'
import { environmentDetails } from './environmentDetails'
import { precipitation } from './weather'
import { defaultScene3D, type Scene3D } from './spec'

type Camera=Scene3D['camera']
type Options={poster?:boolean;camera?:Camera;artwork?:LoadedArtwork}
import {customSky,mountStudio} from '../studio3d/render'
const unit=.04
const clamp=(x:number,a:number,b:number)=>Math.max(a,Math.min(b,x))
const blend=(a:number,b:number,t:number)=>a+(b-a)*t

function motes(seed:number,mobile:boolean,amount=1){
  const positions:number[]=[],r=random(seed)
  for(let i=0;i<(mobile?82:164)*amount;i++)positions.push(r()*36-5,r()*15-4,r()*32-16)
  const geometry=new BufferGeometry()
  geometry.setAttribute('position',new Float32BufferAttribute(positions,3))
  return new Points(geometry,new ShaderMaterial({
    blending:AdditiveBlending,depthWrite:false,transparent:true,
    uniforms:{time:{value:0},travel:{value:0}},
    vertexShader:`
      uniform float time, travel;
      varying float v;
      void main(){
        vec3 p=position;
        p.x=mod(p.x-travel+5.,36.)-5.;
        p.z+=.48*sin(time*.45+p.x);
        p.y+=.57*sin(time*.75+p.z+p.x);
        vec4 mv=modelViewMatrix*vec4(p,1.);
        v=.55+.45*sin(time*1.6+p.x*3.);
        gl_Position=projectionMatrix*mv;
        gl_PointSize=clamp((24.+v*98.)/max(1.,-mv.z),2.,22.);
      }`,
    fragmentShader:`
      varying float v;
      void main(){
        float d=length(gl_PointCoord-.5);
        float f=(1.-smoothstep(.0,.5,d))*.36+1.-smoothstep(.0,.155,d);
        gl_FragColor=vec4(1.,.95,.46,f*v);
        ${paletteOutput}
      }`,
  }))
}

function prop(id:string,lit:boolean){
  const m=new Sculpt()
  if(id.startsWith('flag')){
    m.cone(0,-1.5,0,.064,.064,2.8,0xffda89,6)
    m.ball(0,1.35,0,.124,.124,.124,0xffc645,6,.8)
    m.tri([0,1.2,0],[0,.44,0],[-.11,.83,.92],lit?0x98ff48:0xff6259,.8)
  }else{
    for(let i=-1;i<=1;i++)m.cone(0,-.61,i*.64,.436,0,1.23,i===0?0xff2a5b:0xff673e,5,.39)
  }
  return m
}

function aura(color:number,guard:boolean){
  const m=new Sculpt()
  const radius=guard?1.06:1.37
  for(let i=0;i<24;i++){
    if(!guard && i%3===0)continue
    const a=i*turn/24,b=(i+1)*turn/24
    const pt=(angle:number):[number,number,number]=>[radius*Math.cos(angle),.29*Math.sin(angle*2),radius*Math.sin(angle)]
    m.beam(pt(a),pt(b),.024,.022,color,3,1)
  }
  return m
}

function level(spec:WorldSpec,initial:WorldFrame,camera:PerspectiveCamera,mobile:boolean,poster:boolean,artwork?:LoadedArtwork){
  const original=spec.scene3d??defaultScene3D
  // Isolated Studio previews have a materialized spec. Campaign frames are
  // one-based, including the initial frame after restoring a saved game.
  const env=spec.environment ?? spec.stages?.[(initial.stage??1)-1]?.environment
  const config=env?{...original,surface:env.surface,landmark:env.landmark==='none'?original.landmark:env.landmark}:original
  const art=spec.coinArt
  const coinGlow=art?parseInt(art.palette[1].slice(1),16):0xffad23
  const p=env?environmentPalette(env):palette(config,initial.theme)
  const scene=new Scene()
  const material=surfaceShader(p.mist,config.style==='cartoon',undefined,env)
  // Explicit stage art takes precedence over a shared sky or surface, but
  // the game still owns both images and every custom model.
  const floor=!env&&artwork?.texture?surfaceMap(artwork.texture):undefined
  const deck=floor&&surfaceShader(p.mist,config.style==='cartoon',floor)
  const background=!env&&artwork?.background?backdropMap(artwork.background,camera.aspect):undefined
  const sky=makeSky(p,1,env),valley=landscape(config,p,env).mesh(material)
  const fireflies=(!env || env.weather==='fireflies' || env.decor.includes('fireflies'))
    ?motes(config.seed,mobile,env?.weather==='fireflies'?env.intensity:1):undefined
  const weather=env && precipitation(env,p,config.seed,mobile)
  if(background){
    scene.background=background
    sky.visible=false
  }
  const effects=magic()
  if(customSky(config.studio))sky.visible=false
  scene.add(sky,valley)
  if(fireflies)scene.add(fireflies)
  if(weather)scene.add(weather)
  scene.add(effects.mesh)
  const start=initial.objects.find(a=>a.id==='path0')!
  const forward=initial.variables.forward===-1?-1:1
  const X=(s:Sprite)=>(s.x-start.x)*unit*forward
  const Y=(s:Sprite)=>(start.y-start.h*.5-s.y)*unit
  const Z=(s:Sprite)=>(s.z??0)*unit*forward
  const details=env && environmentDetails(env,config.seed,mobile,material,p,
    initial.objects.filter(o=>o.shape==='bar').map(o=>({x:X(o),y:Y(o)+o.h*unit*.5,z:Z(o),depth:(o.d??o.w)*unit})))
  if(details)scene.add(details.group)
  const world=initial.variables.region??1
  const weapon=initial.objects.some(o=>o.id==='boomerang')?'boomerang':initial.objects.some(o=>o.id==='shot')?'blaster':''
  const hero=adventurer(config,material,weapon,artwork?.modelHero),hand=firstWeapon(weapon).mesh(material)
  const cast=actorPool(scene)
  const coinModel=modelCopies(artwork?.modelProp,material),enemyModel=modelCopies(artwork?.modelEnemy,material)
  const bubble=aura(0x54faff,true).mesh(material),pull=aura(0xff65b9,false).mesh(material)
  scene.add(hero.root,hand,bubble,pull)
  const ally=guide(world).mesh(material),marker=speech().mesh(material)
  if(spec.quests)scene.add(ally,marker)
  const shade=new ShaderMaterial({
    transparent:true,depthWrite:false,
    vertexShader:'varying vec2 p;void main(){p=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:`varying vec2 p;void main(){gl_FragColor=vec4(.035,.03,.22,.66*(1.-smoothstep(.18,1.,dot(p,p))));
        ${paletteOutput}
      }`,
  })
  const disc=new CircleGeometry(1,16)
  const shadows:Mesh[]=[]
  let used=0
  function shadow(x:number,y:number,z:number,w:number,d:number){
    let mesh=shadows[used]
    if(!mesh){
      mesh=new Mesh(disc,shade)
      mesh.rotation.x=-Math.PI/2
      shadows.push(mesh)
      scene.add(mesh)
    }
    mesh.position.set(x,y+.038,z)
    mesh.scale.set(w,d,1)
    mesh.visible=true
    used++
  }

  // Build only the active stage. Details load in a moving window, with
  // simpler silhouettes for the next few landings, then no geometry at all.
  const shapes=new Map<string,BufferGeometry>(),visible=new Map<string,Mesh>()
  const replacements=new Map<string,Group>()
  const actors=new Group()
  scene.add(actors)
  function custom(id:string,build:()=>Group){
    let group=replacements.get(id)
    if(!group){
      group=build()
      replacements.set(id,group)
      actors.add(group)
    }
    group.visible=true
    return group
  }
  function node(id:string,key:string,build:()=>Sculpt){
    let geometry=shapes.get(key)
    if(!geometry){
      geometry=build().mesh(material).geometry
      shapes.set(key,geometry)
    }
    let mesh=visible.get(id)
    if(!mesh){
      mesh=new Mesh(geometry,material)
      actors.add(mesh)
      visible.set(id,mesh)
    }
    mesh.visible=true
    mesh.geometry=geometry
    return mesh
  }
  let last=0,ground=0,angle=poster?2.8:0,previousX=0,speed=0,score=initial.score
  let side=0,slope=0
  let lives=initial.variables.lives,quest=initial.variables.quest,interactUntil=0
  function draw(f:WorldFrame,prior:WorldFrame|undefined,alpha:number,mode:Camera){
    const v=f.variables
    const count=f.stageTick??f.tick
    const restoring=lives!==v.lives || count<last || prior?.stage!==undefined && prior.stage!==f.stage
    const prev=!restoring && prior && alpha<1?new Map(prior.objects.map(o=>[o.uid,o])):undefined
    const current=prev && prior?blend(prior.stageTick??prior.tick,count,alpha):count
    const t=current/30
    const dt=Math.max(.002,Math.min(.15,(current-last)/30))
    const objects=prev?f.objects.map(s=>{
      const o=prev.get(s.uid)
      if(!o || Math.abs(o.x-s.x)>68 || Math.abs(o.y-s.y)>68)return s
      return {...s,x:blend(o.x,s.x,alpha),y:blend(o.y,s.y,alpha),z:blend(o.z??0,s.z??0,alpha)}
    }):f.objects
    const player=objects.find(s=>s.id==='hero')!
    const hx=X(player),hz=Z(player),hy=Y(player)-player.h*.5*unit
    const dx=hx-previousX,dz=(player.vz??0)*unit*forward
    const moving=Math.abs(dx)>.001 || Math.abs(dz)>.001
    const air=player.vy<0 || player.vy>2
    const first=mode==='first'
    speed=blend(speed,moving?1:0,1-Math.exp(-dt*17))
    if(restoring || last===0)ground=hy
    else ground=blend(ground,air?Math.max(hy-3,Math.min(hy+.84,ground)):hy,1-Math.exp(-dt*9))
    if(!poster){
      const direction=v.facing*forward<0?Math.PI:0
      const target=dz && !v.firing?Math.atan2(-dz,Math.abs(dx)>.001?Math.sign(dx)*.24:0):direction
      angle+=Math.atan2(Math.sin(target-angle),Math.cos(target-angle))*(1-Math.exp(-dt*14))
    }
    const ahead=objects.find(o=>o.shape==='bar' && X(o)>hx+1.4)
    // Ease between successive landings instead of snapping the camera
    // direction when the next platform becomes the closest one.
    const follow=last===0 || restoring?1:1-Math.exp(-dt*10)
    side=blend(side,ahead?clamp(Z(ahead)-hz,-3,3):0,follow)
    slope=blend(slope,ahead?clamp(Y(ahead)+.4-ground,-3,3):0,follow)
    if(first){
      camera.position.set(hx+.12,hy+1.61,hz)
      camera.lookAt(hx+6,hy+.09+slope*.26,hz+side*.33)
      camera.fov=78
    }else{
      const drop=Math.max(0,-slope)
      camera.position.set(hx-6.9,ground+4.82+drop*.4,hz-1.33)
      camera.lookAt(hx+5.2,ground+1.48+slope*.25,hz+1.04+side*.18)
      camera.fov=57
    }
    camera.updateProjectionMatrix()
    const flying=weapon==='boomerang' && objects.some(s=>s.id==='boomerang' && s.x!==-200)
    hero.root.visible=!first
    hero.root.position.set(hx,hy,hz)
    hero.root.rotation.y=angle
    if(restoring)interactUntil=0
    else if(quest!==v.quest||f.score>score)interactUntil=t+.48
    quest=v.quest
    const detail=Number(detailed(mobile,poster))
    cast.begin()
    const skin=detail&&!first&&!artwork?.modelHero&&cast.draw(config.hero,config.heroColor,t,{
      speed,air,dash:!!v.burst,attack:Number(v.firing>9),interact:t<interactUntil,
      weapon:weapon||undefined,thrown:flying,
    })
    if(skin){
      hero.root.visible=false
      skin.position.copy(hero.root.position)
      skin.rotation.y=angle+Math.PI/2
      skin.scale.setScalar(1.78/32)
    }else hero.animate(t,speed,air,v.firing>9,!!v.burst,flying,t<interactUntil)
    hand.visible=first && !flying
    hand.position.set(hx+.71+Math.sin(t*13)*.02*speed,hy+1.02+.032*Math.sin(t*15)*speed,hz+.61)
    hand.rotation.y=.205
    bubble.visible=!!(v.ward||v.shield)
    pull.visible=!!v.magnet
    for(const a of [bubble,pull]){
      a.position.set(hx,hy+.73,hz)
      a.rotation.y=t*(a===bubble?1:-1)
    }
    material.uniforms.detail.value=detail
    if(deck)deck.uniforms.detail.value=detail
    sky.material.uniforms.time.value=material.uniforms.time.value=t
    if(weather)weather.material.uniforms.time.value=t
    if(deck)deck.uniforms.time.value=t
    valley.position.set(hx*.91,ground*.82,hz*.38)
    if(fireflies){
      fireflies.material.uniforms.time.value=t
      fireflies.material.uniforms.travel.value=hx
      fireflies.position.set(hx,ground,0)
    }
    if(spec.quests){
      ally.visible=first?hx<.96:hx<6
      ally.scale.setScalar(first ? .77 : 1)
      ally.position.set(first?1.96:.21,1.4+Math.sin(t*2.65)*.125,-1.83)
      ally.rotation.y=3.54+.175*Math.sin(t*2.4)
      marker.visible=ally.visible && (v.quest===0 || v.quest===1 && !!v.questDone)
      marker.position.copy(ally.position)
      marker.position.y+=(first ? .76 : .93)+.064*Math.sin(t*3.5)
      marker.scale.copy(ally.scale)
      marker.rotation.y=first ? .72 : .08
    }
    for(const mesh of visible.values())mesh.visible=false
    for(const group of replacements.values())group.visible=false
    used=0
    const glow=effects.glow
    if(spec.quests && ally.visible)shadow(ally.position.x,0,-1.83,.6,.47)
    if(!restoring && f.score>score)effects.pickup(hx,hy+1.2,hz,t,coinGlow)
    if(v.burst)for(let i=0;i<12;i++){
      const k=i*.19,a=i*turn/5+t*2
      glow(hx-k*Math.cos(angle),hy+.75+.37*Math.cos(a),hz+k*Math.sin(angle)+.42*Math.sin(a),0x27dcff,.9-k*.17,.79)
    }
    if(v.leap)for(let i=0;i<10;i++){
      const r=.5+(9-v.leap)*.12,a=i*turn/10
      glow(hx+r*Math.cos(a),hy+v.leap*.22-2,hz+r*Math.sin(a),0x73ffda,.6,v.leap*.17)
    }
    const maxDepth=mobile?34:50
    const near=mobile?14:22
    for(const s of objects){
      if(s===player || s.x===-200)continue
      const {id}=s
      const x=X(s),y=Y(s),z=Z(s),w=s.w*unit,h=s.h*unit,d=(s.d??s.w)*unit
      const distance=x-hx
      if(distance<-(first?2:7) || distance>maxDepth)continue
      if(s.shape==='bar'){
        // A higher landing behind the player must not block the chase camera.
        if(!first && distance<-.5*w && y+h/2>hy+.56-distance*.32)continue
        const detail=distance<near
        const tile=node(id,id+detail,()=>platform(config,p,w,d,id,detail,env))
        if(deck)tile.material=deck
        tile.position.set(x,y+h/2,z)
        if(Math.abs(hx-x)<w/2+.05 && Math.abs(hz-z)<d/2+.05 && hy>=y+h/2-.05){
          const r=Math.max(.35,.67-(hy-y-h/2)*.044)
          shadow(hx,y+h/2,hz,r,r*.83)
        }
        const n=Number(id.slice(4))
        if(detail && id.startsWith('path') && n%3===0 && (!env || env.decor.includes('lanterns'))){
          const cx=x+w*.31,cy=y+h/2,cz=z+d*.41*(n%2?-1:1)
          const head=cy+.78*(n===0?1.76:1.12)+.32
          glow(cx-.18,head,cz,0xffbc40,2.2,.77+.13*Math.sin(3*t+x))
          glow(cx,cy+.14,cz,0xffb83c,3.4,.4)
          shadow(cx,cy,cz,.42,.33)
        }
        continue
      }
      const coin=s.shape==='coin',boss=id==='boss',enemy=id.startsWith('foe')
      const lift=.078*Math.sin(t*2.87+s.uid*.9)
      if(coin || ['magnet','ward','boomerang','shot','wave'].includes(id)){
        const pickup=coin || id==='magnet'||id==='ward'
        // The near plane can cross a tilted coin while strafing past it.
        // Pull the silhouette in as it passes the first-person camera.
        const scale=first && pickup?clamp((distance-.12)/1.9,0,1):1
        if(scale<.08)continue
        const mesh=coin && coinModel?custom(id,coinModel):
          node(id,coin?'coin':id,()=>coin && art?collectible(art):token(id))
        mesh.scale.setScalar(scale)
        // The power-up and the coin share a ledge. Bob the badge a little
        // to one side so a forward-facing camera can read both silhouettes.
        const offset=pickup && !coin ? .48 : 0
        const center=y+(pickup?lift:0)+offset*.54
        mesh.position.set(x,center,z+offset)
        mesh.rotation.y=coin ? .22+Math.sin(t*2.25+s.uid*.16)*.78 : s.vx*forward<0?Math.PI:.16
        if(coin && coinModel){
          if(mesh instanceof Group)poseModel(mesh,t+s.uid*.37,0)
          mesh.rotation.y-=Math.PI/2
          mesh.position.y-=mesh.userData.height*scale*.5
        }
        mesh.rotation.z=id==='boomerang'?t*17:0
        if(pickup){
          const tint=coin?coinGlow:id==='ward'?0x33ffff:0xff5683
          shadow(x,y-(coin?1.36:1.68),z+offset,.44,.32)
          glow(x,center,z+offset,tint,2.52*scale,.78)
          const sparkle=Math.sin(t*3+s.uid*12)
          if(sparkle>.15 && scale===1)glow(x-.24,center+.4,z+offset+.32,tint,.6*sparkle,2)
        }else glow(x,y,z,id==='wave'?0xff4851:0xffb73c,2,.8)
      }else if(id.startsWith('flag') || s.shape==='spike'){
        if(id.startsWith('flag') && distance<(first ? .46 : -.4))continue
        const lit=v.checkpoint>=Number(id.slice(4))
        const mesh=node(id,s.shape+String(lit),()=>prop(id,lit))
        mesh.position.set(x,y,z)
      }else if(enemy || boss){
        const mesh=enemyModel?custom(id,enemyModel):node(id,boss?'boss':'foe',()=>foe(world,boss))
        const size=boss && v.flash>0?1.08:1
        if(mesh instanceof Group){
          const fit=Math.min(Math.max(w,d),h/mesh.userData.height)
          mesh.position.set(x,y-h/2+Math.abs(lift),z)
          mesh.rotation.y=-Math.PI/2+Math.sin(t*3)*.13
          mesh.scale.setScalar(fit*size)
          poseModel(mesh,t+s.uid*.37,s.vx ? .85:0)
        }else{
          mesh.position.set(x,y+Math.abs(lift),z)
          mesh.rotation.y=Math.PI+Math.sin(t*3)*.13
          mesh.rotation.z=.065*Math.sin(t*5)
          mesh.scale.set(w,h,d).multiplyScalar(size)
          if(detail&&distance<near&&!(boss&&v.flash>=6)){
            const color=boss?(world===1?0xad653e:world===2?0xff485e:0xae76ff):0xe83c51
            const rig=cast.draw(boss?'boss':'beast',color,t+s.uid*.37,{
              speed:s.vx?.84:0,attack:Number(boss&&!!v.warning),hit:Number(boss&&v.flash>0),
            })
            if(rig){
              mesh.visible=false
              rig.position.set(x,y-h*.5+Math.abs(lift),z)
              rig.rotation.y=mesh.rotation.y+Math.PI/2
              rig.scale.set(w/21,h/32,d/19).multiplyScalar(size)
            }
          }
        }
        if(boss && v.flash>=6)mesh.visible=false
        if(boss && v.warning)glow(x-w*.66,y,z,0xff3923,4,.94)
        shadow(x,y-h/2,z,w*.47,d*.45)
      }else if(id==='goal'){
        const mesh=node(id,id,()=>portal(s.shape==='heart'))
        mesh.position.set(x,y,z)
        glow(x,y,z,s.shape==='heart'?0xff4a76:0x65ffff,4,.79)
      }
    }
    details?.update(t,hx,glow)
    effects.finish(t)
    for(let n=used;n<shadows.length;n++)shadows[n].visible=false
    last=current
    previousX=hx
    lives=v.lives
    score=f.score
    return scene
  }
  function dispose(){
    cast.dispose()
    const geometries=new Set<BufferGeometry>([disc,...shapes.values()])
    scene.traverse(node=>{if(node instanceof Mesh || node instanceof Points)geometries.add(node.geometry)})
    for(const g of geometries)g.dispose()
    deck?.dispose()
    floor?.dispose()
    background?.dispose()
    fireflies?.material.dispose()
    weather?.material.dispose()
    for(const m of [material,shade,sky.material,effects.mesh.material])m.dispose()
  }
  return {draw,dispose}
}

export function createRenderer(canvas:HTMLCanvasElement,spec:WorldSpec,options:Options={}){
  const mobile=matchMedia('(pointer:coarse)').matches || innerWidth<760
  const renderer=new WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:'high-performance'})
  const camera=new PerspectiveCamera(57,5/3,.07,245)
  const poster=!!options.poster
  const finish=cinematic(renderer,{compact:mobile,poster})
  let drawn:Scene|undefined,studio:ReturnType<typeof mountStudio>|undefined
  if(!poster)redrawForCapture.set(canvas,()=>{if(drawn)finish.render(drawn,camera)})
  let mode=options.camera??spec.scene3d?.camera??'third'
  let active:ReturnType<typeof level>|undefined,stage:number|undefined
  const width=poster?clamp(canvas.width,320,1440):mobile?840:1280
  const quality=poster?undefined:resolutionControl(width,mobile?560:720)
  function resize(){
    quality?.resize(renderWidth(canvas,mobile,width,5/3))
    const w=quality?.width??width
    renderer.setSize(w,Math.round(w*.6),false)
  }
  resize()
  const unsubscribe=!poster&&observeGraphics(resize)
  canvas.style.imageRendering='auto'
  canvas.dataset.renderer='three'
  canvas.dataset.camera=mode
  function render(frame:WorldFrame,previous?:WorldFrame,alpha=1){
    if(quality?.sample(performance.now()))renderer.setSize(quality.width,Math.round(quality.width*.6),false)
    if(!active || stage!==frame.stage){
      studio?.dispose();studio=undefined
      active?.dispose()
      active=frame.maze && spec.scene3d
        ? mazeLevel(spec.scene3d,frame.maze,camera,mobile || poster,spec.title,options.artwork,spec.atmosphere,poster)
        : level(spec,frame,camera,mobile,poster,options.artwork)
      stage=frame.stage
    }
    const scene=active.draw(frame,previous,alpha,mode)
    drawn=scene
    if(spec.scene3d?.studio){
      studio??=mountStudio(scene,spec.scene3d.studio)
      const t=frame.stageTick??frame.tick
      studio.update((t+(previous&&previous.stage===frame.stage&&t>0?alpha-1:0))/30)
    }
    finish.render(scene,camera)
    if(navigator.webdriver){
      canvas.dataset.cameraX=String(Math.round(camera.position.x*25))
      canvas.dataset.cameraZ=String(Math.round(camera.position.z*25))
      canvas.dataset.drawCalls=String(renderer.info.render.calls)
      canvas.dataset.triangles=String(renderer.info.render.triangles)
    }
  }
  return {render,toggle(next:Camera){mode=next;canvas.dataset.camera=mode},dispose(){
    if(!poster)redrawForCapture.delete(canvas)
    studio?.dispose()
    active?.dispose()
    if(unsubscribe)unsubscribe()
    finish.dispose()
    // A restart can reuse the canvas. Clear additive particle blending before
    // a fresh renderer establishes its state cache on this WebGL context.
    if(!poster)renderer.resetState()
    renderer.dispose()
    if(poster)renderer.forceContextLoss()
  }}
}

export function renderPoster(canvas:HTMLCanvasElement,spec:WorldSpec,frame:WorldFrame,artwork?:LoadedArtwork){
  const tmp=document.createElement('canvas')
  tmp.width=canvas.width
  const view=createRenderer(tmp,spec,{poster:true,artwork})
  try{
    view.render(frame)
    canvas.getContext('2d')!.drawImage(tmp,0,0,canvas.width,canvas.height)
  }finally{view.dispose()}
}
