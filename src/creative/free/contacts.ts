import {
  DynamicDrawUsage,Frustum,InstancedBufferAttribute,InstancedMesh,Matrix4,PlaneGeometry,ShaderMaterial,Sphere,
  type PerspectiveCamera,type Scene,
} from 'three'
import {maxDrawCommands,type SceneCommand} from './api'
import {bounded as n} from './drawing'
import {library} from '../../models3d/library'

// Contact projections use only the boxes and objects present in a frame.
// No raycasts, extra light passes or changes to the playable geometry.
const capacity=96
const footprint:Record<string,readonly [number,number,number]>={
  rabbit:[.38,.41,.5],wolf:[.31,.65,.5],
  car:[.45,.68,.195],hero:[.36,.29,.5],robot:[.41,.31,.5],enemy:[.48,.39,.45],
  tree:[.41,.41,.5],crate:[.79,.79,.5],rock:[.6,.52,.43],tower:[.53,.53,.5],
  flower:[.28,.28,.5],coin:[.35,.26,.5],gem:[.38,.38,.5],ball:[.46,.46,.5],
  ship:[.49,.57,.15],boat:[.45,.71,.5],lighthouse:[.48,.48,.5],lantern:[.45,.45,.5],
  chest:[.68,.5,.36],fish:[.3,.51,.26],mushroom:[.4,.4,.5],key:[.28,.15,.5],
  door:[.6,.32,.5],diver:[.3,.36,.5],coral:[.48,.39,.5],sprout:[.33,.33,.5],potion:[.36,.36,.5],
}
const actors=new Set(['hero','robot','enemy','car','ship','boat','diver','rabbit','wolf'])
// Library models stand on their feet and know their own size. Flat ones lie on the floor.
for(const [kind,{box,group}] of Object.entries(library)){
  if(box[1]>.12)footprint[kind]=[Math.min(.62,box[0]*.56),Math.min(.62,box[2]*.56),.5]
  if(group==='people'||group==='monsters'||group==='vehicles')actors.add(kind)
}
const stride=7
export function contactLayer(world:Scene,camera:PerspectiveCamera){
  const receivers=new Float32Array(maxDrawCommands*stride)
  let length=0
  const geometry=new PlaneGeometry().rotateX(-Math.PI/2)
  const density=new InstancedBufferAttribute(new Float32Array(capacity),1)
  density.setUsage(DynamicDrawUsage)
  geometry.setAttribute('density',density)
  const material=new ShaderMaterial({
    depthWrite:false,transparent:true,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1,
    vertexShader:`
      attribute float density;
      varying vec2 localContact;
      varying float alpha;
      void main(){
        localContact=uv*2.-1.;
        alpha=density;
        gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
      }
    `,
    fragmentShader:`
      varying vec2 localContact;
      varying float alpha;
      void main(){
        float v=clamp(1.-dot(localContact,localContact),0.,1.);
        gl_FragColor=vec4(.007,.008,.026,alpha*v*v);
        #include <colorspace_fragment>
      }
    `,
  })
  const mesh=new InstancedMesh(geometry,material,capacity)
  mesh.name='Soft contacts'
  mesh.visible=false
  mesh.count=0
  mesh.frustumCulled=false
  mesh.instanceMatrix.setUsage(DynamicDrawUsage)
  world.add(mesh)
  const matrix=new Matrix4(),frustum=new Frustum(),bounds=new Sphere()
  function update(commands:readonly SceneCommand[],limit:number,lit:boolean){
    length=0
    // Only a horizontal face can support the stamp. A yaw around Y is fine.
    for(const {op,args:a} of commands){
      if(op!=='box'||n(a[8])||n(a[9])||length>=receivers.length)continue
      const x=n(a[3],10000),y=n(a[4],10000),z=n(a[5],10000)
      if(x<=.08||y<=0||z<=.08)continue
      receivers[length++]=n(a[0])
      receivers[length++]=n(a[1])+y*.5
      receivers[length++]=n(a[2])
      receivers[length++]=x*.5
      receivers[length++]=z*.5
      const yaw=n(a[7])
      receivers[length++]=Math.cos(yaw)
      receivers[length++]=Math.sin(yaw)
    }
    let count=0,changed=false
    if(!length){mesh.count=0;mesh.visible=false;return}
    camera.updateMatrixWorld()
    frustum.setFromProjectionMatrix(matrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse))
    // Off-camera trees should never consume the last available stamp for
    // an on-screen player or vehicle. Draw dynamic roles before scenery.
    for(const active of [true,false])for(const {op,args:a} of commands){
      if(count>=limit||count>=capacity)break
      if(op!=='model')continue
      const kind=String(a[0])
      if(actors.has(kind)!==active||!Object.hasOwn(footprint,kind))continue
      const size=n(a[4],10000)
      if(size<=.01)continue
      const x=n(a[1]),y=n(a[2]),z=n(a[3])
      const [rx,rz,base]=footprint[kind]
      const dx=camera.position.x-x,dy=camera.position.y-y,dz=camera.position.z-z
      const d2=dx*dx+dy*dy+dz*dz
      if(d2>size*size*1800)continue
      const feet=y-size*base
      bounds.center.set(x,feet,z)
      bounds.radius=size*1.4
      if(!frustum.intersectsSphere(bounds))continue
      let top=-Infinity,clearance=0
      for(let j=0;j<length;j+=stride){
        const height=receivers[j+1]
        if(height<=top||height>feet+size*.13||height<feet-size*.95||height>=camera.position.y)continue
        const ox=x-receivers[j],oz=z-receivers[j+2],cos=receivers[j+5],sin=receivers[j+6]
        const space=Math.min(
          receivers[j+3]-Math.abs(cos*ox-sin*oz),
          receivers[j+4]-Math.abs(sin*ox+cos*oz))
        if(space<=0)continue
        top=height
        clearance=space
      }
      if(!clearance)continue
      const gap=Math.max(0,(feet-top)/size)
      const scale=Math.min(size*(1+.24*gap),clearance/Math.max(rx,rz))
      if(scale<size*.2)continue
      const fade=Math.min(1,Math.max(0,(1800-d2/(size*size))/800))
      const alpha=Math.fround((lit ? .47 : .61)*(1-gap)*fade)
      const yaw=n(a[6]),c=Math.cos(yaw)*scale*2,s=Math.sin(yaw)*scale*2
      matrix.set(c*rx,0,s*rz,x, 0,1,0,top, -s*rx,0,c*rz,z, 0,0,0,1)
      const offset=count*16
      for(let i=0;i<16;i++){
        const value=Math.fround(matrix.elements[i])
        if(mesh.instanceMatrix.array[offset+i]!==value){
          mesh.instanceMatrix.array[offset+i]=value
          changed=true
        }
      }
      if(density.getX(count)!==alpha){density.setX(count,alpha);changed=true}
      count++
    }
    mesh.count=count
    mesh.visible=count>0
    if(changed)for(const attr of [mesh.instanceMatrix,density]){
      attr.clearUpdateRanges()
      attr.addUpdateRange(0,count*attr.itemSize)
      attr.needsUpdate=true
    }
  }
  return {mesh,update,dispose(){
    world.remove(mesh)
    mesh.dispose()
    geometry.dispose()
    material.dispose()
  }}
}
