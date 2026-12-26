import type {ArenaState,Point,Unit} from './types'

// A per-tick broad phase. Normal steps travel <17m and a search needs at
// most 155m + 26m unit radius, so adjacent 200m buckets cover every query.
// A dash invalidates the index immediately. For small waves a plain scan is
// faster. The derived buckets are never stored or serialized in a checkpoint.
const N=5, index=(v:number)=>Math.min(4,Math.max(0,Math.floor(v/200)))
type Buckets={tick:number; cells:Unit[][]; candidates:(Unit[]|null)[]}
const grids=new WeakMap<ArenaState,Buckets>()
export function relocated(s:ArenaState){const grid=grids.get(s);if(grid)grid.tick=-1}
function rebuild(s:ArenaState,g:Buckets){
  for(const cells of g.cells)cells.length=0
  g.candidates.fill(null)
  for(const u of s.units)if(u.hp>0)g.cells[index(u.x)+N*index(u.y)].push(u)
  g.tick=s.tick
}
export function near(s:ArenaState,p:Point){
  if(s.units.length<75)return s.units
  let grid=grids.get(s)
  if(!grid){
    grid={tick:-1,cells:Array.from({length:25},()=>[]),candidates:Array(25).fill(null)}
    grids.set(s,grid)
  }
  if(grid.tick!==s.tick)rebuild(s,grid)
  const x=index(p.x),y=index(p.y),k=x+y*N
  if(grid.candidates[k])return grid.candidates[k]!
  const units:Unit[]=[]
  for(let i=Math.max(0,y-1);i<=Math.min(4,y+1);i++){
    for(let j=Math.max(0,x-1);j<=Math.min(4,x+1);j++)units.push(...grid.cells[j+i*N])
  }
  return grid.candidates[k]=units
}
