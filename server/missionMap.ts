// All gameplay coordinates come from the same grid. The model chooses a seed
// and scale, never wall strings or a list of independent world coordinates.
export type Cell=[number,number]
export function missionMap(size:number,seed:number){
  const mid=size>>1,end=size-2
  const grid=Array.from({length:size},()=>Array<string>(size).fill('#'))
  let state=seed
  const pick=(n:number)=>{
    state=(Math.imul(state,1664525)+1013904223)>>>0
    return Math.floor(n*state/4294967296)
  }
  const stack:Cell[]=[[mid,end]]
  grid[end][mid]='.'
  while(stack.length){
    const [x,z]=stack[stack.length-1]
    const next:Cell[]=[[x-2,z],[x+2,z],[x,z-2],[x,z+2]]
    const fresh=next.filter(([a,b])=>a>0&&a<=end&&b>0&&b<=end&&grid[b][a]==='#')
    if(!fresh.length){stack.pop();continue}
    const [a,b]=fresh[pick(fresh.length)]
    grid[(b+z)/2][(a+x)/2]=grid[b][a]='.'
    stack.push([a,b])
  }
  const clear=(x:number,z:number,w:number,h:number)=>{
    for(let row=z;row<z+h;row++)grid[row].fill('.',x,x+w)
  }
  // Two bent approaches leave the target out of direct sight at spawn.
  // Cross passages reconnect both ends of each closed central shortcut.
  clear(mid-2,mid-2,5,5)
  for(const sign of [1,-1]){
    const edge=sign===1?end:1
    const turn=edge-sign*2
    const inner=mid+sign*2
    clear(mid,Math.min(edge,turn),1,3)
    clear(mid-4,turn,9,1)
    clear(mid-4,inner,9,1)
    for(const x of [mid-4,mid+4])clear(x,Math.min(turn,inner),1,Math.abs(turn-inner)+1)
    clear(mid,turn-2*sign,5,1)
    grid[turn-sign][mid]='#'
    for(const x of [2,end-3])clear(x,sign===1?end-3:2,3,3)
  }
  // Keep guaranteed placements clear of both spawn and the fire objective.
  const flip=pick(2)?-1:1
  const cells=(points:Cell[]):Cell[]=>points.map(([x,z])=>[mid+flip*x,z])
  const guards=cells([[4,mid+2],[-4,mid-2],[-4,mid+2],[4,3],[0,mid-2],[-6,mid],[6,mid],[2,3]])
  const gun:Cell=[mid+flip*2,end-2]
  const meds=cells([[-2,mid-2],[-2,end-2],[3-mid,3],[mid-3,end-2]])
  const ammo=cells([[4,end-2],[-3,mid+2],[3-mid,end-2],[mid-3,3]])
  const lamps=cells([[0,end-2],[4,mid+3],[-4,mid-3],[0,3],[0,mid]])
  return {map:grid.map(row=>row.join('')),mid,end,guards,gun,meds,ammo,lamps}
}
