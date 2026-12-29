// One library model, as scripts/models/convert.mjs packs it: a compressed file
// with a short description, two levels of detail and sampled poses.
export type Clip={name:string;start:number;frames:number;seconds:number;loop:boolean}
export type ModelData={
  corners:number;near:Uint16Array|Uint32Array;far:Uint16Array|Uint32Array
  position:Float32Array;normal:Int8Array;coat:Uint8Array
  /** First bone, second bone and the pull of the first. Empty when nothing moves. */
  pull:Uint8Array
  bones:number
  /** Three rows of a matrix for each bone, bones side by side, one line per pose. */
  poses:Float32Array
  clips:Map<string,Clip>
  /** How bright the parts that take the game's color are on average. */
  paint:number
}
type Head={v:number;n:number;near:number;far:number;reach:number;bones:number;slide:number;paint:number
  clips:{name:string;frames:number;seconds:number;loop:boolean}[]}

export async function unpack(file:ArrayBuffer){
  const stream=new Blob([file]).stream().pipeThrough(new DecompressionStream('gzip'))
  return readModel(await new Response(stream).arrayBuffer())
}
export function readModel(buffer:ArrayBuffer):ModelData{
  const [mark,length]=new Uint32Array(buffer,0,2)
  if(mark!==0x314d434a)throw Error('Not a Jotcade model')
  const head=JSON.parse(new TextDecoder().decode(new Uint8Array(buffer,8,length))) as Head
  if(head.v!==1)throw Error('Unknown model version')
  let at=8+length
  const align=()=>{at+=(4-at%4)%4}
  function take<T>(Kind:{new(b:ArrayBuffer,o:number,n:number):T;BYTES_PER_ELEMENT:number},n:number){
    align()
    const part=new Kind(buffer,at,n)
    at+=n*Kind.BYTES_PER_ELEMENT
    return part
  }
  const Index=head.n<65536?Uint16Array:Uint32Array
  const near=take<Uint16Array|Uint32Array>(Index,head.near),far=take<Uint16Array|Uint32Array>(Index,head.far)
  const place=take(Int16Array,head.n*3)
  const frames=head.clips.reduce((sum,c)=>sum+c.frames,0)
  const moves=take(Int16Array,frames*head.bones*8)
  const normal=take(Int8Array,head.n*3),coat=take(Uint8Array,head.n*4),pull=take(Uint8Array,head.bones?head.n*3:0)
  const position=Float32Array.from(place,v=>v/32767*head.reach)
  const poses=new Float32Array(frames*head.bones*12)
  for(let i=0,o=0;i<moves.length;i+=8,o+=12){
    const x=moves[i]/32767,y=moves[i+1]/32767,z=moves[i+2]/32767,w=moves[i+3]/32767,s=moves[i+7]/32767*4
    const [tx,ty,tz]=[moves[i+4],moves[i+5],moves[i+6]].map(v=>v/32767*head.slide)
    poses.set([
      s*(1-2*(y*y+z*z)),s*2*(x*y-z*w),s*2*(x*z+y*w),tx,
      s*2*(x*y+z*w),s*(1-2*(x*x+z*z)),s*2*(y*z-x*w),ty,
      s*2*(x*z-y*w),s*2*(y*z+x*w),s*(1-2*(x*x+y*y)),tz,
    ],o)
  }
  let start=0
  const clips=new Map(head.clips.map(c=>{
    const clip={...c,start}
    start+=c.frames
    return [c.name,clip] as const
  }))
  return {corners:head.n,near,far,position,normal,coat,pull,bones:head.bones,poses,clips,paint:head.paint}
}
