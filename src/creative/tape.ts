export type CreativeInput={
  forward?:number;right?:number;turn?:number;look?:number
  fire?:boolean;jump?:boolean;use?:boolean;reload?:boolean
}
export const HZ=30
export const MAX_TICKS=30*60*HZ
export const MAX_REPLAY_KIB=Math.ceil(MAX_TICKS*4/1024)+4
const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'
const quantize=(n:number|undefined,scale:number,max:number)=>
  Math.max(-max,Math.min(max,Math.round((n??0)*scale)))||0

// A single input record contains two joystick axes, two half-degree mouse
// deltas and four buttons. Quantize *before* simulating for exact replays.
export function pack(input:CreativeInput){
  return (quantize(input.forward,3,3)&7) | (quantize(input.right,3,3)&7)<<3 |
    (quantize(input.turn,2,63)&127)<<6 | (quantize(input.look,2,63)&127)<<13 |
    (input.fire?1<<20:0) | (input.jump?1<<21:0) | (input.use?1<<22:0) | (input.reload?1<<23:0)
}
export function encode(value:number){
  return alphabet[value&63]+alphabet[value>>6&63]+alphabet[value>>12&63]+alphabet[value>>18&63]
}
export function decode(data:string,i:number){
  return alphabet.indexOf(data[i]) | alphabet.indexOf(data[i+1])<<6 |
    alphabet.indexOf(data[i+2])<<12 | alphabet.indexOf(data[i+3])<<18
}
export function validCreativeTape(tape:unknown):tape is string{
  if(typeof tape!=='string'||tape.length%4||tape.length>4*MAX_TICKS)return false
  for(let i=0;i<tape.length;i+=4){
    const n=decode(tape,i)
    if(n<0 || (n&7)===4 || (n>>3&7)===4 || (n>>6&127)===64 || (n>>13&127)===64)return false
  }
  return true
}
