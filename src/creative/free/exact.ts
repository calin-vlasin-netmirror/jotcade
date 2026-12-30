// In a room every screen computes the game for itself. Browsers may differ in the last digit of a sine or a length,
// and that is enough to let two worlds drift apart. While such a game takes a step, these results are rounded.
let rounding=false
export function exactly<T>(on:boolean,run:()=>T):T{
  const before=rounding
  rounding=on
  try{return run()}finally{rounding=before}
}
export const even=(value:number)=>rounding?Math.fround(value):value
