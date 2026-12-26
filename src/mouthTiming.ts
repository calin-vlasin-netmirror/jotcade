import type {ModelRig} from './modelSpec'

// Numeric animation keys only. Neither the original sound nor the transcript
// belongs in a shared model. Each take lasts at most twelve seconds.
export const mouthHz=20
export type MouthTake={keys:number[];source:'WAV'|'Text'}

function normalize(levels:number[],source:MouthTake['source']):MouthTake{
  const peak=Math.max(0,...levels)
  if(peak<.002)throw Error('Choose a sample with audible speech.')
  const keys=[0]
  let mouth=0
  for(const level of levels){
    const target=Math.min(1,Math.max(0,level/peak-.05)*1.55)
    mouth+=(target-mouth)*(target>mouth?.84:.59)
    keys.push(+mouth.toFixed(3))
  }
  keys.push(0)
  return {source,keys}
}

export function wavTiming(bytes:ArrayBuffer):MouthTake{
  const fail=()=>{throw Error('Choose a 16-bit PCM WAV file, mono or stereo, up to 12 seconds and 4 MB.')}
  if(bytes.byteLength<44||bytes.byteLength>4194304)fail()
  const view=new DataView(bytes)
  const u16=(i:number)=>view.getUint16(i,true),u32=(i:number)=>view.getUint32(i,true)
  if(u32(0)!==0x46464952||u32(8)!==0x45564157)fail()
  let rate=0,channels=0,start=0,length=0,chunks=0
  for(let p=12;p+8<=bytes.byteLength;){
    const id=u32(p),size=u32(p+4)
    p+=8
    if(p+size>bytes.byteLength||++chunks>256)fail()
    if(id===0x20746d66){
      if(size<16||u16(p)!==1||u16(p+14)!==16)fail()
      channels=u16(p+2);rate=u32(p+4)
    }
    if(id===0x61746164){start=p;length=size}
    p+=size+(size%2)
  }
  if(!start||!length||![1,2].includes(channels)||rate<8000||rate>96000||
    length%(2*channels)||length>12*rate*2*channels)fail()
  const levels:number[]=[]
  const window=Math.ceil(rate/mouthHz)*channels*2
  for(let p=start;p<start+length;p+=window){
    let sum=0
    const end=Math.min(p+window,start+length)
    for(let i=p;i<end;i+=2)sum+=(view.getInt16(i,true)/32768)**2
    levels.push(Math.sqrt(2*sum/(end-p)))
  }
  return normalize(levels,'WAV')
}

export function speechTiming(text:string){
  const levels:number[]=[]
  const normalized=text.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase()
  for(const c of normalized){
    if(/[aeiouy]/.test(c))levels.push(.62,'ao'.includes(c)?.99:.76)
    else if(/[.,!?]/.test(c))levels.push(0,0,0,0,0)
    else levels.push(/[bmp\s]/.test(c)?0:.18)
    if(levels.length>235)throw Error('Use a shorter line for a 12-second animation.')
  }
  return normalize(levels,'Text')
}
export function mouthAt(take:MouthTake,time:number){
  const t=(time*mouthHz)%(take.keys.length-1),i=Math.floor(t)
  return take.keys[i]+(take.keys[i+1]-take.keys[i])*(t-i)
}
export function addMouthClip(rig:ModelRig,take:MouthTake,face:number,strength:number){
  if(rig.clips.length>=6||!rig.faces[face])throw Error('Choose a face shape and leave a slot for a new clip.')
  const values=take.keys.flatMap(v=>rig.rest.map((base,k)=>k===face?+(v*strength).toFixed(3):base))
  const times=take.keys.map((_,i)=>i/mouthHz)
  rig.active=rig.clips.length
  rig.clips.push({name:'Speech '+(rig.active+1),tracks:[{node:0,path:'weights',times,values,step:false}]})
}
