import type { World } from './rules'
import { depthTouch } from '../game3d/physics'

type Actor=World['objects'][number]
function near(a:Actor,b:Actor,padding=0){
  return Math.abs(a.x-b.x)*2<a.w+b.w+padding*2 && Math.abs(a.y-b.y)*2<a.h+b.h+padding*2 &&
    depthTouch(a,b,padding)
}

// One fixed projectile slot per stage, no spawned actors or wall clocks.
// The same input tape drives Studio, guest playback and server verification.
export function bindAbilities(scene:World,remove:(actor:Actor)=>void,facing:number){
  const v=scene.variables
  const first=(id:string)=>scene.groups.get(id)?.actors[0]
  const ward=first('ward'),magnet=first('magnet')
  const returning=first('boomerang'),shot=returning??first('shot')
  const dash='burst' in v,jump='air' in v
  if(!ward && !magnet && !shot && !dash && !jump && !scene.shop)return
  // Campaign coins are fixed on their ledges. A player, magnetic field
  // and projectile query only the columns they can actually reach.
  const coins=new Map<number,Actor[]>()
  const column=(x:number)=>Math.floor(x/120)
  let density=0
  for(const a of scene.objects)if(/^prize\d+$/.test(a.id)){
    const key=column(a.x),cell=coins.get(key)??[]
    cell.push(a)
    coins.set(key,cell)
    density=Math.max(density,cell.length)
  }
  const collect=(world:World,source:Actor,range:number)=>{
    const end=column(source.x+range)
    for(let i=column(source.x-range);i<=end;i++){
      const cell=coins.get(i)
      if(!cell)continue
      for(const coin of cell){
        if(!coin.alive)continue
        const dx=source.x-coin.x,dy=source.y-coin.y
        const dz=source.z===undefined?0:source.z-coin.z!
        if(range>30 ? dx*dx+dy*dy+dz*dz<=range*range : near(source,coin)){
          remove(coin)
          v.collected++
          if(scene.shop)v.wallet++
          world.score=Math.min(1_000_000,world.score+10)
        }
      }
    }
  }
  const spikes=ward||scene.shop?scene.objects.filter(a=>/^thorn\d+$/.test(a.id)):[]
  v.facing=facing
  if(dash)v.dashWait=0
  if(shot)v.firing=0
  if(magnet)v.magnet=0
  if(ward||scene.shop){v.ward=0;v.shield=0}
  let shotAge=0
  const hit=new Set<number>()
  function park(){
    if(!shot)return
    shotAge=0
    shot.x=-200
    shot.vx=shot.vy=0
    if(scene.depth)shot.vz=0
    hit.clear()
  }
  function fire(world:World,hero:Actor){
    if(!shot)return
    if(v.firing>0)v.firing--
    if(shotAge){
      shotAge++
      if(returning && shotAge>15){
        const dx=hero.x-shot.x,dy=hero.y-shot.y
        const dz=scene.depth?hero.z!-shot.z!:0
        const distance=scene.depth?Math.sqrt(dx*dx+dy*dy+dz*dz):Math.hypot(dx,dy)
        if(distance<=19 || shotAge>48)park()
        else {
          shot.vx=Math.round(18*dx/distance)
          shot.vy=Math.round(18*dy/distance)
          if(scene.depth)shot.vz=Math.round(18*dz/distance)
        }
      }else if(!returning && (shotAge>24 || shot.x<0 || shot.x>world.width))park()
    }
    if(!shotAge && !v.firing && (world.mask&8)){
      shotAge=1
      shot.x=hero.x+v.facing*18
      shot.y=hero.y-3
      if(scene.depth){shot.z=hero.z;shot.vz=0}
      shot.vx=14*v.facing
      shot.vy=0
      v.firing=returning?24:14
    }
  }
  function strike(target:Actor){
    // A returning weapon can pass through several targets, but cannot hit
    // the same boss twice in one throw, even after its damage flash expires.
    if(!shotAge || !shot || !near(shot,target) || hit.has(target.uid))return false
    if(returning)hit.add(target.uid)
    else park()
    return true
  }
  function absorb(){
    if(!ward && !scene.shop)return false
    if(v.shield>0)return true
    if(!v.ward)return false
    v.ward=0
    if(scene.shop)v.guard=0
    v.shield=36
    return true
  }
  function update(world:World,hero:Actor,direction:number){
    if(direction && !v.burst)v.facing=direction
    if(v.leap>0)v.leap--
    if(dash){
      if(v.dashWait>0)v.dashWait--
      if(v.burst>0)v.burst--
      if((world.pressed&32) && !v.dashWait){
        v.burst=5
        v.dashWait=30
      }
      // Replace normal steering during the burst. Gravity, platforms and
      // damage still run on every step of the dash.
      if(v.burst)hero.x+=(world.depth?v.dashX:v.facing*16)-direction*6
    }
    if(v.magnet>0)v.magnet--
    if(ward?.alive && !v.guard && near(hero,ward,8)){v.ward=1;remove(ward)}
    if(magnet?.alive && near(hero,magnet,8)){v.magnet=240;remove(magnet)}
    fire(world,hero)
    collect(world,hero,v.magnet?156:scene.shop && v.pull ? (v.pull===2?128:84):30)
    if(shotAge && shot)collect(world,shot,30)
    for(const thorn of spikes)if(near(hero,thorn) && !absorb()){
      hero.y=world.height+30
      break
    }
  }
  return {update,absorb,strike,cost:6+spikes.length+6*density}
}
