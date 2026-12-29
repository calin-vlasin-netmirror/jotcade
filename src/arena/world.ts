import {HZ,roadNames,rule,type Point,type ArenaSpec,type ArenaState,type Road,type Team,type Terrain,type Unit} from './types'
import {relocated} from './spatial'
import {riverSpeed,shoulder} from './bridges'

export const bases:Point[]=[{x:85,y:915},{x:915,y:85}]
export function arenaBases(spec:ArenaSpec):Point[]{
  const edits=spec.mapEdits
  return edits?[edits['core-0']??bases[0],edits['core-1']??bases[1]]:bases
}
// Called in every simulation tick. Use the endpoint shared by all lanes.
export function homeBase(s:ArenaState,team:number){
  const path=s.paths[0]
  return path[team?path.length-1:0]
}
export const VISION=155
export const SHOP_RANGE=100
const byCount=(lanes:number)=>lanes===1?['Mid']:lanes===2?['Top','Bottom']:['Top','Mid','Bottom']
export function laneNames(spec:ArenaSpec){
  if(!spec.roads)return byCount(spec.lanes)
  // A route is named after the place where it crosses the river.
  const names=spec.roads.map(road=>{
    const at=roadCrossing(road)
    return at<187?'Top':at<400?'Upper':at<=600?'Mid':at<=813?'Lower':'Bottom'
  })
  return new Set(names).size===names.length?names:byCount(spec.lanes)
}
/** The names of the two sides, chosen by the creator or the ordinary ones. */
export const teamNames=(spec:ArenaSpec,usual:readonly [string,string]=['Tide','Ember']):[string,string]=>
  [spec.names?.blue??usual[0],spec.names?.red??usual[1]]
export const sq=(a:Point,b:Point)=>(a.x-b.x)**2+(a.y-b.y)**2

const mirror=(points:Point[])=>points.map(p=>({x:1000-p.y,y:1000-p.x}))
const top:Point[]=[{x:62,y:347},{x:77,y:149},{x:149,y:77},{x:347,y:62}]
const upper:Point[]=[{x:207,y:375},{x:224,y:296},{x:296,y:224},{x:375,y:207}]
// Bends between the two cores. The edge routes are two straight sides with a short corner.
const routes:Record<Exclude<Road,Point[]>,Point[]>={
  top,upper,diagonal:[{x:500,y:500}],winding:[{x:443,y:717},{x:457,y:543},{x:543,y:457},{x:717,y:443}],
  lower:mirror(upper),bottom:mirror(top),
  // These two bend the same way as the one in the middle, so the three never touch.
  windingTop:[{x:300,y:560},{x:207,y:293},{x:293,y:207},{x:560,y:300}],
  windingBottom:[{x:600,y:900},{x:637,y:723},{x:723,y:637},{x:900,y:600}],
}
// Pairs that share a bridge or run too close for their towers.
const clashes:[Road,Road][]=[['diagonal','winding'],['diagonal','windingTop'],['upper','windingTop'],['lower','windingBottom'],['bottom','windingBottom']]
/** Whether these named routes leave room for each other. */
export const roadsFit=(roads:Road[])=>new Set(roads).size===roads.length&&
  !clashes.some(pair=>pair.every(road=>roads.includes(road)))
const windingRoads:Road[]=['windingTop','winding','windingBottom']
/** Swap a repeated or colliding route for a free one, of the same kind where possible. */
export function arrangeRoads(roads:Road[]):Road[]{
  if(roads.length===3&&roads.every(road=>windingRoads.includes(road)))return [...windingRoads]
  const kept:Road[]=[]
  for(const road of roads)
    kept.push([road,...(windingRoads.includes(road)?windingRoads:[]),...roadNames].find(other=>roadsFit([...kept,other]))!)
  return sortRoads(kept)
}
export const roadBends=(road:Road)=>typeof road==='string'?routes[road]:road
/** Where the route meets the river, from 0 (top left) to 1000 (bottom right). */
export function roadCrossing(road:Road){
  const path=[bases[0],...roadBends(road),bases[1]]
  for(let i=1;i<path.length;i++){
    const a=path[i-1],b=path[i],start=a.x-a.y,end=b.x-b.y
    if(start<0&&end>=0)return a.x+(b.x-a.x)*start/(start-end)
  }
  return 500
}
export const sortRoads=(roads:Road[])=>[...roads].sort((a,b)=>roadCrossing(a)-roadCrossing(b))
export const point=(p:Point):Point=>({x:p.x,y:p.y})
export function towards(from:Point,to:Point,length:number):Point{
  const a=Math.min(1,length/(Math.sqrt(sq(from,to))||1))
  return {x:from.x+(to.x-from.x)*a,y:from.y+(to.y-from.y)*a}
}
export function laneDistanceSq(p:Point,a:Point,b:Point){
  const u=Math.max(0,Math.min(1,((p.x-a.x)*(b.x-a.x)+(p.y-a.y)*(b.y-a.y))/sq(a,b)))
  return (p.x-a.x-u*(b.x-a.x))**2+(p.y-a.y-u*(b.y-a.y))**2
}
export function arenaMap(spec:ArenaSpec):{paths:Point[][];terrain:Terrain[]}{
  const homes=arenaBases(spec)
  const [a,b]=homes
  // Each relief gets its own road network. Opponents travel equal distances
  // and every path crosses the river at right angles for the full deck width.
  const layout=spec.art?.landscape??'crossing'
  const [x,y,cross,curve]={
    crossing:[109,305,161.5,0],valley:[207,375,260,65],
    delta:[62,347,113,-68],highlands:[109,401,218,89],
  }[layout]
  const mid=curve?[a,{x:363+curve,y:637+curve},{x:457,y:543},{x:543,y:457},{x:637-curve,y:363-curve},b]
    :[a,{x:500,y:500},b]
  const r=layout==='crossing'?28.5:36
  const top=[a,{x,y},{x:cross-r,y:cross+r},{x:cross+r,y:cross-r},{x:y,y:x},b]
  const bottom=top.map((p,i)=>i===0?a:i===top.length-1?b:{x:1000-p.y,y:1000-p.x})
  const paths=spec.roads?spec.roads.map(road=>[a,...roadBends(road).map(point),b])
    :spec.lanes===1?[mid]:spec.lanes===2?[top,bottom]:[top,mid,bottom]
  if(spec.mapEdits)for(const [lane,path] of paths.entries())for(let i=1;i<path.length-1;i++){
    path[i]=spec.mapEdits['waypoint-'+lane+'-'+i]??path[i]
  }
  const terrain:Terrain[]=[]
  function place(t:Terrain,custom=false){
    if(!custom&&spec.removed?.some(r=>r.x===t.x&&r.y===t.y))return
    if(t.x<24||t.x>976||t.y<24||t.y>976||homes.some(p=>sq(t,p)<70**2)
      ||terrain.some(p=>sq(t,p)<(p.kind==='camp'||t.kind==='camp'?65:49)**2))return
    for(const path of paths)for(let i=1;i<path.length;i++)if(laneDistanceSq(t,path[i-1],path[i])<31**2)return
    terrain.push(t)
  }
  // Custom scenery takes priority over default scenery. Preserve clear lanes.
  for(const t of spec.terrain)place(t,true)
  if(layout==='crossing'){
    for(const [x,y] of [[265,435],[560,265],[720,575],[445,740]])place({x,y,kind:'camp'})
    for(const [x,y] of [[200,215],[800,785]])place({x,y,kind:'shop'})
  }else{
    const camps={valley:[[310,432],[543,325]],highlands:[[216,399],[620,253]],delta:[[168,377],[585,301]]}[layout]
    for(const [x,y] of camps)for(const diff of [0,68,124]){
      const n=terrain.length
      place({x:x+diff,y,kind:'camp'});place({x:1000-x-diff,y:1000-y,kind:'camp'})
      if(terrain.length!==n)break
    }
    for(const v of [cross+65,935-cross])place({x:v,y:v,kind:'shop'})
  }
  // Other routes can cover the usual places. Find a clear one, in mirrored pairs.
  if(spec.roads){
    if(!terrain.some(t=>t.kind==='shop'))for(const v of [375,325,200,430,140]){
      place({x:v,y:v,kind:'shop'});place({x:1000-v,y:1000-v,kind:'shop'})
      if(terrain.some(t=>t.kind==='shop'))break
    }
    for(const [x,y] of [[265,435],[310,560],[168,377],[330,690],[400,470],[150,560]]){
      if(terrain.filter(t=>t.kind==='camp').length>=4)break
      place({x,y,kind:'camp'});place({x:1000-x,y:1000-y,kind:'camp'})
    }
  }
  for(const [x,y] of [[235,324],[270,285],[185,465],[329,497],[349,423],[447,365],[494,279],[345,225],[710,175],[630,337],[573,200],[225,580],[180,659],[389,155],[304,390],[715,308],[54,415],[360,54],[42,771],[67,233],[574,76],[375,325]]){
    const kind=(x+y)%3===0?'rock':'tree'
    place({x,y,kind});place({x:1000-x,y:1000-y,kind})
  }
  return {paths,terrain}
}
/** Step 0 is the outer tower. The others stand between it and the core. */
export function towerPosition(spec:ArenaSpec,path:Point[],team:Team,lane:number,step=0):Point{
  const start=team?path.length-1:0,first=path[start+(team?-1:1)]
  const outer=spec.mapEdits?.['tower-'+team+'-'+lane]??towards(path[start],first,path.length>3?495:389)
  if(!step)return outer
  const own=spec.mapEdits?.['tower-'+team+'-'+lane+'-'+step]
  if(own)return own
  // Measure along the lane, because a creator can move the outer tower past a bend.
  const way=team?[...path].reverse():path
  let walked=0,total=0,best=Infinity
  for(let i=1;i<way.length;i++){
    const a=way[i-1],b=way[i],length=Math.sqrt(sq(a,b)),d=laneDistanceSq(outer,a,b)
    if(d<best){best=d;total=walked+Math.max(0,Math.min(length,((outer.x-a.x)*(b.x-a.x)+(outer.y-a.y)*(b.y-a.y))/length))}
    walked+=length
  }
  let left=total*(1-step/towersPerLane(spec))
  for(let i=1;i<way.length;i++){
    const length=Math.sqrt(sq(way[i-1],way[i]))
    if(left<=length)return towards(way[i-1],way[i],left)
    left-=length
  }
  return outer
}
export const towersPerLane=(spec:ArenaSpec)=>rule(spec,'towersPerLane')
/** Zero for an outer tower. Heroes come first in a match, then the core and the towers of each side. */
export function towerStep(spec:ArenaSpec,tower:Unit){
  const each=towersPerLane(spec),side=1+spec.lanes*each
  return each===1?0:(tower.id-spec.teamSize*2-(tower.team===1?side:0)-1)%each
}
/** An inner tower cannot be hurt while the one in front of it stands. */
export function guardedTower(s:ArenaState,t:Unit){
  return t.kind==='tower'&&towersPerLane(s.spec)>1
    &&s.units.some(o=>o.kind==='tower'&&o.team===t.team&&o.lane===t.lane&&o.id<t.id&&o.hp>0)
}
/** The core opens once every tower of one lane has fallen. */
export function coreOpen(s:ArenaState,team:Unit['team']){
  if(towersPerLane(s.spec)===1)return s.units.some(t=>t.team===team&&t.kind==='tower'&&t.hp<=0)
  return s.paths.some((_,lane)=>s.units.every(t=>t.kind!=='tower'||t.team!==team||t.lane!==lane||t.hp<=0))
}
export function inShop(s:ArenaState,u:Unit){
  return u.hp>0&&u.team!==2&&(sq(u,homeBase(s,u.team))<=SHOP_RANGE**2||s.terrain.some(t=>t.kind==='shop'&&sq(u,t)<=SHOP_RANGE**2))
}
export function canSee(s:ArenaState,team:Team,p:Point){
  if(!s.spec.fog)return true
  for(const u of s.units)if(u.team===team&&u.hp>0&&sq(u,p)<=VISION**2&&(!s.advanced||lineClear(s,u,p)))return true
  return false
}
export function viewArena(s:ArenaState,team?:Team):ArenaState{
  if(team===undefined||s.winner!==null)return s
  const seen=(p:Point)=>canSee(s,team,p)
  const units:Unit[]=[]
  for(const u of s.units){
    if(u.team===team){units.push(u);continue}
    if(u.kind!=='tower'&&u.kind!=='core'&&!seen(u))continue
    const {route,destination,recent,chop,...visible}=u
    units.push({...visible,target:-1,goal:null,waypoint:0,gold:0,items:[],cooldowns:[],itemCd:0})
  }
  const view={...s,seed:0,units,projectiles:s.projectiles.filter(seen),effects:s.effects.filter(e=>seen(e)&&seen(e.from))}
  if(s.advanced){
    const tactics=s.advanced.tactics?.[team]
    view.advanced={bursts:s.advanced.bursts?.filter(seen),tactics:tactics?{[team]:tactics}:undefined,
      ...(s.advanced.boss?{boss:{...s.advanced.boss}}:{}),
      ...(s.advanced.spans?{spans:[...s.advanced.spans]}:{})}
  }
  return view
}
// Each terrain snapshot gets a fresh navigation grid when needed. Cutting
// a tree replaces the array, invalidating both navigation and sight caches.
const N=50
const center=(k:number)=>({x:k%N*20+10,y:Math.floor(k/N)*20+10})
const cell=(n:number)=>Math.min(49,Math.max(0,Math.floor(n/20)))
const index=(p:Point)=>cell(p.x)+N*cell(p.y)
const grids=new WeakMap<Terrain[],Uint8Array>()
const obstacles=new WeakMap<Terrain[],Terrain[][]>()
const sector=(n:number)=>Math.max(0,Math.min(9,Math.floor(n/100)))
function sectors(map:Terrain[]){
  let cells=obstacles.get(map)
  if(!cells){
    cells=Array.from({length:100},()=>[])
    for(const t of map)if(t.kind==='rock'||t.kind==='tree'){
      for(let i=sector(t.x-25);i<=sector(t.x+25);i++)
        for(let j=sector(t.y-25);j<=sector(t.y+25);j++)cells[i+j*10].push(t)
    }
    obstacles.set(map,cells)
  }
  return cells
}
export const coverRadius=(t:Terrain)=>t.kind==='rock'?16:13
function blocked(map:Terrain[],p:Point,margin=0){
  for(const t of sectors(map)[sector(p.x)+10*sector(p.y)])if(sq(t,p)<(coverRadius(t)+margin)**2)return true
  return false
}
// First intersection in [0,1] along a swept segment. A radius check only at
// the end of each tick would miss arrows travelling through narrow cover.
export function hitFraction(a:Point,b:Point,c:Point,r:number){
  if(c.x<Math.min(a.x,b.x)-r||c.x>Math.max(a.x,b.x)+r||
    c.y<Math.min(a.y,b.y)-r||c.y>Math.max(a.y,b.y)+r)return Infinity
  const dx=b.x-a.x,dy=b.y-a.y,x=c.x-a.x,y=c.y-a.y
  const gap=x*x+y*y-r*r
  if(gap<=0)return 0
  const d=dx*x+dy*y
  if(d<=0)return Infinity
  const length2=dx*dx+dy*dy,disc=d*d-gap*length2
  if(disc<0)return Infinity
  const first=(d-Math.sqrt(disc))/length2
  return first<=1?first:Infinity
}
export function coverHit(s:ArenaState,a:Point,b:Point,padding=0){
  const cells=sectors(s.terrain)
  const left=sector(Math.min(a.x,b.x)),right=sector(Math.max(a.x,b.x))
  const top=sector(Math.min(a.y,b.y)),bottom=sector(Math.max(a.y,b.y))
  let first=Infinity
  for(let y=top;y<=bottom;y++)for(let x=left;x<=right;x++){
    for(const t of cells[y*10+x])first=Math.min(first,hitFraction(a,b,t,coverRadius(t)+padding))
  }
  return first
}
export function lineClear(s:ArenaState,a:Point,b:Point){
  return coverHit(s,a,b)===Infinity
}
export function fellTree(s:ArenaState,tree:Terrain){
  if(!s.advanced||tree.kind!=='tree'||!s.terrain.includes(tree))return
  s.terrain=s.terrain.filter(t=>t!==tree)
  for(const u of s.units)if(u.route){u.route=undefined;u.destination=undefined}
}
function grid(map:Terrain[]){
  let g=grids.get(map)
  if(!g){
    g=new Uint8Array(N*N)
    for(let i=0;i<g.length;i++)if(blocked(map,center(i),9))g[i]=1
    grids.set(map,g)
  }
  return g
}
function route(map:Terrain[],u:Point,dest:Point):Point[]{
  const g=grid(map)
  const source=index(u),goal=index(dest),prev=new Int16Array(N*N).fill(-1),queue=new Int16Array(N*N)
  // Resolve clicks in solid scenery to the closest edge before searching.
  // Otherwise a blocked destination forces exploration of the whole map.
  let end=goal
  if(g[goal]){
    let best=Infinity
    for(let dy=-2;dy<=2;dy++)for(let dx=-2;dx<=2;dx++){
      const k=goal+N*dy+dx
      if(k<0||k>=N*N||g[k]||Math.abs(k%N-goal%N)>2)continue
      const d=sq(center(k),dest)
      if(d<best){end=k;best=d}
    }
  }
  let read=0,write=1,nearest=source,dist=sq(center(source),dest)
  queue[0]=source;prev[source]=source
  while(read<write){
    const k=queue[read++]
    if(k===end)break
    for(const next of [k-1,k+1,k-N,k+N]){
      if(next<0||next>=N*N||prev[next]!==-1||g[next]||Math.abs(next%N-k%N)>1)continue
      prev[next]=k;queue[write++]=next
      const d=sq(center(next),dest)
      if(d<dist){nearest=next;dist=d}
    }
  }
  const path:Point[]=[]
  for(let k=nearest;k!==source;k=prev[k])path.push(center(k))
  return path
}
export function walk(s:ArenaState,u:Unit,dest:Point){
  if(u.windup)return
  const river=Math.abs(u.x-u.y)<40
  const speed=u.speed*(u.haste?u.hasteBy??1.4:1)*(u.slow?u.slowBy??0.48:1)*(river?riverSpeed(s,u):weatherSpeed(s,u))/(s.hz??HZ)
  dest=shoulder(s,u,dest)
  if(u.destination&&sq(u.destination,dest)>44**2)u.route=undefined
  const way=u.route?.at(-1)
  let p=towards(u,way??dest,speed)
  if(!way&&blocked(s.terrain,p,6)){
    if(!u.route||u.route.length||s.tick%HZ===u.id%HZ){
      u.destination=point(dest);u.route=route(s.terrain,u,dest)
    }
    const next=u.route?.at(-1)
    if(!next)return
    p=towards(u,next,speed)
  }else if(way&&sq(p,way)<0.1)u.route!.pop()
  u.x=p.x;u.y=p.y
}
// Paved lanes and friendly bases keep their traction. Rain, snow, ash and
// sand affect off-road chases, without changing the legacy multiplayer rules.
export function weatherSpeed(s:ArenaState,u:Point){
  if(!s.advanced||!s.spec.art?.weatherEffects)return 1
  const w=s.spec.weather
  const dynamic=!w||w==='dynamic'
  if(w==='clear'||w==='sparks'||dynamic&&s.spec.theme==='neon')return 1
  if(sq(u,homeBase(s,0))<83**2||sq(u,homeBase(s,1))<83**2)return 1
  for(const path of s.paths)for(let i=1;i<path.length;i++)if(laneDistanceSq(u,path[i-1],path[i])<29**2)return 1
  return dynamic?.96-.04*Math.sin(s.tick*.0102):w==='rain'?.91:.88
}
export function leap(s:ArenaState,u:Unit,dest:Point,range:number){
  const p=towards(u,dest,range)
  for(let k=0;k<6&&blocked(s.terrain,p,6);k++){
    p.x=(p.x+u.x)*0.5;p.y=(p.y+u.y)*0.5
  }
  u.x=p.x;u.y=p.y;u.route=undefined
  relocated(s)
}
