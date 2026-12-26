import {DataArrayTexture,LinearFilter,LinearMipmapLinearFilter,RepeatWrapping,type Material} from 'three'

// Build the material library locally so portable players and offline creations
// have exactly the same assets. One layer per finish avoids atlas bleed at
// lower mips. RG store a tangent normal, B the pigment/cavity mask, A polish.
export const layers=['steel','mail','cloth','leather','wood','stone','skin','crystal'] as const
const clamp=(x:number)=>x<0?0:x>1?1:x
const fold=(x:number)=>Math.abs(x-Math.floor(x)-.5)*2
const tau=Math.PI*2
const noise=new Float32Array(128*128)
let seed=94171
for(let i=0;i<noise.length;i++){
  seed=Math.imul(1664525,seed)+1013904223|0
  noise[i]=seed/2147483648
}
function grain(x:number,y:number,N:number){
  x*=N;y*=N
  const i=Math.floor(x),j=Math.floor(y),mask=N-1
  const a=i&mask,b=(i+1)&mask,c=(j&mask)*128,d=((j+1)&mask)*128
  const u=x-i,v=y-j,t=u*u*(3-2*u),s=v*v*(3-2*v)
  return (noise[a+c]+(noise[b+c]-noise[a+c])*t)*(1-s)+(noise[a+d]+(noise[b+d]-noise[a+d])*t)*s
}

// Periodic height fields. Derive the normal from adjacent texels, including
// across tile boundaries. Work can be suspended at any row during play.
export function surfaceBake(side:number){
  if(side<32||side>1024||side&(side-1))throw Error('Invalid surface resolution')
  const area=side*side,bytes=new Uint8Array(area*layers.length*4)
  const heights=new Float32Array(area)
  const sn=new Float32Array(side)
  for(let i=0;i<side;i++)sn[i]=Math.sin(tau*i/side)
  const mask=side-1
  let line=0
  function next(){
    const k=Math.floor(line/(side*2)),y=line&mask
    if(k>=layers.length)return false
    line++
    const start=(k*area+y*side)*4
    if((line-1)&side){
      const du=side/512*(k===6?.24:k===7?.46:.93)
      for(let x=0;x<side;x++){
        const i=start+4*x
        const dx=(heights[y*side+((x-1)&mask)]-heights[y*side+((x+1)&mask)])*du
        const dy=(heights[((y-1)&mask)*side+x]-heights[((y+1)&mask)*side+x])*du
        const norm=127/Math.sqrt(1+dx*dx+dy*dy)
        bytes[i]=Math.round(128+dx*norm);bytes[i+1]=Math.round(128+dy*norm)
      }
    }else{
      const v=y/side
      for(let x=0;x<side;x++){
        const u=x/side,i=start+x*4
        const cloud=grain(u,v,4),pore=grain(u,v,64)
        const fine=noise[(x*13+y*79+x*y*17)&16383]
        let h:number,c:number,r:number
        switch(k){
          case 0:{ // Satin alloy with chasing, nicks and fine brushed streaks.
            const a=fold(2*u+2*v),b=fold(2*u-2*v)
            const braid=fold(2*v+.19*sn[(x*4)&mask])
            const pattern=Math.min(Math.abs(Math.min(a,b)-.16),Math.abs(braid-.64))
            const etch=clamp(1-pattern*25),lip=clamp(1-Math.abs(pattern-.055)*39)
            const brush=grain(cloud*.021,v,128)
            const scuff=clamp((Math.abs(pore)-.64)*6)
            h=lip*.17-etch*.52+brush*.072+fine*.034-scuff*.10
            c=.54+lip*.33-etch*.42+brush*.098+cloud*.054-scuff*.15
            r=.4+brush*.16+etch*.45-lip*.26+cloud*.14+fine*.035
            break
          }
          case 1:{ // Overlapping scales with scalloped edges and a central rib.
            const row=Math.floor(v*8),a=fold(8*u+.5*(row%2)),z=v*8-row
            const height=z-.34*a*a
            const edge=clamp(1-Math.abs(height-.12)*17)
            const groove=clamp(1-Math.abs(height-.036)*20)
            const scale=clamp(1.06-a*.62-z*.45)
            h=scale+edge*.58-groove*.47+pore*.05
            c=.26+scale*.50+edge*.29-groove*.24+pore*.075
            r=.48+groove*.40-edge*.22+cloud*.11
            break
          }
          case 2:{ // Jacquard brocade with a repeating vine and twill threads.
            const a=fold(u*2+.14*sn[(4*y)&mask]),b=fold(v*2)
            const d=fold(u+v)
            const binding=clamp(1-Math.abs(a+b*.65-.71)*14)
            const petal=clamp(1-Math.abs(fold(4*u)+fold(4*v)-.48)*11)
            const weave=sn[(64*x+32*y)&mask]*.56+sn[(64*y-32*x)&mask]*.44
            h=weave*.21+binding*.36+petal*.14+d*.37+fine*.036
            c=.36+binding*.41+petal*.16+weave*.18+d*.18+cloud*.05
            r=.65-binding*.39+weave*.12+fine*.085
            break
          }
          case 3:{ // Tumbled hide with a stitched double seam.
            const p=Math.abs(pore)*.52+Math.abs(grain(u,v,32))*.43
            const seam=Math.abs(fold(2*u)-.81)
            const cord=clamp(1-seam*20)*clamp(2.-fold(24*v)*2.6)
            const cut=clamp(1-Math.abs(seam-.065)*37)
            h=cord*.67-cut*.32+p*.34+.20*cloud+.08*fine
            c=.41+p*.22+cord*.45-cut*.26+cloud*.14+fine*.046
            r=.56+cloud*.14+p*.16-cord*.47
            break
          }
          case 4:{ // Quarter-sawn wood, alternating earlywood and latewood.
            const knot=1/(1+19*(fold(u)*fold(u)+fold(v)*fold(v)))
            const wave=fold(13*u+.34*cloud+.095*grain(u,v,16)+.07*sn[y]+2.1*knot)
            const line=wave*wave*wave*wave
            h=wave*.22-line*.34+fine*.039+cloud*.18
            c=.57+cloud*.16-line*.27-knot*.19+fine*.044
            r=.48+line*.19-knot*.18+cloud*.12
            break
          }
          case 5:{ // Stratified granite with bright mineral inclusions and faults.
            const flake=grain(u,v,16),fault=clamp(1-Math.abs(grain(u,v,8)+cloud*.4+pore*.085)*18)
            const vein=clamp(1-15*Math.abs(cloud+.35*flake+.05*pore-.25))
            h=cloud*.45+flake*.32+pore*.15+fine*.045-fault*.41
            c=.51+.15*cloud+.13*flake+.09*pore+.06*fine-.27*fault+.18*vein
            r=.54+.10*flake+.19*pore+fault*.29-vein*.19
            break
          }
          case 6:{ // Diffuse, low relief skin.
            h=.16*pore+.13*fine+.09*cloud
            c=.50+cloud*.12+pore*.04+fine*.021
            r=.51+.09*cloud+.08*fine
            break
          }
          default:{ // Small refractive facets inside the crystal.
            const a=fold(3*u+v),b=fold(3*v-u),f=fold(a+b)
            const bevel=clamp(1-Math.abs(a-b)*29)
            h=Math.min(a,b)*1.68+f*.48
            c=.28+f*.26+a*.12+b*.08+bevel*.48+.09*cloud
            r=.18+(1-f)*.27
          }
        }
        heights[y*side+x]=h
        bytes[i+2]=Math.round(255*clamp(c))
        bytes[i+3]=Math.round(255*clamp(r))
      }
    }
    return line<2*side*layers.length
  }
  return {bytes,next}
}

function texture(bytes:Uint8Array<ArrayBuffer>,side:number){
  const map=new DataArrayTexture(bytes,side,side,layers.length)
  map.wrapS=map.wrapT=RepeatWrapping
  map.minFilter=LinearMipmapLinearFilter
  map.magFilter=LinearFilter
  map.generateMipmaps=true
  map.anisotropy=4
  map.name='Jotcade surface normals, pigment and roughness'
  map.needsUpdate=true
  return map
}
function library(){
  const preview=surfaceBake(64)
  while(preview.next()){/* first frame */}
  const uniform={value:texture(preview.bytes,64)}
  const compact=typeof matchMedia==='function'&&matchMedia('(pointer:coarse)').matches
  const side=compact?256:typeof navigator!=='undefined'&&navigator.hardwareConcurrency>=8?1024:512
  let cancel:undefined|(()=>void)
  if(typeof window!=='undefined'){
    const bake=surfaceBake(side)
    const schedule=()=>{
      if(typeof window.requestIdleCallback==='function'){
        const id=window.requestIdleCallback(t=>run(Math.min(5,Math.max(1.3,t.timeRemaining()))),{timeout:70})
        cancel=()=>window.cancelIdleCallback(id)
      }else{
        const id=window.setTimeout(()=>run(3),12)
        cancel=()=>window.clearTimeout(id)
      }
    }
    const run=(ms:number)=>{
      const end=performance.now()+ms
      while(bake.next()){
        if(performance.now()>=end){schedule();return}
      }
      cancel=undefined
      const prior=uniform.value
      uniform.value=texture(bake.bytes,side)
      prior.dispose()
    }
    schedule()
  }
  return {uniform,users:0,close(){cancel?.();uniform.value.dispose()}}
}
let active:ReturnType<typeof library>|undefined

// Shader uniforms hold the same object throughout streaming, including when
// the browser restores a lost context. The last owner cancels unfinished work.
export function useSurfaces(owner:Material){
  const set=active??=library()
  set.users++
  const release=()=>{
    owner.removeEventListener('dispose',release)
    if(--set.users===0){set.close();active=undefined}
  }
  owner.addEventListener('dispose',release)
  return set.uniform
}
