import type {ArenaState,Point,Terrain,Unit} from '../types'
import {coverRadius,hitFraction,sq,VISION} from '../world'

const turn=Math.PI*2
const bearings=Array.from({length:64},(_,i)=>i*turn/64)
type Sight={x:number;y:number;outline:Point[];path?:Path2D}
// Online packets replace unit objects but retain the immutable terrain while
// it is unchanged. Reuse stationary sight without keeping old packets alive.
const cache=new WeakMap<Terrain[],Map<number,Sight>>()

// Each silhouette needs a pair of rays grazing its tangents. Uniform rays
// alone leave a wedge of false visibility behind a narrow or distant tree.
function silhouette(view:ArenaState,u:Unit){
  let terrain=cache.get(view.terrain)
  if(!terrain){terrain=new Map();cache.set(view.terrain,terrain)}
  const old=terrain.get(u.id)
  if(old&&old.x===u.x&&old.y===u.y)return old
  const sight:Sight={x:u.x,y:u.y,outline:[]}
  if(terrain.size>=512&&!old)terrain.delete(terrain.keys().next().value!)
  terrain.set(u.id,sight)
  const nearby=view.terrain.filter(t=>(t.kind==='tree'||t.kind==='rock')&&sq(t,u)<(VISION+coverRadius(t))**2)
  if(!nearby.length)return sight
  const angles=[...bearings]
  for(const t of nearby){
    const center=Math.atan2(t.y-u.y,t.x-u.x)
    const spread=Math.asin(Math.min(1,coverRadius(t)/Math.sqrt(sq(t,u))))
    for(const a of [center-spread,center,center+spread]){
      angles.push((a+turn-.0001)%turn,(a+turn+.0001)%turn)
    }
  }
  for(const a of angles.sort((x,y)=>x-y)){
    const dx=VISION*Math.cos(a),dy=VISION*Math.sin(a)
    const far={x:u.x+dx,y:u.y+dy}
    let k=1
    for(const t of nearby)k=Math.min(k,hitFraction(u,far,t,coverRadius(t)))
    sight.outline.push({x:k*dx,y:k*dy})
  }
  return sight
}

export function localSight(view:ArenaState,u:Unit){
  const sight=silhouette(view,u)
  if(!sight.path){sight.path=new Path2D();traceSight(sight.path,view,u,0,0)}
  return sight.path
}

// Clockwise subpaths form the union of allied sight on the minimap. In the
// viewport the same contour is local to the observer, so pan and zoom can
// reuse it until that unit moves or the terrain snapshot changes.
export function traceSight(brush:Path2D|CanvasRenderingContext2D,view:ArenaState,u:Unit,x=u.x,y=u.y){
  const points=view.advanced?silhouette(view,u).outline:undefined
  if(!points?.length){
    brush.moveTo(x+VISION,y)
    brush.arc(x,y,VISION,0,turn)
  }else{
    brush.moveTo(x+points[0].x,y+points[0].y)
    for(let i=1;i<points.length;i++)brush.lineTo(x+points[i].x,y+points[i].y)
  }
  brush.closePath()
}

export function drawVision(mist:CanvasRenderingContext2D,view:ArenaState,project:(p:Point)=>[number,number],scale:number,ratio:number,team=0):void{
  const {width,height}=mist.canvas
  if(!view.spec.fog||view.winner!==null){mist.clearRect(0,0,width,height);return}
  mist.save()
  mist.globalCompositeOperation='source-over'
  mist.fillStyle='#02132c'
  mist.fillRect(0,0,width,height)
  mist.globalCompositeOperation='destination-out'
  const pixel=scale/5,radius=VISION*pixel
  const feather=mist.createRadialGradient(0,0,VISION*.72,0,0,VISION)
  feather.addColorStop(0,'#000');feather.addColorStop(1,'#0000')
  mist.fillStyle=feather
  for(const u of view.units){
    if(u.team!==team||!u.hp)continue
    const [px,py]=project(u),x=px/5,y=py/5
    if(x<-radius||y<-radius*ratio||x>width+radius||y>height+radius*ratio)continue
    mist.save()
    mist.translate(x,y);mist.scale(pixel,pixel*ratio)
    if(view.advanced&&typeof Path2D!=='undefined'){
      // Clip the existing feather to the sight polygon. Drawing the
      // gradient as a rectangle avoids a first-use GPU stall when a wave
      // introduces a more complex contour. Restore removes the local clip.
      mist.clip(localSight(view,u))
      mist.fillRect(-VISION,-VISION,2*VISION,2*VISION)
    }else{
      mist.beginPath();traceSight(mist,view,u,0,0);mist.fill()
    }
    mist.restore()
  }
  mist.restore()
}
