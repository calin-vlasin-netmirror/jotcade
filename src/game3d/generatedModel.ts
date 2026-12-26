import {detailed,paletteOutput} from './detail'
import {useSurfaces} from '../graphics/surfaceLibrary'
import {paletteCoords,paletteRelief} from '../graphics/surfaceShader'
import {
  Box3, BufferAttribute, BufferGeometry, Color, Euler, Group, Matrix4, Mesh, Quaternion, ShaderMaterial, Vector3,
} from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { modelJoints, type ModelPiece, type ModelSpec, type MotionState } from '../modelSpec'
import { Sculpt, type Point } from './sculpt'
import {bindRig,rigPose,type RigPreview} from './skinPose'
import {articulated,bindLimb,poseLimb} from './promptSkin'
import {importedSurface} from './importedSurface'

type Shape=ModelPiece['shape']

// Retain only unit triangle coordinates, never a scene's materials or GPU buffers.
const templates=new Map<Shape,Float32Array>()
function template(shape:Shape,material:ShaderMaterial){
  const cached=templates.get(shape)
  if(cached)return cached
  const m=new Sculpt()
  const profile=(rows:[number,number][],steps=12)=>
    m.rings(0,0,0,steps,rows.map(([y,r])=>[y,r,r,0]))
  switch(shape){
    case 'ball':
      profile([[-.5,0],[-.433,.25],[-.25,.433],[0,.5],[.25,.433],[.433,.25],[.5,0]])
      break
    case 'capsule':
      profile([[-.5,0],[-.427,.354],[-.25,.5],[.25,.5],[.427,.354],[.5,0]])
      break
    case 'cylinder':
      profile([[-.5,0],[-.5,.45],[-.45,.5],[.45,.5],[.5,.45],[.5,0]])
      break
    case 'cone':
      profile([[-.5,0],[-.5,.46],[-.45,.5],[.5,0]])
      break
    case 'crystal':
      profile([[-.5,0],[-.11,.5],[.18,.44],[.5,0]],8)
      break
    case 'ring':
      profile([[-.5,.38],[-.24,.5],[.24,.5],[.5,.38],[.24,.26],[-.24,.26],[-.5,.38]])
      break
    case 'wedge': {
      // The ramp rises towards -Z.
      const a:Point=[-.5,-.5,-.5],b:Point=[.5,-.5,-.5],c:Point=[.5,-.5,.5],d:Point=[-.5,-.5,.5]
      const e:Point=[-.5,.5,-.5],f:Point=[.5,.5,-.5]
      m.quad(a,b,c,d,0)
      m.quad(a,e,f,b,0)
      m.quad(e,d,c,f,0)
      m.tri(a,d,e,0)
      m.tri(b,f,c,0)
      break
    }
  }
  const g=shape==='box'?new RoundedBoxGeometry(1,1,1,1,.07):m.mesh(material).geometry
  if(shape==='ring')g.rotateX(Math.PI/2)
  const points=g.getAttribute('position').array as Float32Array
  templates.set(shape,points)
  return points
}

// The editor has no scene lights. Keep the key and cool rim fixed in camera
// space as the user turns the model, with full-bright paint for lit details.
function previewMaterial(){
  const material=new ShaderMaterial({
    uniforms:{reliefLayers:{value:null},detail:{value:0}},
    vertexShader:`
      ${paletteCoords}
      attribute vec4 paint;
      attribute vec3 bindPoint;
      varying vec4 tint;
      varying vec3 pos,norm;
      void main(){
        norm=normalize(normalMatrix*normal);
        pos=(modelViewMatrix*vec4(position,1.)).xyz;
        restPoint=surfaceCoordinates(bindPoint*3.8,paint.rgb);
        tint=paint;
        gl_Position=projectionMatrix*vec4(pos,1.);
      }`,
    fragmentShader:`
      ${paletteRelief}
      varying vec4 tint;
      varying vec3 pos,norm;
      uniform float detail;
      void main(){
        vec3 n=normalize(norm);
        vec3 base=tint.rgb;
        if(detail>.5)detailPaint(base,n,pos,1.);
        float key=max(0.,dot(n,vec3(-.48,.64,.6)));
        float rim=max(0.,dot(n,vec3(.86,.49,-.14)));
        float shine=pow(max(0.,dot(n,vec3(-.268,.358,.894))),18.);
        vec3 lit=base*(vec3(.55,.56,.69)+key*vec3(.58,.55,.45));
        lit+=rim*vec3(.07,.16,.22)+shine*.14;
        gl_FragColor=vec4(mix(lit,tint.rgb,tint.a),1.);
        ${paletteOutput}
      }`,
  })
  let maps:ReturnType<typeof useSurfaces>|undefined
  material.onBeforeRender=()=>{
    const high=detailed(typeof matchMedia==='function'&&matchMedia('(pointer:coarse)').matches)
    material.uniforms.detail.value=Number(high)
    if(high){
      maps??=useSurfaces(material)
      material.uniforms.reliefLayers.value=maps.value
    }
  }
  return material
}

function jointGeometry(parts:ModelPiece[],material:ShaderMaterial){
  const shapes=parts.map(p=>p.vertices??template(p.shape,material))
  const count=shapes.reduce((total,vertices)=>total+vertices.length/3,0)
  const position=new BufferAttribute(new Float32Array(count*3),3)
  const paint=new BufferAttribute(new Uint8Array(count*4),4,true)
  const color=new BufferAttribute(new Float32Array(count*3),3)
  const transform=new Matrix4(),point=new Vector3(),rad=Math.PI/180
  let i=0
  for(const [index,p] of parts.entries()){
    const points=shapes[index],rgb=parseInt(p.color.slice(1),16),linear=new Color(rgb)
    transform.makeRotationFromEuler(new Euler(p.rx*rad,p.ry*rad,p.rz*rad))
      .scale(point.set(p.w,p.h,p.d)).setPosition(p.x,p.y,p.z)
    for(let j=0;j<points.length;j+=3){
      point.fromArray(points,j).applyMatrix4(transform)
      position.setXYZ(i,point.x,point.y,point.z)
      // The game's palette shader expects display RGB and a glow mask.
      // Standard Three materials use linear RGB for instanced scenery.
      paint.setXYZW(i,(rgb>>16)/255,((rgb>>8)&255)/255,(rgb&255)/255,Number(p.glow))
      color.setXYZ(i,linear.r,linear.g,linear.b)
      i++
    }
  }
  const g=new BufferGeometry()
  g.setAttribute('position',position)
  g.setAttribute('paint',paint)
  g.setAttribute('color',color)
  g.computeBoundingBox()
  return g
}

// All transforms are baked into the geometry except joint pivots. Cloning the
// group shares buffers across actors while keeping every pose independent.
export function generatedModel(spec:ModelSpec,material=previewMaterial()):Group {
  const automatic=articulated(spec)
  const root=new Group(),bounds=new Box3(),meshes:Mesh[]=[]
  for(const joint of modelJoints){
    const parts=spec.rig?(joint==='body'?spec.parts:[]):spec.parts.filter(p=>p.joint===joint)
    if(!parts.length)continue
    const geometry=jointGeometry(parts,material)
    const mesh=new Mesh(geometry,parts.some(p=>p.surface)?importedSurface(geometry,parts,spec.atlas):material)
    mesh.userData.keys=parts.find(p=>p.rotationKeys)?.rotationKeys
    mesh.name=joint
    meshes.push(mesh)
    bounds.union(geometry.boundingBox!)
    root.add(mesh)
  }
  const size=bounds.getSize(new Vector3()),origin=bounds.getCenter(new Vector3())
  const scale=1/Math.max(size.x,size.y,size.z)
  origin.y=bounds.min.y
  root.userData.height=size.y*scale
  for(const mesh of meshes){
    const g=mesh.geometry,box=g.boundingBox!,pivot=box.getCenter(new Vector3())
    const fraction=mesh.name==='body' ? 0 : mesh.name==='head' ? .18 : .85
    pivot.y=box.min.y+(box.max.y-box.min.y)*fraction
    g.translate(-pivot.x,-pivot.y,-pivot.z).scale(scale,scale,scale)
    g.computeVertexNormals()
    g.computeBoundingSphere()
    mesh.position.copy(pivot).sub(origin).multiplyScalar(scale)
    mesh.userData.restY=mesh.position.y
    // Preserve the rest coordinates while imported animation updates positions.
    g.setAttribute('bindPoint',spec.rig||automatic?g.attributes.position.clone():g.attributes.position)
    if(automatic)bindLimb(mesh)
    if(spec.rig){
      bindRig(g,spec.rig,spec.parts,root.userData.height)
      mesh.frustumCulled=false
    }
  }
  return root
}

export function poseModel(root:Group,seconds:number,amount:number,preview?:RigPreview,state?:MotionState):void {
  const speed=Math.min(1,Math.max(0,amount))
  const action=state??(speed>.055?'run':'idle')
  const step=Math.sin(seconds*12)*speed,idle=Math.sin(seconds*3.1)*(1-speed)
  const lift=Math.abs(step)*.019*root.userData.height
  const breath=1+idle*.008
  for(const mesh of root.children){
    const animate=mesh instanceof Mesh&&rigPose(mesh.geometry)
    if(animate){animate(seconds,preview,action);continue}
    if(mesh instanceof Mesh)poseLimb(mesh,seconds,speed,action)
    // Apply the same bob to the hips and legs. Breathe about the ground
    // plane so the feet stay planted even on a single-piece creature.
    mesh.position.y=mesh.userData.restY*breath+lift
    mesh.scale.y=breath
    const keys=mesh.userData.keys as number[]|undefined
    if(keys){
      const t=seconds%keys[keys.length-5]
      let k=5
      while(k<keys.length-5&&keys[k]<t)k+=5
      const weight=Math.max(0,(t-keys[k-5])/(keys[k]-keys[k-5]))
      mesh.quaternion.fromArray(keys,k-4).normalize().slerp(new Quaternion().fromArray(keys,k+1).normalize(),weight)
      continue
    }
    const side=mesh.name.startsWith('left')?1:-1
    if(mesh.name.endsWith('Leg'))mesh.rotation.x=action==='jump'?side*.46:side*step*.56
    else if(mesh.name.endsWith('Arm'))mesh.rotation.x=action==='jump'?-2.3:
      action==='attack'?-1.45+.11*Math.sin(seconds*24):
      action==='interact'&&side<0?-1.12:-side*step*.5+idle*.037
    else if(mesh.name==='head')mesh.rotation.set(idle*.036,Math.sin(seconds*1.9)*.08,step*.025)
  }
}

// For standalone previews. In a game the scene owns the shared material and
// disposes the geometry once across all clones.
export function disposeModel(root:Group):void {
  const materials=new Set<ShaderMaterial>()
  for(const mesh of root.children){
    if(!(mesh instanceof Mesh))continue
    mesh.geometry.dispose()
    if(!mesh.geometry.attributes.surface)materials.add(mesh.material)
  }
  for(const material of materials)material.dispose()
}
