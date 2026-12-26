import { Matrix3, Matrix4, Mesh, Vector3, type Group, type PerspectiveCamera } from 'three'

const buffers=new WeakMap<Group,{image:ImageData;depth:Float32Array}>()

// Preview only, when this device cannot create a WebGL context. A depth test
// keeps small details like eyes visible where they intersect larger pieces.
export function drawModel2d(ctx:CanvasRenderingContext2D,root:Group,camera:PerspectiveCamera):void {
  const {width:w,height:h}=ctx.canvas
  if(!w || !h || !root.visible)return
  let frame=buffers.get(root)
  if(!frame || frame.image.width!==w || frame.image.height!==h){
    frame={image:ctx.createImageData(w,h),depth:new Float32Array(w*h)}
    buffers.set(root,frame)
  }
  const {image,depth}=frame,pixels=image.data
  pixels.fill(0)
  depth.fill(1)
  const a=new Vector3(),b=new Vector3(),c=new Vector3(),n=new Vector3()
  const view=new Matrix4(),projection=new Matrix4(),normalMatrix=new Matrix3()
  root.updateMatrixWorld()
  camera.updateMatrixWorld()
  for(const mesh of root.children){
    if(!(mesh instanceof Mesh) || !mesh.visible)continue
    const {position,normal,paint}=mesh.geometry.attributes
    view.multiplyMatrices(camera.matrixWorldInverse,mesh.matrixWorld)
    normalMatrix.getNormalMatrix(view)
    projection.multiplyMatrices(camera.projectionMatrix,view)
    const project=(v:Vector3,i:number)=>{
      v.fromBufferAttribute(position,i).applyMatrix4(projection)
      v.set((1+v.x)*w/2-.5,(1-v.y)*h/2-.5,v.z)
    }
    for(let i=0;i<position.count;i+=3){
      project(a,i)
      project(b,i+1)
      project(c,i+2)
      const bx=b.x-a.x,by=b.y-a.y,cx=c.x-a.x,cy=c.y-a.y
      const area=bx*cy-by*cx
      if(area>=0)continue
      n.fromBufferAttribute(normal,i).applyNormalMatrix(normalMatrix)
      const key=Math.max(0,-.48*n.x+.64*n.y+.6*n.z)
      const rim=Math.max(0,.86*n.x+.49*n.y-.14*n.z)
      const shine=.14*Math.max(0,-.268*n.x+.358*n.y+.894*n.z)**18
      const glow=paint.getW(i),r=paint.getX(i),g=paint.getY(i),bl=paint.getZ(i)
      const red=255*(glow?r:r*(.55+key*.58)+rim*.07+shine)
      const green=255*(glow?g:g*(.56+key*.55)+rim*.16+shine)
      const blue=255*(glow?bl:bl*(.69+key*.45)+rim*.22+shine)
      const x0=Math.max(0,Math.ceil(Math.min(a.x,b.x,c.x))),x1=Math.min(w-1,Math.max(a.x,b.x,c.x))
      const y0=Math.max(0,Math.ceil(Math.min(a.y,b.y,c.y))),y1=Math.min(h-1,Math.max(a.y,b.y,c.y))
      for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
        const u=((x-a.x)*cy-(y-a.y)*cx)/area,v=((y-a.y)*bx-(x-a.x)*by)/area
        if(u<0 || v<0 || u+v>1)continue
        const index=y*w+x,z=a.z+u*(b.z-a.z)+v*(c.z-a.z)
        if(z< -1 || z>=depth[index])continue
        depth[index]=z
        pixels[index*4]=red
        pixels[index*4+1]=green
        pixels[index*4+2]=blue
        pixels[index*4+3]=255
      }
    }
  }
  ctx.putImageData(image,0,0)
}
