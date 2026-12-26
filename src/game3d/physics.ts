import type { Sprite, World } from '../game2d/rules'
import type { Scene3D } from './spec'

// The replay already has six movement bits per tick. Opposite directions
// cancel, so their unused symbols can encode firing without consuming a
// second tick or colliding with a paused shop or dialogue decision.
const opposite=(mask:number)=>(mask&3)===3 || (mask&12)===12
const spare=Array.from({length:64},(_,i)=>i).filter(opposite)
const packed=new Uint8Array(128)
const unpacked=new Uint8Array(64)
let cursor=0
for(let mask=0;mask<128;mask++){
  if(opposite(mask))continue
  // Simultaneous jump + dash takes priority over firing until one is released.
  if((mask&112)===112){packed[mask]=mask&63;continue}
  const code=mask<64?mask:spare[cursor++]
  packed[mask]=code
  unpacked[code]=mask
}
export function pack3DInput(mask:number){
  if(!Number.isInteger(mask) || mask<0 || mask>=128)return -1
  if((mask&3)===3)mask&=~3
  if((mask&12)===12)mask&=~12
  return packed[mask]
}

// All distances are integral pixels. X measures progress along the trail,
// Z runs across each landing, and the existing gravity rules operate in
// screen Y (the renderer uses mapHeight - y for height above the water).
export function depthTouch(a:Sprite,b:Sprite,padding=0,prior=false){
  if(a.z===undefined || b.z===undefined)return true
  return Math.abs(a.z-(prior?a.vz!:0)-b.z)*2<a.d!+b.d!+padding*2
}

const winding=[0,1,2,3,3,2,1,0,-1,-2,-3,-3,-2,-1]
const zigzag=[0,1,0,-1]
function lane(config:Scene3D,index:number,seed:number){
  const sign=seed%2===0?1:-1
  if(config.route==='straight')return 0
  if(config.route==='zigzag')return sign*zigzag[index%zigzag.length]*(76+seed%13)
  return sign*winding[index%winding.length]*(32+seed%9)
}

// Derive the entire third axis from a validated route. Published specs and
// input tapes never carry authoritative player positions or collision boxes.
export function bindDepth(world:World,config:Scene3D){
  const actor=(id:string)=>world.groups.get(id)?.actors[0]
  const hero=actor('hero'),exit=actor('goal')
  const route=world.objects.filter(o=>/^(?:path|lift)\d+$/.test(o.id))
  if(!hero || !exit || route.length<12 || route.length>25 || !route.every((o,i)=>
    o.shape==='bar' && (o.id==='path'+i || o.id==='lift'+i)))return
  const n=route.length,arena=actor('boss')?n-4:n
  const seed=config.seed+world.width+route[0].y
  const forward=exit.x<hero.x?-1:1
  const coords=route.map((_,i)=>lane(config,Math.min(i,arena),seed))
  const flags=[0,Math.floor(n/3),Math.floor(n*2/3)]
  const place=(a:Sprite,z:number,d:number)=>{a.z=z;a.d=d;a.vz=0}
  for(const a of world.objects){
    const index=Number(/\d+$/.exec(a.id)?.[0]??0)
    const z=coords[index]??0
    if(a.shape==='bar')place(a,z,index>=arena?220:index===0?192:128+Math.floor(a.w/4))
    else if(a.id.startsWith('prize'))place(a,z,32)
    else if(a.id.startsWith('foe'))place(a,z,34)
    else if(a.id.startsWith('flag'))place(a,coords[flags[index]]??0,16)
    else if(a.id.startsWith('thorn'))place(a,Math.round((z+(coords[index+1]??z))/2),52)
    else if(a.id==='ward')place(a,coords[1],36)
    else if(a.id==='magnet')place(a,coords[Math.floor(n/2)],36)
    else if(a.id==='boss')place(a,coords[n-1],72)
    else if(a.id==='wave')place(a,coords[n-1],108)
    else if(a===exit)place(a,coords[n-1],72)
    else place(a,0,a===hero?28:24)
  }
  const v=world.variables
  v.forward=v.facing=forward
  let lives=v.lives
  function move(w:World,mask:number){
    lives=v.lives
    const raw=unpacked[mask]
    const x=forward*(Number(!!(raw&2))-Number(!!(raw&1)))
    const z=forward*(Number(!!(raw&8))-Number(!!(raw&4)))
    if(x && !v.burst)v.facing=x
    const start='burst' in v && !!(raw&32) && !(w.mask&32) && v.dashWait<=1
    if(start){
      const speed=x && z?11:16
      v.dashX=(x || (z?0:v.facing))*speed
      v.dashZ=z*speed
    }
    hero!.vz=start || v.burst>1?v.dashZ:z*5
    hero!.z!+=hero!.vz
    // Translate the dedicated jump and fire controls to the common rules.
    return (x<0?1:x>0?2:0)|(raw&48)|((raw&64)?8:0)
  }
  function finish(){
    if(lives>v.lives){
      hero!.z=v.battle && hero!.x===v.arena?coords[n-1]:coords[flags[v.checkpoint]]??0
      hero!.vz=0
    }
  }
  return {move,finish}
}

export function releaseAtGate(held:number,mask:number){
  const remaining=unpacked[held]&unpacked[mask]
  return {held:pack3DInput(remaining),mask:pack3DInput(unpacked[mask]&~remaining)}
}
