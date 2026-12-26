// Coordinates are relative to the centre of the directions, with ±1 at the
// four edges. Keep the middle neutral so one thumb can steer, stop, and
// change direction without lifting. Restrict output to this game's bindings.
export const directions=[['Left',1],['Up',4],['Down',8],['Right',2]] as const

export function steer(mask:number,x:number,y:number){
  const active=directions.filter(([,bit])=>mask&bit)
  if(!active.length)return 0
  if(active.length===1)return active[0][1]
  if(active.length===2)return active[x<0?0:1][1]
  const dx=Math.abs(x),dy=Math.abs(y)
  if(Math.max(dx,dy)<.22)return 0
  const horizontal=dx>dy*.44?(x<0?1:2):0
  const vertical=dy>dx*.44?(y<0?4:8):0
  return (horizontal|vertical)&mask
}
