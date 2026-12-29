import * as THREE from 'three'
import {mountStudio} from '../../studio3d/render'
import {inspectArena} from '../visualCheck'
import {type Unit,type Point,type Effect,HZ} from '../types'
import {getHero} from '../catalog'
import {sq,towards,point} from '../world'
import {climate,elevation,presets,type Quality} from './climate'
import {drawVision} from './vision'
import {lighting} from './lighting'
import {FrameBudget} from './frameBudget'
import {gpuResolve} from './gpuResolve'
import {bossName,bossRadius} from '../boss'
import {makeTerrain} from './terrain'
import {makeUnitVisual,unitMapId} from './models'
import {waveBatches} from './waveBatches'
import {drawMap} from './minimap'
import {spellFx} from './spellfx'
import {battleCues,snapshot,inCombat} from './cues'
import type {FrostAudio} from './audio'
import {type Round,colors,bound} from './round'
import type {OnlineRound} from './onlineRound'

const standardPitch=490/620
const height={hero:40,tower:58,core:76,neutral:29,creep:20}
const magic:Partial<Record<Effect['kind'],string>>={
  bolt:'#ffe48f',dash:'#44faff',frost:'#8fefff',shield:'#83beff',mend:'#47ffb0',
  poison:'#b1ff3f',blink:'#c38cff',drain:'#ff215c',meteor:'#ff8139',level:'#ffdc72',haste:'#79ffe0',
}
type Actor=ReturnType<typeof makeUnitVisual>&{last:number,action:number;distant:boolean;bounds?:THREE.Box3}
type Label=Point&{h:number;txt:string;t:number;color:string}
type XY=[number,number]

export function mountField(game:Round|OnlineRound,canvas:HTMLCanvasElement,overlay:HTMLCanvasElement,map:HTMLCanvasElement,update:()=>void,sound:FrostAudio,level:Quality,onError?:(error:unknown)=>void){
  const online='seat' in game?game:undefined
  const spectating=online?.seat===null
  const observing=spectating||!!game.source
  const {play}=sound,quality=presets[level]
  let pitch=standardPitch,ratio=1/Math.sqrt(1+pitch*pitch)
  const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches
  const engine=new THREE.WebGLRenderer({canvas,antialias:level==='Medium',alpha:false,powerPreference:'high-performance'})
  const budget=new FrameBudget(level,matchMedia('(pointer:coarse)').matches)
  const gpu=level==='Ultra'?gpuResolve(canvas):undefined
  engine.info.autoReset=false
  const scene=new THREE.Scene()
  scene.background=new THREE.Color('#0a172a')
  const camera=new THREE.OrthographicCamera(-1,1,1,-1,1,1800)
  const lights=lighting(engine,scene,level)
  const land=makeTerrain(scene,game.state,level,game.seed)
  const spells=spellFx(scene)
  const surface=(x:number,z:number)=>elevation(x,z,game.state.spec)
  // The 1,000-unit battlefield is 50 metres wide in Studio. Pin only roots
  // to local elevation, preserving descendants' parent-space transforms.
  const extra=game.state.spec.studio
  function scenery(){
    if(!extra)return
    const space=new THREE.Group()
    space.position.set(500,0,500)
    space.scale.setScalar(20)
    scene.add(space)
    const stage=mountStudio(space,extra,false,{metres:20,ground:(x,z)=>surface(500+20*x,500+20*z)/20})
    return {
      update:stage.update,
      dispose(){stage.dispose();space.removeFromParent()}
    }
  }
  const studio=scenery()
  // A single instanced pass grounds moving units even on integrated GPUs.
  const contact=new THREE.InstancedMesh(new THREE.PlaneGeometry(2,2).rotateX(-Math.PI/2),
    new THREE.ShaderMaterial({
      transparent:true,depthWrite:false,
      vertexShader:'varying vec2 at; void main(){at=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}',
      fragmentShader:'varying vec2 at; void main(){gl_FragColor=vec4(0.008,0.025,0.075,.72*(1.-smoothstep(.2,1.,length(at))));}'
    }),160)
  contact.frustumCulled=false
  const mat=new THREE.Matrix4()
  scene.add(contact)
  const actors=new Map<number,Actor>()
  const waves=waveBatches(scene)
  const seen=new Set<number>()
  const visibleById=new Map<number,Unit>()
  function indexUnits(){
    visibleById.clear()
    for(const u of game.view.units)visibleById.set(u.id,u)
  }
  indexUnits()
  const floating:Label[]=[]
  const ctx=overlay.getContext('2d')!
  const shade=document.createElement('canvas')
  const mist=shade.getContext('2d')!
  let me=game.me
  let localPose:Point|undefined
  let reportedMove=0,reportedAck=-1
  let width=0,h=0,span=1,depth=1,W=1,H=1,scale=1,first=true
  let cx=me.x,cy=me.y,elapsed=game.state.tick/HZ,acc=0,prev=0,frame=0,refresh=true,storedTick=-1
  let cursor:XY|null=null
  const keys=new Set<string>()
  function resize(){
    width=overlay.clientWidth
    h=overlay.clientHeight
    width=Math.max(1,width);h=Math.max(1,h)
    const r=Math.min(devicePixelRatio,quality.dpr,Math.sqrt(quality.pixels/(width*h)))
    // Preserve full-resolution HUD, picking and health bars as the GPU adapts.
    engine.setPixelRatio(r*budget.scale)
    engine.setSize(width,h,false)
    overlay.width=Math.round(width*r)
    overlay.height=Math.round(h*r)
    ctx.setTransform(r,0,0,r,0,0)
    shade.width=Math.ceil(width/5)
    shade.height=Math.ceil(h/5)
    refresh=true
  }
  const observer=new ResizeObserver(resize)
  observer.observe(overlay)
  resize()
  const project=(p:Point,z=0):XY=>[width*.5+(p.x-cx)*scale,h*.5+(p.y-cy-pitch*(z+surface(p.x,p.y)))*ratio*scale]
  function ground([sx,sy]:XY){
    const x=bound(cx+(sx-width*.5)/scale)
    const base=cy+(sy-h*.5)/(scale*ratio)
    let y=base
    for(let i=0;i<5;i++)y=base+pitch*surface(x,y)
    return {x,y:bound(y)}
  }
  function pineAt([x,y]:XY){
    return game.view.terrain.find(t=>{
      if(t.kind!=='tree')return false
      const style=game.state.spec.visualEdits?.['tree-'+t.x+'-'+t.y]
      if(style){
        const [px,py]=project(t,20*style.height+16*style.s[1])
        return ((x-px)/(scale*14*style.s[0]))**2+((y-py)/(scale*19*style.s[1]))**2<1
      }
      if(Math.abs(width*.5+(t.x-cx)*scale-x)>scale*14)return false
      const [px,py]=project(t,16)
      return ((x-px)/(scale*14))**2+((y-py)/(scale*19))**2<1
    })
  }
  // Use the edited silhouette for pointer selection and labels, while
  // retaining the simulation's original combat radius and attack ranges.
  function silhouette(u:Unit){
    const box=actors.get(u.id)?.bounds
    if(!box)return
    const [a,b]=project(u)
    const left=a+box.min.x*scale,right=a+box.max.x*scale
    const top=b+(box.min.z-pitch*box.max.y)*ratio*scale
    const bottom=b+(box.max.z-pitch*box.min.y)*ratio*scale
    return {x:(left+right)/2,y:(top+bottom)/2,top,w:Math.max(12,(right-left)/2),h:Math.max(12,(bottom-top)/2)}
  }
  function enemyAt([x,y]:XY){
    let best=Infinity,pick:Unit|undefined
    for(const u of game.view.units){
      if(!u.hp||u.team===me.team||spectating)continue
      const box=silhouette(u)
      if(box){
        const d=Math.hypot((x-box.x)/box.w,(y-box.y)/box.h)
        if(d<best&&d<1.1){pick=u;best=d}
        continue
      }
      const [a,b]=project(u)
      const dx=x-a,dy=y-b
      const size=Math.max(14,(u.radius+4)*scale)
      const d=Math.hypot(dx,dy+height[u.kind]*.28*scale)/size
      if(d<best&&Math.abs(dx)<size&&dy<size*.68&&dy>-(height[u.kind]*.66*scale+9)){pick=u;best=d}
    }
    return pick
  }
  const events=new AbortController()
  const opt={signal:events.signal}
  const local=(e:PointerEvent):XY=>{
    const r=overlay.getBoundingClientRect()
    return [e.clientX-r.left,e.clientY-r.top]
  }
  overlay.addEventListener('pointerdown',e=>{
    if(game.paused||online?.blocked)return
    overlay.setPointerCapture(e.pointerId)
    cursor=local(e)
    if(e.button===1||e.shiftKey||spectating){game.drag={x:cursor[0],y:cursor[1]};return}
    if(e.button===2&&game.aim>=0)game.aim=-1
    else {
      if(game.aim===-1&&me.hp>0&&!me.stun)play('select',.54)
      const enemy=enemyAt(cursor)
      const tree=!enemy&&game.aim===-1?pineAt(cursor):undefined
      if(game.source)game.focus(ground(cursor))
      else if(tree)game.issue({chop:point(tree)})
      else game.order(ground(cursor),enemy)
    }
    update()
  },opt)
  overlay.addEventListener('pointermove',e=>{
    cursor=local(e)
    if(game.drag&&!game.paused&&!online?.blocked){
      game.focus({x:bound(game.center.x-(cursor[0]-game.drag.x)/scale),y:bound(game.center.y-(cursor[1]-game.drag.y)/(ratio*scale))})
      game.drag={x:cursor[0],y:cursor[1]}
    }
  },opt)
  overlay.addEventListener('lostpointercapture',()=>game.drag=null,opt)
  overlay.addEventListener('pointerleave',()=>cursor=null,opt)
  overlay.addEventListener('contextmenu',e=>e.preventDefault(),opt)
  overlay.addEventListener('wheel',e=>{
    e.preventDefault()
    if(!game.paused&&!online?.blocked)game.zoom=bound(game.zoom*Math.exp(e.deltaY*.001),.62,1.85)
  },{...opt,passive:false})
  map.addEventListener('contextmenu',e=>e.preventDefault(),opt)
  map.addEventListener('pointerdown',e=>{
    if(game.paused||online?.blocked)return
    const r=map.getBoundingClientRect()
    const p={x:bound((e.clientX-r.left)*1000/r.width),y:bound((e.clientY-r.top)*1000/r.height)}
    play('select',.7)
    if(online||game.source||e.button===2||e.shiftKey)game.focus(p)
    else {game.aim=-1;game.order(p);game.resetView()}
    update()
  },opt)
  window.addEventListener('keydown',e=>{
    if(online?.blocked||e.ctrlKey||e.altKey||e.metaKey||(e.target as Element)?.closest?.('input,textarea,select,[contenteditable]'))return
    if(e.key.startsWith('Arrow')){keys.add(e.key);e.preventDefault()}
  },opt)
  window.addEventListener('keyup',e=>keys.delete(e.key),opt)
  window.addEventListener('blur',()=>keys.clear(),opt)

  function adjustCamera(dt:number){
    const opening=!reduced&&!game.source&&game.follow&&'tape' in game&&!game.tape.inputs.size
    const intro=opening?bound((2.5-elapsed)/1.9,0,1):0
    const ease=intro*intro*(3-2*intro)
    const tracking=game.cinema&&!!game.source&&!reduced
    pitch=standardPitch+.79*ease+(tracking?.38+.16*Math.cos(elapsed*.41):0);ratio=1/Math.sqrt(1+pitch*pitch)
    span=bound(width/h*292,255,660)*game.zoom*(1-.64*ease)*(tracking?.75+.12*Math.sin(elapsed*.31):1)
    depth=span*h/width
    W=span;H=depth/ratio
    scale=width/span
    const dx=Number(keys.has('ArrowRight'))-Number(keys.has('ArrowLeft'))
    const dy=Number(keys.has('ArrowDown'))-Number(keys.has('ArrowUp'))
    if((dx||dy)&&!online?.blocked)game.focus({x:bound(cx+dx*dt*320),y:bound(cy+dy*dt*320)})
    if(game.follow){
      const smooth=first?1:1-Math.exp(-dt*8)
      const actor=tracking?game.view.units.find(u=>u.kind==='hero'&&u.hp>0&&u.windup?.kind&&sq(u,me)<160**2)??me:localPose??me
      const targetX=bound(actor.x+(tracking?Math.cos(elapsed*.47)*34:0),Math.min(500,W*.32),Math.max(500,1000-W*.32))
      const targetY=bound(actor.y-pitch*(surface(actor.x,actor.y)+12*ease)+H*(h<530?.10:.044),Math.min(500,H*.31),Math.max(500,1000-H*.22))
      game.center={x:cx+(targetX-cx)*smooth,y:cy+(targetY-cy)*smooth}
    }
    first=false
    cx=game.center.x;cy=game.center.y
    if(!reduced){const j=spells.shake();cx+=j.x;cy+=j.y}
    camera.left=-span/2;camera.right=span/2;camera.top=depth/2;camera.bottom=-depth/2
    camera.position.set(cx,790*ratio,cy+790*pitch*ratio)
    camera.lookAt(cx,0,cy)
    camera.updateProjectionMatrix()
  }
  function updateActors(dt:number){
    waves.begin(camera)
    seen.clear()
    const visible=game.view.units
    contact.count=0
    for(const u of visible){
      if(!u.hp&&(u.kind!=='hero'||!actors.has(u.id)||actors.get(u.id)?.expired()))continue
      const {visualEdits,meshEdits}=game.state.spec
      const id=(visualEdits||meshEdits)&&unitMapId(u,game.state.spec)
      const padding=id&&(visualEdits?.[id]||meshEdits?.[id])?380:0
      if(Math.abs(u.x-cx)>span/2+55+padding||Math.abs(u.y-cy)>H/2+90+padding)continue
      seen.add(u.id)
      let obj=actors.get(u.id)
      const distant=u.kind==='hero'&&u!==me&&budget.distant(height.hero*scale*ratio, obj?.distant)
      if(obj&&obj.distant!==distant&&u.hp>0){
        obj.root.removeFromParent();obj.dispose();obj=undefined
      }
      if(!obj){
        obj={...makeUnitVisual(u,game.state.spec,distant,!!quality.post),action:0,last:0,distant}
        actors.set(u.id,obj)
        const facing=obj.facing??obj.root
        facing.rotation.y=u.team?-Math.PI/4:Math.PI*.75
        if(obj.facing||id&&game.state.spec.meshEdits?.[id])obj.bounds=new THREE.Box3().setFromObject(obj.root)
        obj.root.position.set(u.x,0,u.y)
        if(!obj.waveMesh)scene.add(obj.root)
      }
      const root=obj.facing??obj.root,pos=obj.root.position
      const target=u===me&&localPose?localPose:u
      const dx=target.x-pos.x,dz=target.y-pos.z,moving=dx*dx+dz*dz>(target===u?1:.01)
      const smooth=dx*dx+dz*dz>120**2?1:1-Math.exp(-dt*19)
      // The predicted pose already includes the reconciliation blend. Applying
      // the remote actors' lag filter here would delay local input a second time.
      if(target!==u){pos.x=target.x;pos.z=target.y}
      else{pos.x+=dx*smooth;pos.z+=dz*smooth}
      pos.y=surface(pos.x,pos.z)
      const radius=u.radius*(u.kind==='creep'?1.55:1.65)
      if(contact.count<160)contact.setMatrixAt(contact.count++,mat.makeScale(radius,1,radius*.78).setPosition(pos.x+radius*.15,pos.y+.14,pos.z-radius*.2))
      if(u.attackCd>obj.last)obj.action=1
      else obj.action=Math.max(0,obj.action-3.1*dt)
      obj.last=u.attackCd
      if(u.speed){
        const projectile=obj.action&&game.view.projectiles.find(q=>q.from===u.id)
        const foe=obj.action&&visibleById.get(projectile?projectile.target:u.target)
        const posing=u===me&&!reduced&&!game.source&&'tape' in game&&!game.tape.inputs.size&&elapsed<2.5
        const goal=posing?.14+2.21*bound((elapsed-1.25)/1.12,0,1):u.windup?Math.atan2(u.windup.aim.x-u.x,u.windup.aim.y-u.y):foe&&obj.action?Math.atan2(foe.x-u.x,foe.y-u.y):moving?Math.atan2(dx,dz):root.rotation.y
        if(posing&&elapsed<.5)root.rotation.y=goal
        const diff=goal-root.rotation.y
        root.rotation.y+=Math.atan2(Math.sin(diff),Math.cos(diff))*smooth
      }
      obj.pose(elapsed,moving,obj.action,{unit:u,tick:game.state.tick+acc*HZ,ground:surface,intro:reduced?0:Math.max(0,1-elapsed/2)})
      if(obj.waveMesh)waves.add(obj.waveMesh)
    }
    waves.flush()
    contact.instanceMatrix.needsUpdate=true
    for(const [id,a] of actors)if(!seen.has(id)){a.root.removeFromParent();a.dispose();actors.delete(id)}
  }
  let fogX=NaN,fogY=NaN,fogScale=NaN,fogPitch=NaN
  function fog(){
    if(spectating||!game.state.spec.fog||game.state.winner!==null)return
    if(refresh||storedTick!==game.state.tick||cx!==fogX||cy!==fogY||scale!==fogScale||pitch!==fogPitch){
      drawVision(mist,game.view,project,scale,ratio,me.team)
      fogX=cx;fogY=cy;fogScale=scale;fogPitch=pitch
    }
    ctx.globalAlpha=.55
    ctx.drawImage(shade,0,0,width,h)
    ctx.globalAlpha=1
  }
  function ring(p:Point,r:number,c:string,line=1.8,fill=false){
    ctx.beginPath()
    const segments=r>45?64:32
    for(let i=0;i<segments;i++){
      const a=i*2*Math.PI/segments
      ctx.lineTo(...project({x:p.x+Math.cos(a)*r,y:p.y+Math.sin(a)*r}))
    }
    ctx.closePath()
    ctx.strokeStyle=c;ctx.lineWidth=line;ctx.stroke()
    if(fill){ctx.fillStyle=c+'28';ctx.fill()}
  }
  function text(t:string,x:number,y:number,col:string,size=12){
    ctx.textAlign='center';ctx.font='bold '+size+'px Outfit, sans-serif'
    ctx.strokeStyle='#041325';ctx.lineWidth=3;ctx.lineJoin='round'
    ctx.strokeText(t,x,y);ctx.fillStyle=col;ctx.fillText(t,x,y)
  }
  const plates:XY[]=[]
  let relocated=0,inspectAt=10
  function bars(u:Unit){
    const ally=spectating||u.team===me.team,hero=u.kind==='hero'
    if(!hero&&u.kind==='creep'&&u.hp===u.maxHp&&u.id!==me.target)return
    const box=silhouette(u)
    const [x,top]=box?[box.x,box.top-5]:project(u===me&&localPose?localPose:u,u.boss?66:height[u.kind]+5)
    if(u.boss)text(bossName(game.state.spec)+(u.hp<u.maxHp*.4?' · Enraged':''),x,top-6,'#ffe7ac',12)
    let y=top
    const wide=hero?(width<900?47:68):u.boss?96:u.kind==='core'?96:u.kind==='tower'?72:u.kind==='neutral'?42:26
    if(hero){
      for(let i=0;i<8&&plates.some(([a,b])=>Math.abs(a-x)<wide+20&&Math.abs(y-b)<30);i++){
        y=top-(i+1)*31
        if(y<24)y=top+(i+1)*31
      }
      if(y!==top)relocated++
      plates.push([x,y])
      if(y<top){
        ctx.strokeStyle=colors[u.team]+'a0';ctx.lineWidth=1
        ctx.beginPath();ctx.moveTo(x,y+10);ctx.lineTo(x,top+3);ctx.stroke()
      }
    }else if(u.hp===u.maxHp&&plates.some(([a,b])=>Math.abs(a-x)<wide/2+46&&Math.abs(y-b)<22))return
    const tall=hero?6:u.kind==='creep'?3:5
    const left=x-wide*.5
    const color=!spectating&&u.id===me.id?'#bdff70':colors[u.team]
    ctx.fillStyle='#061225ed';ctx.fillRect(left-2,y-2,wide+4,tall+(hero?7:4))
    ctx.fillStyle=color;ctx.fillRect(left,y,wide*u.hp/u.maxHp,tall)
    if(hero){
      ctx.fillStyle='#69abff';ctx.fillRect(left,y+tall+1,wide*u.mana/u.maxMana,2)
      ctx.fillStyle='#0c1927';ctx.fillRect(left-16,y-4,16,15)
      text(''+u.level,left-8,y+7,'#ffe499',10)
      const debuff=u.stun?'STUN':u.slow?'SLOW':u.poison?'VENOM':u.shield?'SHIELD':u.haste?'HASTE':''
      const label=getHero(game.state.spec,u.hero)!.name
      text(debuff||(label.length>11?label.slice(0,10)+'…':label),x,y-5,debuff?'#ffdf75':ally?'#f6ffff':'#ffb69e',width<900?10:12)
    }
  }
  function draw(){
    ctx.clearRect(0,0,width,h)
    fog()
    const hover=cursor&&enemyAt(cursor)
    const tree=cursor&&!hover&&game.aim<0&&!observing&&game.view.advanced?pineAt(cursor):undefined
    overlay.style.cursor=game.drag?'grabbing':spectating?'grab':game.aim!==-1?'crosshair':hover||tree?'pointer':'default'
    if(tree||!spectating&&me.chop){
      const p=tree||me.chop!
      ring(p,15,'#ffd478',2)
      text(me.chop?'Chopping':'Chop tree',...project(p,53),'#ffdd8b')
    }
    for(const burst of game.view.advanced?.bursts??[]){
      const t=bound((game.state.tick+acc*HZ-burst.start)/(burst.until-burst.start),0,1)
      const ink=burst.team?'#ff583f':'#52ece5'
      ring(burst,burst.radius,ink,2,true)
      ring(burst,burst.radius*t,ink,3)
    }
    for(const t of game.view.terrain)if(t.kind==='shop')text('◆  SHOP',...project(t,40),'#ffcf74')
    if(!spectating&&me.hp>0){
      const pos=actors.get(me.id)?.root.position
      if(pos)ring({x:pos.x,y:pos.z},16+Math.sin(elapsed*3)*.6,'#c3ff86',1.8)
      if(me.goal){
        ctx.setLineDash([3,6]);ctx.beginPath();ctx.moveTo(...project(localPose??me))
        for(const p of [...(me.route??[])].reverse())ctx.lineTo(...project(p))
        ctx.lineTo(...project(me.goal));ctx.lineWidth=1.7;ctx.strokeStyle='#d1ff9a99';ctx.stroke();ctx.setLineDash([])
        ring(me.goal,5,'#d0ff88')
      }
      if(game.marker&&game.marker.until>game.state.tick)ring(game.marker,(game.marker.until-game.state.tick)*2.6,'#bcff8d',2)
      if(game.aim>=0){
        const a=game.hero.abilities[game.aim]
        ring(localPose??me,a.range,'#a0fcff',1.5,true)
        if(cursor&&a.target==='point')ring(towards(me,ground(cursor),a.range),a.radius||10,'#fce780',2,true)
      }
    }
    for(const u of game.view.units)if(actors.has(u.id)&&u.hp){
      if(u.boss){
        ring(u,u.radius+2,'#e5a0ff',2)
        if(u.windup){
          const w=u.windup
          const amount=bound((game.state.tick+acc*HZ-w.start)/(w.until-w.start),0,1)
          ring(w.aim,bossRadius,'#ff654d',2,true)
          ring(w.aim,bossRadius*amount,'#ffc779',3)
        }
      }
      if(u.windup&&u.kind==='hero'){
        const w=u.windup,amount=bound((game.state.tick+acc*HZ-w.start)/(w.until-w.start),0,1)
        ctx.save();ctx.setLineDash([5,5]);ctx.beginPath()
        ctx.moveTo(...project(u,12));ctx.lineTo(...project(w.aim,12))
        ctx.strokeStyle=colors[u.team];ctx.lineWidth=1.8;ctx.stroke();ctx.restore()
        ring(u,12+6*amount,colors[u.team],2)
      }
      if(!spectating&&(hover===u||u.id===me.target))ring(u,u.radius+3,'#ff5745',2.5,true)
      if(!spectating&&u.kind==='tower'&&u.team!==me.team&&(sq(u,me)<(u.range+42)**2||hover===u))ring(u,u.range,'#fb735b',1.2)
      if(u.shield)ring(u,18,'#7ed3ff',2.6,true)
      if(u.haste)ring(u,13,'#7bffc0')
    }
    ctx.save()
    ctx.globalCompositeOperation='lighter'
    for(const q of game.view.projectiles){
      const target=q.aim??visibleById.get(q.target)
      const pos=target?towards(q,target,q.speed*acc):q
      const z=13+(q.height??0)
      const [x,y]=project(pos,z)
      if(x<-90||x>width+90||y<-90||y>h+90)continue
      const tint=q.kind&&magic[q.kind]||colors[q.team]
      ctx.strokeStyle=ctx.shadowColor=tint;ctx.shadowBlur=budget.limited?0:8;ctx.lineWidth=q.kind?4:2
      if(target&&!budget.limited&&!reduced){
        const [tx,ty]=project(target,z)
        const d=Math.hypot(tx-x,ty-y)||1
        const length=Math.min(q.kind?58:26,q.speed*.12*scale)
        const dx=(tx-x)/d,dy=(ty-y)/d
        const tail=ctx.createLinearGradient(x-dx*length,y-dy*length,x,y)
        tail.addColorStop(0,tint+'00');tail.addColorStop(.73,tint+'ae');tail.addColorStop(1,'white')
        ctx.fillStyle=tail;ctx.beginPath()
        const w=q.kind?4:2
        ctx.moveTo(x-dy*w,y+dx*w)
        ctx.lineTo(x-dx*length,y-dy*length)
        ctx.lineTo(x+dy*w,y-dx*w);ctx.fill()
      }else{ctx.beginPath();ctx.moveTo(...project(q,z));ctx.lineTo(x,y);ctx.stroke()}
      ctx.fillStyle='#fff';ctx.beginPath();ctx.arc(x,y,q.kind?4.5:2.9,0,7);ctx.fill()
    }
    for(const e of game.view.effects){
      const c=magic[e.kind]??colors[e.team]
      const f=1-bound((e.ttl-acc*HZ)/(e.kind==='attack'?3:6),0,1)
      const [x,y]=project(e,12)
      const r=e.radius*scale*(.25+f*.8)
      if(x<-r-150||x>width+r+150||y<-r-150||y>h+r+150)continue
      ctx.globalAlpha=1-f
      ctx.shadowColor=c;ctx.shadowBlur=budget.limited?0:8
      ctx.strokeStyle=c;ctx.lineWidth=3
      if(e.kind!=='attack')ring(e,r/scale,c,3,true)
      ctx.beginPath()
      if(sq(e,e.from)>1&&f<.6&&e.kind!=='attack'){ctx.moveTo(...project(e.from,15));ctx.lineTo(x,y)}
      if(e.kind==='meteor'||e.kind==='level'){ctx.moveTo(x,y-108);ctx.lineTo(x,y)}
      const count=e.kind==='attack'?5:12
      for(let i=0;i<count;i++){
        const a=i/count*6.283+f,dx=Math.cos(a)*r,dy=Math.sin(a)*r*.74
        ctx.moveTo(x+dx*.58,y+dy*.58);ctx.lineTo(x+dx,y+dy-f*13)
      }
      ctx.stroke()
    }
    ctx.restore()
    plates.length=0
    const units=game.view.units.filter(u=>u.hp&&actors.has(u.id))
    for(const u of units.filter(u=>u.kind==='hero').sort((a,b)=>b.y-a.y))bars(u)
    for(const u of units)if(u.kind!=='hero')bars(u)
    for(let i=floating.length-1;i>=0;i--){
      const v=floating[i],f=elapsed-v.t
      if(f>.85){floating.splice(i,1);continue}
      const [x,y]=project(v,v.h)
      ctx.globalAlpha=Math.min(1,(.85-f)*3)
      text(v.txt,x+15,y-f*53,v.color,14)
    }
    const {storm,wind,weather}=climate(game.state.tick+acc*HZ,game.seed,game.state.spec)
    const count=reduced||weather==='clear'?0:quality.flakes*budget.scale*(.3+storm*1.5)
    const sparks=weather==='sparks'||weather==='ash'
    ctx.fillStyle=ctx.strokeStyle=weather==='rain'?'#a9dfff':weather==='sand'?'#ffc57e':
      weather==='ash'?'#ff924a':weather==='sparks'?'#6cfffc':'#e8ffff'
    ctx.lineWidth=1
    // Draw the seven opacity bands as paths instead of issuing a separate
    // canvas fill/stroke and state change for every particle.
    for(let band=0;band<7&&band<count;band++){
      ctx.globalAlpha=.2+.48*((band*19)%7)/7
      ctx.beginPath()
      for(let i=band;i<count;i+=7){
        const x=(i*6163+elapsed*(weather==='sand'?131:17)+Math.sin(i+elapsed)*7+wind*57)%(width+10)
        const y=(i*491+elapsed*(weather==='rain'?310+i%155:14+i%39))%(h+10)
        if(weather==='rain'){ctx.moveTo(x,y);ctx.lineTo(x-3*wind,y+10)}
        else{
          const at=sparks?h-y:y,r=.55+(i%5)*.29
          ctx.moveTo(x+r,at);ctx.arc(x,at,r,0,7)
        }
      }
      if(weather==='rain')ctx.stroke()
      else ctx.fill()
    }
    ctx.globalAlpha=1
  }
  function tick(){
    const gold=me.gold
    const audioFrame=snapshot(game.view,me)
    const step={x:me.x,y:me.y,alive:me.hp>0,level:me.level,kills:me.kills}
    const before=game.view.units.map(u=>({u,hp:u.hp}))
    game.advance()
    me=game.me
    indexUnits()
    battleCues(audioFrame,game,play,spectating)
    sound.pressure(game.state.tick,spectating?game.view.effects.length>0:inCombat(game))
    if(!spectating)sound.movement(game,step)
    for(const e of game.view.effects)if(e.combo&&!audioFrame.effects.has(e))
      floating.push({x:e.x,y:e.y,h:53,t:elapsed,txt:e.combo,color:'#ffd47f'})
    for(const {u,hp} of before){
      if(!spectating&&u.id!==me.id&&u.team===me.team)continue
      const after=visibleById.get(u.id)
      if(!after||hp<=after.hp||!actors.has(u.id))continue
      floating.push({...pointOf(u),t:elapsed,color:!spectating&&u.id===me.id?'#ff8d82':'#fff8d9',h:height[u.kind]+14,txt:'−'+Math.ceil(hp-after.hp)})
    }
    if(!spectating&&me.gold-gold>5)floating.push({...pointOf(me),t:elapsed,color:'#ffe182',h:42,txt:'+'+(me.gold-gold)+'g'})
    update()
  }
  function loop(now:number){
    try{paint(now)}catch(error){
      if(onError){onError(error);return}
      throw error
    }
    frame=requestAnimationFrame(loop)
  }
  function paint(now:number){
    const dt=Math.min(.32,(now-(prev||now))/1000);prev=now
    if(game.paused&&!refresh&&storedTick===game.state.tick){budget.idle();return}
    const oldScale=budget.scale
    const metrics=budget.sample(now)
    if(oldScale!==budget.scale)resize()
    if(online){
      // Only a new room packet can advance a frame. Render interpolation is
      // capped to one tick so a stalled socket never invents a projectile hit.
      if(online.ready){tick();acc=0}
      else acc=Math.min(1/(online.state.hz??HZ),acc+dt)
      localPose=online.motion?.sample(now)
      elapsed=online.state.tick/HZ+acc
      if(refresh||storedTick!==online.state.tick)canvas.dataset.tick=String(online.state.tick)
    }else if(!game.paused){
      acc+=dt*game.speed;elapsed+=dt*game.speed
      while(acc>=1/HZ&&!game.paused){acc-=1/HZ;tick()}
    }
    adjustCamera(dt)
    studio?.update(elapsed)
    updateActors(dt)
    land.viewport(cx,cy,W,H)
    land.animate(elapsed,climate(game.state.tick+acc*HZ,game.seed,game.state.spec).wind,game.state.terrain,game.view)
    spells.show(game.view,Math.min(1,acc*HZ),game.center,Math.max(W,H)*.59+70,budget.limited||reduced)
    engine.info.reset()
    lights.render(game.view,camera,game.center,acc*HZ,game.seed,budget.shadowStride,budget.limited)
    const resolved=gpu?.present(!budget.limited)
    if(metrics||refresh||!canvas.dataset.backend){
      Object.assign(canvas.dataset,{
        backend:resolved?'webgl2+webgpu':'webgl2',fps:budget.fps.toFixed(1),frameMs:budget.frameMs.toFixed(2),
        p95Ms:budget.p95Ms.toFixed(2),pixelRatio:engine.getPixelRatio().toFixed(3),
        drawCalls:String(engine.info.render.calls),triangles:String(engine.info.render.triangles),
        scale:String(budget.scale),target:String(budget.target),lodCount:String([...actors.values()].filter(o=>o.distant).length)
      })
    }
    relocated=0
    draw()
    if(online){
      if(refresh||!canvas.dataset.hz)canvas.dataset.hz=String(online.state.hz??HZ)
      const ack=online.motion?.ack??0,move=online.motion?.pendingMove??0
      if(ack!==reportedAck)canvas.dataset.ack=String(reportedAck=ack)
      if(move&&move!==reportedMove&&localPose&&sq(me,localPose)>.001){
        canvas.dataset.predicted=String(reportedMove=move)
      }
    }
    if(import.meta.env.MODE==='qa'&&!online)Object.assign(canvas.dataset,{tick:game.state.tick,heroX:me.x,heroY:me.y})
    if(!online&&!game.source&&game.state.tick>=inspectAt){
      inspectArena(game.state.spec,canvas,overlay,game.state.tick,relocated)
      inspectAt=game.state.tick+(game.state.tick<36?24:160)
    }
    if(refresh||storedTick!==game.state.tick)drawMap(map,game.view,game.center,W,H,spectating?null:me.id)
    storedTick=game.state.tick;refresh=false
  }
  frame=requestAnimationFrame(loop)
  return ()=>{
    cancelAnimationFrame(frame);observer.disconnect();events.abort()
    studio?.dispose()
    waves.dispose()
    for(const a of actors.values())a.dispose()
    contact.dispose();contact.geometry.dispose();contact.material.dispose()
    gpu?.dispose();lights.dispose();spells.dispose();land.dispose();scene.clear();engine.dispose()
  }
}

function pointOf(u:Unit){return {x:u.x,y:u.y}}
