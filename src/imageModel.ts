import {importByteLimit,isModelSpec,type ModelPiece,type ModelSpec} from './modelSpec'

// Closed relief from a small sprite. Generate the outline and the visible
// step between adjacent heights once. Use one batch per palette color.
export function emboss(rgba:Uint8ClampedArray,n=20):ModelSpec{
  const groups=new Map<number,ModelPiece>()
  const pixel=(x:number,y:number)=>(y*n+x)*4
  function depth(x:number,y:number){
    const p=pixel(x,y)
    if(x<0||y<0||x>=n||y>=n||rgba[p+3]<110)return 0
    return 3+Math.round((rgba[p]+2*rgba[p+1]+rgba[p+2])/170)
  }
  const step=5
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const z=depth(x,y)
    if(!z)continue
    const i=pixel(x,y)
    const tone=(a:number)=>[32,128,225][Math.round(a/128)]
    const rgb=tone(rgba[i])*65536+tone(rgba[i+1])*256+tone(rgba[i+2])
    let part=groups.get(rgb)
    if(!part){
      part={shape:'box',color:'#'+rgb.toString(16).padStart(6,'0'),joint:'body',glow:false,
        x:0,y:0,z:0,w:1,h:1,d:1,rx:0,ry:0,rz:0,vertices:[]}
      groups.set(rgb,part)
    }
    const quad=(a:number[],b:number[],c:number[],d:number[])=>part!.vertices!.push(...a,...b,...c,...a,...c,...d)
    const l=x*step-50,r=l+step,t=50-y*step,b=t-step
    const corners=[[l,b],[r,b],[r,t],[l,t]]
    quad([l,b,z],[r,b,z],[r,t,z],[l,t,z])
    quad([l,t,0],[r,t,0],[r,b,0],[l,b,0])
    for(const [k,other] of [depth(x,y+1),depth(x+1,y),depth(x,y-1),depth(x-1,y)].entries()){
      if(other>=z)continue
      const a=corners[k],c=corners[(k+1)%4]
      quad([...a,other],[...c,other],[...c,z],[...a,z])
    }
  }
  const model={version:2 as const,parts:Array.from(groups.values())}
  if(!isModelSpec(model)||JSON.stringify(model).length>importByteLimit)throw Error('Choose a simple visible sprite with a clear outline.')
  return model
}
export async function spriteRelief(file:File){
  const bitmap=await createImageBitmap(file,{resizeWidth:20,resizeHeight:20,resizeQuality:'high'})
  try{
    const canvas=document.createElement('canvas')
    canvas.width=canvas.height=20
    const ctx=canvas.getContext('2d')!
    ctx.drawImage(bitmap,0,0)
    return emboss(ctx.getImageData(0,0,20,20).data)
  }finally{bitmap.close()}
}
