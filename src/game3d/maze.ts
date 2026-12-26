import type { MazeOptions } from './spec'

// The simulation owns the map, poses and hits. Save files only record inputs.
export const MAZE_MAGAZINE=12, MAZE_RELOAD=32, MAZE_LIMIT=9000
const radius=.18, degree=Math.PI/180
export type Point={x:number;z:number}
type Pickup=Point & {taken:boolean}
type Door=Point & {axis:'x'|'z';open:boolean;openedAt:number}
type Patrol={
  // Patrol paths are generated inside a single locked sector. A chase can
  // leave that sector and join the same route again after the search.
  path:number[]; index:number; direction:number; next:number
  lastSeen:number; lastTile:number; searchingUntil:number
}
type Guard=Point & {
  hp:number;shotAt:number;hurtAt:number;seenAt:number
  mode?:'patrol'|'chase'|'search'; yaw?:number; patrol?:Patrol
}
export type MazeState=Point & {
  size:number;walls:boolean[];yaw:number;pitch:number;exit:Point
  keys:Pickup[];doors:Door[];ammoPacks:Pickup[];enemies:Guard[]
  hp:number;ammo:number;reserve:number;reload:number;score:number
  tick:number;shotAt:number;hurtAt:number;status:'playing'|'won'|'lost'
}
const center=(size:number,i:number):Point=>({x:i%size+.5,z:Math.floor(i/size)+.5})
const cell=(size:number,p:Point)=>Math.floor(p.z)*size+Math.floor(p.x)
const distance2=(a:Point,b:Point)=>(a.x-b.x)**2+(a.z-b.z)**2

// A guaranteed one-cell border keeps both the character and the flood fill in bounds.
function explore(size:number,walls:boolean[],doors:Door[],start:number){
  const previous=new Int32Array(size*size).fill(-1)
  const cells=[start],delta=[-size,1,size,-1]
  previous[start]=start
  for(const door of doors)if(!door.open)previous[cell(size,door)]=-2
  for(let i=0;i<cells.length;i++){
    for(const d of delta){
      const next=cells[i]+d
      if(!walls[next] && previous[next]===-1){
        previous[next]=cells[i]
        cells.push(next)
      }
    }
  }
  return {cells,previous}
}

export function createMaze(options:MazeOptions,seed:number):MazeState{
  const {size,keys:locks,enemies:guards,ammo}=options
  let rng=seed>>>0
  const random=(n:number)=>{
    rng=(Math.imul(rng,1664525)+1013904223)>>>0
    return Math.floor(rng*n/4294967296)
  }
  const walls=Array<boolean>(size*size).fill(true)
  const cx=Math.floor(size/4)*2+1
  const spawn=(size-2)*size+cx
  const start=spawn-4*size
  const carveRoom=(at:number)=>{
    for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++)walls[at+i*size+j]=false
  }
  // Reserve the briefing room. The first card and gate are in view at spawn.
  carveRoom(spawn-size)
  walls[start]=walls[start+size]=false
  const doors:Door[]=[{...center(size,start+size),axis:'x',open:false,openedAt:-1000}]

  // Carve a tree on odd lattice cells, then cut the farthest path into
  // independent sectors. Every cut is a passage with solid walls on both sides.
  const stack=[start],delta=[-size,1,size,-1]
  let route=[start]
  while(stack.length){
    const at=stack[stack.length-1]
    const choices=delta.filter(d=>{
      const next=at+d*2,x=next%size,z=Math.floor(next/size)
      return Math.abs(x-at%size)<=2 && x>0 && x<size-1 && z>0 && z<size-1 &&
        !(z>=size-4 && Math.abs(x-cx)<=2) && walls[next]
    })
    if(!choices.length){stack.pop();continue}
    const d=choices[random(choices.length)]
    walls[at+d]=walls[at+d*2]=false
    stack.push(at+d*2)
    if(stack.length>route.length)route=stack.slice()
  }
  const entries=[start]
  for(let i=1;i<locks;i++){
    const n=Math.floor(i*route.length/locks)
    const passage=(route[n-1]+route[n])/2
    doors.push({...center(size,passage),axis:Math.abs(route[n]-route[n-1])===2?'z':'x',open:false,openedAt:-1000})
    entries.push(route[n])
  }
  // Create open chambers and short loops only inside a single sector.
  // Opening all four sides of a chamber can never bypass a locked door.
  const zone=new Int8Array(size*size).fill(-1)
  entries.forEach((entry,i)=>{
    for(const tile of explore(size,walls,doors,entry).cells)zone[tile]=i
  })
  const chambers:number[]=[]
  for(let z=2;z<size-1;z+=2)for(let x=2;x<size-1;x+=2){
    const at=z*size+x,id=zone[at-size-1]
    if(id>=0 && [at-size+1,at+size-1,at+size+1].every(tile=>zone[tile]===id))chambers.push(at)
  }
  for(let i=0;i<Math.floor(size/6) && chambers.length;i++){
    const at=chambers.splice(random(chambers.length),1)[0]
    carveRoom(at)
  }
  // Each subsequent card lies deep in the area reachable from the previous
  // gate. Ammo at every entrance gives even a minimal loadout a viable path.
  const pickup=(at:number):Pickup=>({...center(size,at),taken:false})
  const keys:Pickup[]=[{x:cx+.5,z:size-3,taken:false}]
  const ammoPacks=entries.map(pickup)
  const available:number[]=[]
  let exit=start
  for(let i=0;i<entries.length;i++){
    const {cells}=explore(size,walls,doors,entries[i])
    const far=cells[cells.length-1]
    if(i===locks-1)exit=far
    else keys.push(pickup(far))
    for(const tile of cells)if(tile!==far && tile!==entries[i])available.push(tile)
  }
  const enemies:Guard[]=[]
  for(let i=0;i<guards;i++){
    // Distribute sentries along the route before using side passages.
    const mobile=options.behavior==='patrol'
    const target=mobile && i===0 ? (start+route[1])/2 : route[Math.floor((i+.5)*route.length/guards)]
    const index=available.indexOf(target)
    const at=available.splice(index<0?random(available.length):index,1)[0]
    const bot:Guard={...center(size,at),hp:2,shotAt:-1000,hurtAt:-1000,seenAt:-1}
    if(mobile){
      const {cells,previous}=explore(size,walls,doors,at)
      const path:number[]=[]
      for(let p=cells[cells.length-1];p!==at;p=previous[p])path.push(p)
      path.push(at)
      path.reverse()
      path.length=Math.min(path.length,5+i%4)
      // The first patrol passes the far side of the entrance. The player
      // can see a response as soon as the first card unlocks the door.
      if(i===0 && target===at && path[1]!==start)path.unshift(start)
      const index=path.indexOf(at),direction=index===0?1:-1
      const next=path[index+direction]??at
      bot.mode='patrol'
      bot.yaw=bearing(bot,center(size,next))
      bot.patrol={path,index,direction,next,lastSeen:-1,lastTile:-1,searchingUntil:-1}
    }
    enemies.push(bot)
  }
  return {
    size,walls,...center(size,spawn),yaw:0,pitch:0,exit:center(size,exit),
    keys,doors,ammoPacks,enemies,hp:100,ammo:Math.min(ammo,MAZE_MAGAZINE),
    reserve:Math.max(0,ammo-MAZE_MAGAZINE),reload:0,score:0,tick:0,
    shotAt:-1000,hurtAt:-1000,status:'playing',
  }
}

// Two 2-bit movement axes, signed 5-bit yaw and pitch deltas (degrees)
// and two buttons. Opposite movement and -16 degrees are reserved codes.
const axis=(v:number)=>v>0?1:v<0?2:0
const angle=(v:number)=>Math.round(Math.max(-15,Math.min(15,v)))&31
export function packMazeInput(forward=0,right=0,turn=0,look=0,fire=false,reload=false){
  return axis(forward)|(axis(right)<<2)|(angle(turn)<<4)|(angle(look)<<9)|(fire?16384:0)|(reload?32768:0)
}
export function validMazeInput(input:number){
  return Number.isInteger(input) && input>=0 && input<65536 && (input&3)!==3 &&
    (input&12)!==12 && ((input>>4)&31)!==16 && ((input>>9)&31)!==16
}

function blocked(s:MazeState,x:number,z:number){
  const i=z*s.size+x
  if(s.walls[i])return true
  for(const door of s.doors)if(!door.open && cell(s.size,door)===i)return true
  return false
}

function clear(s:MazeState,x:number,z:number){
  const left=Math.floor(x-radius),right=Math.floor(x+radius),top=Math.floor(z-radius),bottom=Math.floor(z+radius)
  return !blocked(s,left,top) && !blocked(s,right,top) && !blocked(s,left,bottom) && !blocked(s,right,bottom)
}

// Exact grid traversal from the player's eye to the sentry. When crossing
// a corner both adjoining tiles must be clear, in both shooting directions.
function visible(s:MazeState,target:Point){
  let x=Math.floor(s.x),z=Math.floor(s.z)
  const endX=Math.floor(target.x),endZ=Math.floor(target.z)
  const dx=target.x-s.x,dz=target.z-s.z,sx=Math.sign(dx),sz=Math.sign(dz)
  const tx=Math.abs(1/dx),tz=Math.abs(1/dz)
  let nextX=dx?(sx>0?x+1-s.x:s.x-x)*tx:Infinity
  let nextZ=dz?(sz>0?z+1-s.z:s.z-z)*tz:Infinity
  while(x!==endX || z!==endZ){
    if(x===endX){z+=sz;nextZ+=tz}
    else if(z===endZ){x+=sx;nextX+=tx}
    else if(Math.abs(nextX-nextZ)<1e-9){
      if(blocked(s,x+sx,z) || blocked(s,x,z+sz))return false
      x+=sx;z+=sz;nextX+=tx;nextZ+=tz
    }else if(nextX<nextZ){x+=sx;nextX+=tx}
    else {z+=sz;nextZ+=tz}
    if(blocked(s,x,z))return false
  }
  return true
}

function targetInSight(s:MazeState){
  const sin=Math.sin(s.yaw),cos=Math.cos(s.yaw),elevation=Math.cos(s.pitch)
  let nearest:Guard|undefined,dist=Infinity
  for(const bot of s.enemies){
    if(!bot.hp)continue
    const along=((bot.x-s.x)*sin-(bot.z-s.z)*cos)*elevation
    if(along<0 || along>=dist || distance2(s,bot)-along**2>.25**2 || !visible(s,bot))continue
    nearest=bot;dist=along
  }
  return nearest
}
const round=(n:number)=>Math.round(n*1e6)/1e6
function bearing(a:Point,b:Point){
  return Math.atan2(b.x-a.x,a.z-b.z)
}

// Reverse breadth-first search gives the next cardinal step towards the
// target. Run only at a cell center when off the normal patrol route.
function nextStep(s:MazeState,from:number,to:number){
  const {previous}=explore(s.size,s.walls,s.doors,to)
  return previous[from]>=0?previous[from]:from
}

function patrolGuard(s:MazeState,bot:Guard){
  const p=bot.patrol!
  const d2=distance2(s,bot)
  // A 120-degree field of view plus close proximity. Guards can react to
  // being hit from behind, but never to a player behind a wall or a door.
  const ahead=(s.x-bot.x)*Math.sin(bot.yaw!)-(s.z-bot.z)*Math.cos(bot.yaw!)
  const sees=d2<=36 && (bot.mode==='chase' || d2<=1.5**2 || bot.hurtAt===s.tick ||
    (ahead>0 && 4*ahead*ahead+1e-8>=d2)) && visible(s,bot)
  if(sees){
    if(bot.seenAt<0)bot.seenAt=s.tick
    p.lastSeen=s.tick
    p.lastTile=cell(s.size,s)
    bot.mode='chase'
    bot.yaw=bearing(bot,s)
  }else bot.seenAt=-1

  const tx=p.next%s.size+.5,tz=Math.floor(p.next/s.size)+.5
  const centered=bot.x===tx && bot.z===tz
  if(bot.mode==='chase' && !sees &&
      ((centered && p.next===p.lastTile) || s.tick-p.lastSeen>=180)){
    bot.mode='search'
    p.searchingUntil=s.tick+60
  }
  if(bot.mode==='search'){
    if(s.tick<p.searchingUntil){
      bot.yaw=(bot.yaw!+Math.PI/30)%(Math.PI*2)
      return false
    }
    bot.mode='patrol'
  }
  if(sees && d2<=1.1**2)return true
  if(centered){
    if(bot.mode==='chase'){
      p.next=nextStep(s,p.next,p.lastTile)
    }else{
      const index=p.path.indexOf(p.next)
      if(index<0)p.next=nextStep(s,p.next,p.path[p.index])
      else{
        if(index===0)p.direction=1
        if(index===p.path.length-1)p.direction=-1
        p.index=index
        p.next=p.path[index+p.direction]??p.next
      }
    }
  }
  const target=center(s.size,p.next)
  const speed=bot.mode==='chase'?.06:.025
  const move=(delta:number)=>Math.max(-speed,Math.min(speed,delta))
  const x=round(bot.x+move(target.x-bot.x)),z=round(bot.z+move(target.z-bot.z))
  if(!sees)bot.yaw=bearing(bot,target)
  if(clear(s,x,z)){
    bot.x=x
    bot.z=z
  }
  // A moving guard may have just crossed a corner. Recheck sight before
  // resolving damage at the new position.
  return sees && visible(s,bot)
}

export function stepMaze(s:MazeState,input:number){
  if(s.status!=='playing' || !validMazeInput(input))return
  s.tick++
  const turn=(input<<23)>>27,look=(input<<18)>>27
  s.yaw=((Math.round(s.yaw/degree)+turn+540)%360-180)*degree
  s.pitch=Math.max(-65,Math.min(65,Math.round(s.pitch/degree)+look))*degree
  const forward=(input&1)-((input>>1)&1),right=((input>>2)&1)-((input>>3)&1)
  if(forward || right){
    const speed=forward && right?Math.SQRT1_2*.1:.1
    const sin=Math.sin(s.yaw),cos=Math.cos(s.yaw)
    const x=round(s.x+speed*(sin*forward+cos*right)),z=round(s.z+speed*(sin*right-cos*forward))
    if(clear(s,x,s.z))s.x=x
    if(clear(s,s.x,z))s.z=z
  }
  for(let i=0;i<s.keys.length;i++){
    const key=s.keys[i]
    if(!key.taken && distance2(s,key)<=.51**2){
      key.taken=true
      s.doors[i].open=true
      s.doors[i].openedAt=s.tick
      s.score+=100
    }
  }
  for(const pack of s.ammoPacks){
    if(!pack.taken && distance2(s,pack)<=.45**2){
      pack.taken=true
      s.reserve+=MAZE_MAGAZINE
    }
  }
  const fire=input&16384
  if(s.reload>0 && --s.reload===0){
    const loaded=Math.min(s.reserve,MAZE_MAGAZINE-s.ammo)
    s.ammo+=loaded;s.reserve-=loaded
  }
  if(!s.reload){
    if(s.reserve>0 && s.ammo<MAZE_MAGAZINE && ((input&32768) || (!s.ammo && fire)))s.reload=MAZE_RELOAD
    else if(fire && s.ammo>0 && s.tick-s.shotAt>=5){
      s.ammo--;s.shotAt=s.tick
      const hit=targetInSight(s)
      if(hit){
        hit.hurtAt=s.tick
        if(--hit.hp===0)s.score+=50
      }
    }
  }
  for(const bot of s.enemies){
    if(!bot.hp || (bot.patrol ? !patrolGuard(s,bot) : distance2(s,bot)>36 || !visible(s,bot))){
      bot.seenAt=-1
      continue
    }
    if(bot.seenAt===-1)bot.seenAt=s.tick
    if(s.tick-bot.seenAt>=36 && s.tick-bot.shotAt>=48){
      bot.shotAt=s.hurtAt=s.tick
      s.hp=Math.max(0,s.hp-10)
    }
  }
  if(s.hp===0)s.status='lost'
  else if(distance2(s,s.exit)<=.4**2 && s.keys.every(k=>k.taken)){
    s.status='won';s.score+=250
  }else if(s.tick>=MAZE_LIMIT)s.status='lost'
}

// Produce a witness tape for Studio's playtest. Follow actual passable cells,
// rotate the camera and use normal player inputs without changing world state.
export function solveMaze(options:MazeOptions,seed:number):number[]{
  const s=createMaze(options,seed),tape:number[]=[]
  function send(input:number){
    if(s.status!=='playing')return
    tape.push(input)
    stepMaze(s,input)
  }
  function turnTo(desired:number){
    let turn=(desired-Math.round(s.yaw/degree)+540)%360-180
    while(turn){
      const delta=Math.min(15,Math.max(-15,turn))
      send(packMazeInput(0,0,delta))
      turn-=delta
    }
  }
  function fireAtTarget(){
    while(targetInSight(s) && (s.reserve || s.ammo) && s.status==='playing')send(packMazeInput(0,0,0,0,true))
  }
  for(const goal of [...s.keys,s.exit]){
    const start=cell(s.size,s)
    const {previous}=explore(s.size,s.walls,s.doors,start)
    const path:number[]=[]
    for(let tile=cell(s.size,goal);tile!==start;tile=previous[tile]){
      if(tile<0)return []
      path.push(tile)
    }
    while(path.length && s.status==='playing'){
      // A side passage can expose a whole battery of sentries. Clear the
      // oldest threats at each cell center before turning back to the path.
      const threats=s.enemies.filter(bot=>bot.seenAt>=0).sort((a,b)=>a.seenAt-b.seenAt)
      for(const bot of threats){
        if(!bot.hp)continue
        turnTo(Math.round(Math.atan2(bot.x-s.x,s.z-bot.z)/degree))
        fireAtTarget()
      }
      const diff=path.pop()!-cell(s.size,s)
      const desired=diff===1?90:diff===-1?-90:diff===s.size?180:0
      turnTo(desired)
      for(let step=0;step<10 && s.status==='playing';step++){
        fireAtTarget()
        send(packMazeInput(1))
      }
    }
  }
  return tape
}
