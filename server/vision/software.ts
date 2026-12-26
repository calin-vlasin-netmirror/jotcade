import {Color,Matrix4,Vector3,type PerspectiveCamera} from 'three'
import type {FreeFrame} from '../../src/creative/free/api'
import {background,colorReader,drawFlat} from '../../src/creative/free/drawing'
import {makeScene} from '../../src/creative/free/scene'
import {sceneOverlay} from '../../src/creative/free/worldLabels'
import {gridHeights,worldSpec} from '../../src/creative/free/worldTiles'

// Cloudflare Quick Actions does not provide WebGL. Project the same Three.js
// meshes and camera into a bounded depth buffer. This checks composition,
// occlusion and HUD layout, not shader quality, lighting or GPU performance.
function raster(ctx:CanvasRenderingContext2D,camera:PerspectiveCamera){
  const {width,height}=ctx.canvas
  const pixels=ctx.getImageData(0,0,width,height)
  const depth=new Float32Array(width*height)
  const sx=width*.5*camera.projectionMatrix.elements[0]
  const sy=height*.5*camera.projectionMatrix.elements[5]
  const light=new Vector3(.45,.8,.4).normalize(),normal=new Vector3(),edge=new Vector3()
  const tint=new Color()
  let budget=32_000_000,triangles=0
  function paint(a:Vector3,b:Vector3,c:Vector3,color:Color){
    const za=-1/a.z,zb=-1/b.z,zc=-1/c.z
    const ax=width/2+a.x*za*sx,ay=height/2-a.y*za*sy
    const bx=width/2+b.x*zb*sx,by=height/2-b.y*zb*sy
    const cx=width/2+c.x*zc*sx,cy=height/2-c.y*zc*sy
    const area=(by-cy)*(ax-cx)+(cx-bx)*(ay-cy)
    if(area>=-.01)return
    const left=Math.max(0,Math.floor(Math.min(ax,bx,cx))),right=Math.min(width,Math.ceil(Math.max(ax,bx,cx)))
    const top=Math.max(0,Math.floor(Math.min(ay,by,cy))),bottom=Math.min(height,Math.ceil(Math.max(ay,by,cy)))
    if(right<=left||bottom<=top)return
    budget-=(right-left)*(bottom-top)
    if(budget<0)throw Error('3D capture exceeded its fill budget')
    normal.subVectors(b,a).cross(edge.subVectors(c,a)).normalize()
    tint.copy(color).multiplyScalar(.6+.66*Math.max(0,normal.dot(light))).convertLinearToSRGB()
    const r=255*tint.r,g=255*tint.g,blue=255*tint.b
    for(let y=top;y<bottom;y++)for(let x=left;x<right;x++){
      const dx=x+.5-cx,dy=y+.5-cy
      const p=((by-cy)*dx+(cx-bx)*dy)/area
      const q=((cy-ay)*dx+(ax-cx)*dy)/area
      if(p<0||q<0||p+q>1)continue
      const z=p*za+q*zb+(1-p-q)*zc
      const index=y*width+x
      if(z<1/camera.far||z<=depth[index])continue
      depth[index]=z
      pixels.data[4*index]=r
      pixels.data[4*index+1]=g
      pixels.data[4*index+2]=blue
      pixels.data[4*index+3]=255
    }
  }
  function triangle(a:Vector3,b:Vector3,c:Vector3,color:Color){
    if(++triangles>400_000)throw Error('3D capture exceeded its mesh budget')
    const plane=-camera.near
    if(a.z<=plane&&b.z<=plane&&c.z<=plane)return paint(a,b,c,color)
    if(a.z>plane&&b.z>plane&&c.z>plane)return
    // Clip triangles crossing the eye plane before perspective division.
    const vertices:Vector3[]=[]
    let previous=c
    for(const next of [a,b,c]){
      if((previous.z<=plane)!==(next.z<=plane)){
        vertices.push(previous.clone().lerp(next,(plane-previous.z)/(next.z-previous.z)))
      }
      if(next.z<=plane)vertices.push(next)
      previous=next
    }
    for(let i=2;i<vertices.length;i++)paint(vertices[0],vertices[i-1],vertices[i],color)
  }
  return {triangle,finish(){ctx.putImageData(pixels,0,0);return triangles}}
}

export function drawSoftware(canvas:HTMLCanvasElement,frame:FreeFrame){
  const {commands,tick}=frame
  const ctx=canvas.getContext('2d')!,color=colorReader(),solid=colorReader(true)
  const sky=commands.filter(c=>['clear','gradient','sky','backdrop'].includes(c.op))
  drawFlat(ctx,sky,color,false,undefined,tick)
  const scene=makeScene(true,true)
  try{
    // A procedural surface is the same box and tint with a GPU material.
    scene.update(commands.map(({op,args})=>({op,args})),solid,new Color(background(sky,solid)[1]))
    const {camera}=scene
    camera.updateMatrixWorld(true)
    const {triangle,finish}=raster(ctx,camera)
    const instance=new Matrix4(),tint=new Color()
    for(const mesh of Object.values(scene.batches)){
      if(!mesh.count)continue
      const {index,attributes}=mesh.geometry
      const vertices=Array.from({length:attributes.position.count},()=>new Vector3())
      for(let n=0;n<mesh.count;n++){
        mesh.getMatrixAt(n,instance)
        mesh.getColorAt(n,tint)
        instance.premultiply(camera.matrixWorldInverse)
        vertices.forEach((v,i)=>v.fromBufferAttribute(attributes.position,i).applyMatrix4(instance))
        const vertex=(i:number)=>vertices[index?index.getX(i):i]
        for(let i=0;i<(index?.count??vertices.length);i+=3)triangle(vertex(i),vertex(i+1),vertex(i+2),tint)
      }
    }
    const terrain=commands.find(c=>c.op==='streamWorld')?.args
    if(terrain){
      const spec=worldSpec(terrain[0],terrain[1],terrain[2])
      const land=new Color(spec.biome==='desert'?'#d9a763':'#729c72'),water=new Color('#2184aa')
      const col=Math.floor(camera.position.x/64),row=Math.floor(camera.position.z/64)
      for(let z=row-1;z<=row+1;z++)for(let x=col-1;x<=col+1;x++){
        const heights=gridHeights(spec,x,z)
        const vertices=Array.from(heights,(y,k)=>new Vector3(
          x*64+k%33*2,spec.biome==='islands'?Math.max(0,y):y,z*64+Math.floor(k/33)*2,
        ).applyMatrix4(camera.matrixWorldInverse))
        for(let j=0;j<32;j++)for(let i=0;i<32;i++){
          const k=j*33+i,shade=heights[k]<0?water:land
          triangle(vertices[k],vertices[k+33],vertices[k+1],shade)
          triangle(vertices[k+1],vertices[k+33],vertices[k+34],shade)
        }
      }
    }
    canvas.dataset.drawCalls=String(finish())
    canvas.dataset.renderer='software'
    canvas.dataset.tick=String(tick)
    const hud=document.createElement('canvas')
    hud.width=canvas.width
    hud.height=canvas.height
    drawFlat(hud.getContext('2d')!,sceneOverlay(camera,commands),color,true)
    ctx.drawImage(hud,0,0)
  }finally{scene.dispose()}
}
