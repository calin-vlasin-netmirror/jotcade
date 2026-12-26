import type { Sprite, WorldFrame, WorldSpec } from './rules'

export type MapSize={mapWidth?:number;mapHeight?:number}
type Point={x:number;y:number}
const clamp=(value:number,min:number,max:number)=>Math.max(min,Math.min(max,value))

export function isScrolling(spec:WorldSpec) {
  const large=(size:MapSize)=>(size.mapWidth??800)>800 || (size.mapHeight??480)>480
  return spec.stages?.some(large) ?? large(spec)
}

// A vertical dead zone keeps the scenery steady during a jump. Ease towards
// the next ledge, but never let the player outrun the camera on a slow device.
// Time is measured in fractional simulation ticks, independent of refresh rate.
export function followCamera(size:MapSize,hero?:Point,previous?:Point,elapsed=1):Point {
  if(!hero)return previous??{x:0,y:0}
  const maxX=(size.mapWidth??800)-800, maxY=(size.mapHeight??480)-480
  const blend=1-Math.exp(-.25*Math.max(0,elapsed))
  const target=clamp(hero.x-400,0,maxX)
  const x=previous ? previous.x+(target-previous.x)*blend : target
  const start=previous?.y??hero.y-274
  const y=start+(clamp(start,hero.y-300,hero.y-160)-start)*blend
  return {
    x:clamp(clamp(x,hero.x-510,hero.x-290),0,maxX),
    y:clamp(clamp(y,hero.y-340,hero.y-114),0,maxY),
  }
}

export function inView(sprite:Pick<Sprite,'x'|'y'|'w'|'h'>,camera:Point) {
  return Math.abs(sprite.x-camera.x-400)<=426+sprite.w/2 &&
    Math.abs(sprite.y-camera.y-240)<=266+sprite.h/2
}

// Interpolate only actual movement. Keep the worker snapshots immutable and
// snap to new stages, respawns, teleports and terminal poses immediately.
export function presentation(frame:WorldFrame,previous?:WorldFrame,alpha=1) {
  const current=frame.stageTick??frame.tick
  if(!previous || previous.stage!==frame.stage || frame.status!=='running' ||
     previous.variables.lives!==frame.variables.lives || frame.tick<=previous.tick || alpha>=1) {
    return {objects:frame.objects,tick:current}
  }
  const dt=frame.tick-previous.tick
  const weight=1-clamp(alpha,0,1)
  let lookup:Map<number,Sprite>|undefined
  const objects=frame.objects.map((sprite,i)=>{
    let old:Sprite|undefined=previous.objects[i]
    if(old?.uid!==sprite.uid) {
      lookup??=new Map(previous.objects.map(o=>[o.uid,o]))
      old=lookup.get(sprite.uid)
    }
    if(!old)return sprite
    const dx=sprite.x-old.x,dy=sprite.y-old.y
    if((!dx&&!dy) || Math.max(Math.abs(dx),Math.abs(dy))>60*dt)return sprite
    return {...sprite,x:sprite.x-dx*weight,y:sprite.y-dy*weight}
  })
  return {objects,tick:current-dt*weight}
}
