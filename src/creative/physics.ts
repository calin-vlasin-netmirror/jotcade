import { clamp, EYE, free, HEIGHT, intersection, navigation, RADIUS, round, solid, unobstructed, wall, wallHit, type Body } from './collision'
import { decode, encode, HZ, MAX_TICKS, pack, validCreativeTape, type CreativeInput } from './tape'
import type { Command, CreativeProject, GameEvent, SceneFile } from './types'
import { compileScripts } from './vm'
import { effectsOf } from './sceneTools'
import { pushCover } from './scenePhysics'
export { validCreativeTape, type CreativeInput } from './tape'

export const degree=Math.PI/180, MAGAZINE=16
export type CreativeState={
  scene:string;tick:number;entered:number;status:'running'|'won'|'lost';score:number
  x:number;y:number;z:number;yaw:number;pitch:number;vy:number;speed:number
  hp:number;ammo:number;reserve:number;kills:number;reload:number;shotAt:number;hurtAt:number
  variables:Record<string,number>;entities:Body[];focus:string;message:string;until:number
  cue:string;cueAt:number
  weapon?:'pistol'|'automatic';music?:'battle'
}

function level(scene:SceneFile){
  const entities:Body[]=scene.entities.map((e,i)=>({
    ...e,hp:Math.max(1,e.hp),visible:true,open:false,seen:false,alert:false,
    alertUntil:-1,hitAt:-100,shotAt:-100,patrol:i%2?1:-1,
  }))
  // Retain the solid *kinds* even while hidden or open. AI-created walls
  // participate instantly when a script makes one solid again.
  const barriers=entities.filter(solid)
  return {scene,entities,barriers,guards:entities.filter(e=>e.kind==='guard'),
    triggers:entities,nav:navigation(scene,barriers)}
}

// The interpreter can only issue SDK effects. It never gets the live player,
// renderer or browser objects. A second budget bounds cascades such as an
// enter rule immediately travelling back to the previous scene.
export type CreativeSnapshot={
  state:Omit<CreativeState,'entities'>;bodies:Body[][];touch:string[];prior:number
}
export function createCreative(project:CreativeProject,resume='',verified?:CreativeSnapshot){
  if(!validCreativeTape(resume))throw Error('Invalid Creative input recording')
  const run=compileScripts(project)
  const movable=effectsOf(project).push
  const levels=project.scenes.map(level)
  let active=levels[0]
  const lookup=new Map(levels.flatMap(l=>l.entities.map(e=>[e.id,{e,level:l}] as const)))
  const state:CreativeState={
    tick:0,entered:0,scene:active.scene.id,status:'running',score:0,
    ...active.scene.spawn,y:0,yaw:active.scene.spawn.yaw*degree,pitch:0,vy:0,speed:3.3,
    hp:100,ammo:MAGAZINE,reserve:64,kills:0,reload:0,shotAt:-100,hurtAt:-100,
    variables:Object.create(null),entities:active.entities,focus:'',message:'',until:0,cue:'',cueAt:-100,
  }
  const s=state, touch=new Set<string>()
  let tape=resume,prior=0,visits=0,budget=0,depth=0,sceneChange=0
  const uses=new Set<string>(),touches=new Set<string>()
  for(const f of project.scripts)for(const line of f.source.split('\n')){
    const m=/^\s*on\s+(use|touch)\s*(\w+|\*)?/.exec(line)
    if(m)(m[1]==='use'?uses:touches).add(!m[2] || m[2]==='if'?'*':m[2])
  }
  if(!uses.has('*')&&!touches.has('*')){
    for(const l of levels)l.triggers=l.entities.filter(e=>e.kind==='hazard'||uses.has(e.id)||touches.has(e.id))
  }
  function cue(name:string){s.cue=name;s.cueAt=s.tick}
  function enter(id:string){
    const to=levels.find(l=>l.scene.id===id)!
    active=to
    sceneChange++
    touch.clear()
    s.scene=id;s.entered=s.tick;s.entities=to.entities
    s.x=to.scene.spawn.x;s.z=to.scene.spawn.z;s.y=0
    s.yaw=to.scene.spawn.yaw*degree;s.pitch=s.vy=0
    s.focus=''
    emit('enter',id)
  }
  function warp(x:number,z:number,y=0){
    if(!free(active.scene.map,active.barriers,x,y,z))return
    s.x=x;s.y=y;s.z=z;s.vy=0
  }
  function hurt(amount:number){
    if(!amount)return
    s.hp=Math.max(0,s.hp-amount)
    s.hurtAt=s.tick
    emit('hurt')
    if(s.hp===0&&s.status==='running')s.status='lost'
  }
  function damage(e:Body,amount:number){
    if(!e.visible || e.hp<=0 || !amount)return
    e.hp=Math.max(0,e.hp-amount)
    e.hitAt=s.tick
    if(!e.hp){
      e.visible=false
      if(e.kind==='guard'){
        s.kills++
        s.score+=100
        emit('kill',e.id)
      }else if(e.kind==='glass')cue('glass')
    }
  }
  function command({effect,target,value}:Command){
    const n=Number(value)
    switch(effect){
      case 'win':s.status='won';s.score+=500;cue('win');return
      case 'lose':s.status='lost';return
      case 'goto':enter(target);return
      case 'message':s.message=value;s.until=s.tick+4*HZ;return
      case 'sound':cue(value);return
      case 'weapon':s.weapon=value==='pistol'?'pistol':'automatic';return
      case 'music':
        if(value==='battle')s.music=value
        else delete s.music
        return
      case 'heal':s.hp=Math.min(100,s.hp+n);return
      case 'ammo':s.reserve=Math.min(999,s.reserve+n);return
    }
    if(target==='player'){
      if(effect==='damage')hurt(n)
      if(effect==='speed')s.speed=n
      if(effect==='move'){
        const [x,z]=value.split(',').map(Number)
        warp(x,z)
      }
      return
    }
    const {e,level:l}=lookup.get(target)!
    switch(effect){
      case 'teleport':if(l===active)warp(e.x,e.z,e.y);return
      case 'speed':e.speed=n;return
      case 'alert':e.alert=true;e.alertUntil=s.tick+8*HZ;return
      case 'color':e.color=value;return
      case 'open':e.open=true;break
      case 'close':e.open=false;break
      case 'hide':case 'destroy':e.visible=false;touch.delete(e.id);break
      case 'spawn':case 'show':
        e.visible=true
        if(!e.hp)e.hp=Math.max(1,l.scene.entities.find(src=>src.id===e.id)!.hp)
        break
      case 'damage':damage(e,n);break
      case 'move':{
        const [x,z]=value.split(',').map(Number)
        if(wall(l.scene.map,x,z))return
        if(l===active && e.kind==='platform' && Math.abs(s.y-e.y-e.height)<1e-5 &&
           Math.abs(s.x-e.x)<e.width/2+RADIUS && Math.abs(s.z-e.z)<e.depth/2+RADIUS)
          warp(x+s.x-e.x,z+s.z-e.z,s.y)
        e.x=x;e.z=z
        break
      }
    }
    l.nav.invalidate()
  }
  function emit(event:GameEvent,id=''){
    if(s.status!=='running')return
    if(++visits>256||++depth>12)throw Error('Too many linked Creative events')
    const actions=run({event,id,scene:s.scene,health:s.hp,ammo:s.ammo+s.reserve,kills:s.kills,
      seconds:Math.floor(s.tick/HZ)},s.variables)
    if((budget+=actions.length)>1024)throw Error('Creative command budget exceeded')
    for(const a of actions){
      if(s.status!=='running')break
      command(a)
    }
    depth--
  }
  function move(bits:number){
    const turn=(bits<<19)>>25,look=(bits<<12)>>25
    s.yaw=(s.yaw+turn*degree/2)%(2*Math.PI)
    s.pitch=clamp(s.pitch+look*degree/2,-1.39,1.39)
    const forward=(bits<<29)>>29,right=(bits<<26)>>29
    const speed=s.speed/(HZ*Math.max(3,Math.hypot(forward,right)))
    const dx=(forward*Math.sin(s.yaw)+right*Math.cos(s.yaw))*speed
    const dz=(right*Math.sin(s.yaw)-forward*Math.cos(s.yaw))*speed
    const steps=Math.max(1,Math.ceil(Math.hypot(dx,dz)/.12))
    for(let i=0;i<steps && (dx||dz);i++){
      const x=round(s.x+dx/steps),z=round(s.z+dz/steps)
      if(free(active.scene.map,active.barriers,x,s.y,s.z))s.x=x
      else if(pushCover(active.scene.map,s.entities,active.barriers,movable,'x',s,x-s.x)){s.x=x;active.nav.invalidate()}
      if(free(active.scene.map,active.barriers,s.x,s.y,z))s.z=z
      else if(pushCover(active.scene.map,s.entities,active.barriers,movable,'z',s,z-s.z)){s.z=z;active.nav.invalidate()}
    }
    let bottom=0,top=Infinity
    for(const e of active.barriers){
      if(!solid(e) || Math.abs(e.x-s.x)>=RADIUS+e.width/2 || Math.abs(e.z-s.z)>=RADIUS+e.depth/2)continue
      if(e.y+e.height<=s.y+1e-5)bottom=Math.max(bottom,e.y+e.height)
      if(e.y>=s.y+HEIGHT)top=Math.min(top,e.y-HEIGHT)
    }
    if(bits&~prior&1<<21 && s.y<=bottom+1e-5 && s.vy<=0){
      s.vy=5.4
      emit('jump')
    }
    s.vy-=15/HZ
    s.y=clamp(round(s.y+s.vy/HZ),bottom,top)
    if(s.y===bottom||s.y===top)s.vy=0
  }
  function combat(bits:number){
    const fire=bits&1<<20
    if(s.reload){
      if(--s.reload===0){
        const amount=Math.min(MAGAZINE-s.ammo,s.reserve)
        s.ammo+=amount;s.reserve-=amount
        emit('reload')
      }
      return
    }
    if(((bits&1<<23)||(!s.ammo&&fire))&&s.reserve&&s.ammo<MAGAZINE){
      s.reload=25
      return
    }
    // The shared magazine, reload and cooldown survive weapon pickups. Projects
    // with no scripted weapon retain the original five-tick blaster cadence.
    const interval=s.weapon==='automatic'?3:s.weapon==='pistol'?9:5
    if(!fire||s.tick-s.shotAt<interval||!s.ammo)return
    s.shotAt=s.tick;s.ammo--
    const eye={x:s.x,y:s.y+EYE,z:s.z}
    const v={x:Math.sin(s.yaw)*Math.cos(s.pitch),y:Math.sin(s.pitch),z:-Math.cos(s.yaw)*Math.cos(s.pitch)}
    let distance=wallHit(active.scene.map,eye,v,96),target:Body|undefined
    for(const e of s.entities){
      if(!e.visible || e.open || (!solid(e)&&e.kind!=='guard'&&e.kind!=='switch'&&e.kind!=='orb'))continue
      const hit=intersection(eye,v,e)
      if(hit<distance){target=e;distance=hit}
    }
    emit('shoot',target?.id)
    if(target && (target.kind==='guard'||target.kind==='glass')){
      if(target.kind==='glass')active.nav.invalidate()
      damage(target,1)
    }
  }
  function interact(bits:number){
    let best=Infinity,focus=''
    const eye={x:s.x,y:s.y+EYE,z:s.z}
    const start=sceneChange
    for(const e of active.triggers){
      if(!e.visible || e.open){touch.delete(e.id);continue}
      const dx=e.x-s.x,dz=e.z-s.z
      const gap=Math.hypot(Math.max(0,Math.abs(dx)-e.width/2),Math.max(0,Math.abs(dz)-e.depth/2))
      const near=gap<=Math.max(.24,e.radius)&&s.y+HEIGHT+e.radius>=e.y&&s.y<=e.y+e.height+e.radius
      const usable=(uses.has(e.id)||uses.has('*'))&&gap<=Math.max(1.15,e.radius)
      if(!(near||usable)||!unobstructed(active.scene,active.barriers,eye,e)){touch.delete(e.id);continue}
      if(near){
        if(!touch.has(e.id)){
          touch.add(e.id)
          emit('touch',e.id)
          if(sceneChange!==start||s.status!=='running')return
        }
        if(e.kind==='hazard'&&e.visible&&s.tick-s.hurtAt>=HZ)hurt(10)
      }else touch.delete(e.id)
      if(usable&&e.visible&&!e.open){
        const d=Math.hypot(dx,dz)
        const front=(dx*Math.sin(s.yaw)-dz*Math.cos(s.yaw))/Math.max(.01,d)
        const score=gap+.55*(1-front)
        if((front>.15 || gap<.4)&&score<best){best=score;focus=e.id}
      }
    }
    s.focus=focus
    if(focus && bits&~prior&1<<22)emit('use',focus)
  }
  function guard(e:Body){
    const dx=s.x-e.x,dz=s.z-e.z,d=Math.sqrt(dx*dx+dz*dz)
    const sees=d<=Math.max(7,e.radius) && (d<=1.25 || e.alert || e.hitAt===s.tick ||
      dx*Math.sin(e.yaw*degree)-dz*Math.cos(e.yaw*degree)>.38*d) &&
      unobstructed(active.scene,active.barriers,{x:s.x,y:s.y+EYE,z:s.z},e)
    if(sees){
      e.alertUntil=s.tick+HZ*5
      e.alert=true
      if(!e.seen){
        e.shotAt=Math.max(e.shotAt,s.tick-8)
        const start=sceneChange
        emit('see',e.id)
        if(sceneChange!==start||!e.visible||s.status!=='running')return
      }
      if(s.tick-e.shotAt>=42 && s.tick-s.hurtAt>=9){
        e.shotAt=s.tick
        hurt(8)
      }
    }
    e.seen=sees
    e.alert=s.tick<e.alertUntil
    if(sees)e.yaw=Math.atan2(dx,-dz)/degree
    if(!e.speed || (sees&&d<1.1))return
    if(e.alert && !sees){
      const next=active.nav.next(s,e)
      if(!next)return
      e.yaw=Math.atan2(next.x-e.x,e.z-next.z)/degree
    }
    const speed=Math.min(.13,e.speed/HZ)*(e.alert?1:.5)
    const x=round(e.x+Math.sin(e.yaw*degree)*speed),z=round(e.z-Math.cos(e.yaw*degree)*speed)
    if(free(active.scene.map,active.barriers,x,e.y,z)){e.x=x;e.z=z}
    else if(!e.alert)e.yaw=(e.yaw+90*e.patrol)%360
  }
  function tick(bits:number){
    visits=budget=0
    s.tick++
    const start=sceneChange
    move(bits)
    if(sceneChange===start&&s.status==='running')combat(bits)
    if(sceneChange===start&&s.status==='running')interact(bits)
    if(s.tick%HZ===0)emit('second')
    for(const e of active.guards){
      if(sceneChange!==start||s.status!=='running')break
      if(e.visible)guard(e)
    }
    if(s.tick>=MAX_TICKS&&s.status==='running')s.status='lost'
    prior=bits
  }
  // Only a server checkpoint of this exact, already-verified input prefix
  // can skip simulation. Browser recordings always start from the project.
  if(verified){
    active=levels.find(l=>l.scene.id===verified.state.scene)!
    for(const [i,l] of levels.entries())for(const [j,e] of l.entities.entries())Object.assign(e,verified.bodies[i][j])
    Object.assign(s,verified.state,{entities:active.entities,variables:Object.assign(Object.create(null),verified.state.variables)})
    prior=verified.prior
    for(const id of verified.touch)touch.add(id)
  }else{
    emit('start')
    if(!sceneChange)emit('enter',s.scene)
  }
  for(let i=s.tick*4;i<resume.length;i+=4){
    if(s.status!=='running')throw Error('Input recording continues after game over')
    tick(decode(resume,i))
  }
  function snapshot():CreativeSnapshot{
    const {entities,...data}=s
    return {state:{...data,variables:{...s.variables}},touch:[...touch],prior,
      bodies:levels.map(l=>l.entities.map(e=>({...e})))}
  }
  return {state,save:()=>tape,snapshot,step(input:CreativeInput={}){
    if(s.status!=='running')return
    const bits=pack(input)
    tick(bits)
    tape+=encode(bits)
  }}
}
