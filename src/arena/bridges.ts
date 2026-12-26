import {HZ,type ArenaState,type Point,type Unit} from './types'

// A crossing is located on the x = y waterline. Reuse the lane intersection
// across navigation, destruction, bridge effects, the minimap and replays.
const cache=new WeakMap<Point[][],readonly [number,number,number]>()
export function crossings(paths:Point[][]){
  let saved=cache.get(paths)
  if(saved)return saved
  const spans:[number,number,number]=[-1000,-1000,-1000]
  for(let k=0;k<Math.min(3,paths.length);k++){
    const path=paths[k]
    for(let i=1;i<path.length;i++){
      const a=path[i-1],b=path[i]
      const start=a.x-a.y,end=b.x-b.y
      if(start*end>0||start===end)continue
      spans[k]=a.x+(b.x-a.x)*start/(start-end)
      break
    }
  }
  saved=Object.freeze(spans)
  cache.set(paths,saved)
  return saved
}

export const bridgeTicks=18*HZ
export function breakBridges(s:ArenaState,p:Point,r:number){
  if(!s.advanced||!s.spec.art?.bridges||Math.abs(p.x-p.y)>2*(r+16))return
  const centers=crossings(s.paths)
  for(let lane=0;lane<s.paths.length;lane++){
    const t=centers[lane]
    if((p.x-t)**2+(p.y-t)**2>(r+16)**2)continue
    const repairs=s.advanced.spans??=s.paths.map(()=>0)
    if(repairs[lane]<=s.tick)repairs[lane]=s.tick+bridgeTicks
  }
}

// The central 24 units fall away. The outer stone abutments remain usable.
// Troops steer to the closest dry edge, even during the collapse. A player
// can always take the slower ford (including an order into the gap).
export function shoulder(s:ArenaState,u:Unit,dest:Point){
  if(!s.advanced?.spans||u.team===2||u.kind!=='creep'&&!u.bot||Math.abs(u.x-u.y)>90)return dest
  if(s.advanced.spans[u.lane]<=s.tick)return dest
  const side=u.team?-1:1
  if((u.x-u.y)*side>15||(dest.x-dest.y-u.x+u.y)*side<=0)return dest
  const center=crossings(s.paths)[u.lane]
  const along=(u.x+u.y)*.5-center
  if(Math.abs(along)>40)return dest
  const aim=center+(along>0||along===0&&side===1?14:-14)
  // The intermediate target sits within the 28 unit lane waypoint radius.
  const across=Math.min(10,(u.x-u.y)*side*.5+Math.max(3,14-Math.abs(14-Math.abs(along))))
  return {x:aim+across*side,y:aim-across*side}
}

export function riverSpeed(s:ArenaState,p:Point){
  if(!s.advanced||!s.spec.art?.bridges)return .88
  const along=(p.x+p.y)*.5
  const centers=crossings(s.paths)
  for(let i=0;i<s.paths.length;i++){
    const margin=Math.abs(along-centers[i])
    if(margin>20)continue
    return margin<10&&(s.advanced.spans?.[i]??0)>s.tick ? .47 : 1
  }
  return .88
}
