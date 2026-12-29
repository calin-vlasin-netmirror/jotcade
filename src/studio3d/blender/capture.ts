import * as T from 'three'
import {mapObjects} from '../../arena/mapEdit'
import {biomes} from '../../arena/frostveil/biomes'
import {climate,elevation} from '../../arena/frostveil/climate'
import {makeUnitVisual,unitMapId} from '../../arena/frostveil/models'
import {draftFrost} from '../../arena/frostveil/spec'
import {makeTerrain} from '../../arena/frostveil/terrain'
import type {ArenaSpec} from '../../arena/types'
import {mountStudio} from '../render'
import type {FieldCapture,FieldMesh,FieldRoot} from './field'
import {bakeGround,bakeFlight,bakeFalls} from './surface'

function encode(buffer:Float32Array|Uint32Array){
  const bytes=new Uint8Array(buffer.buffer,buffer.byteOffset,buffer.byteLength)
  let raw=''
  for(let i=0;i<bytes.length;i+=16384)raw+=String.fromCharCode(...bytes.subarray(i,i+16384))
  return btoa(raw)
}
const hex=(c:T.Color)=>'#'+c.getHexString()
const rounded=(n:number)=>Math.round(n*1e7)/1e7

// Snapshot the renderer's tick-zero scene, before a camera clips the terrain or
// packs visible instances. Keep the native indexed topology and shared geometry.
export async function captureArena(arena:ArenaSpec):Promise<FieldCapture>{
  const {visualEdits,...spec}=arena
  const seed=7
  const state=draftFrost(spec.heroes[0],1,seed,spec)
  const {day,phase,wind}=climate(0,seed,spec)
  const b=biomes[spec.theme],studio=spec.studio
  const sun=new T.Color(b.sun[0]).lerp(new T.Color(b.sun[1]),day)
    .lerp(new T.Color(Math.sin(phase-.97)>0?'#ff9759':'#ffaf9c'),.68*Math.pow(4*day*(1-day),5))
  const roots:FieldRoot[]=[{id:'ground',kind:'ground',name:'Ground',p:[0,0,0]}]
  const field:FieldCapture={version:2,roots,instances:[],meshes:[],ground:'',
    sky:studio&&studio.sky.toLowerCase()!=='#243451'?studio.sky:b.abyss,
    sun:hex(sun),ambient:(1.67+.42*day)*(studio?.ambient??1)}
  const origin=new T.Vector3(500,0,500)
  const anchors=new Map<string,T.Vector3>()
  for(const {id,x,y,kind,label} of mapObjects(spec)){
    const at=new T.Vector3(x,elevation(x,y,spec),y)
    anchors.set(id,at)
    const edit=visualEdits?.[id]
    roots.push({id,name:label,kind,p:[(x-500)/20,at.y/20+(edit?.height??0),(y-500)/20],
      ...(edit?{r:edit.r,s:edit.s,color:edit.color}:{})})
  }
  const existing=new Map<string,number>()
  function meshIndex(mesh:T.Mesh,units:number){
    const geometry=mesh.geometry,mat=mesh.material as T.MeshStandardMaterial
    const key=geometry.uuid+mat.uuid
    const prev=existing.get(key)
    if(prev!==undefined)return prev
    const positions=geometry.getAttribute('position')
    const pos=Float32Array.from(positions.array)
    let colors=geometry.attributes.color&&mat.vertexColors?Float32Array.from(geometry.attributes.color.array):undefined
    if(geometry.attributes.flight&&colors)bakeFlight(pos,colors,geometry,wind)
    if(mesh.name==='Highland waterfalls'&&mesh.material instanceof T.ShaderMaterial)colors=bakeFalls(pos,geometry,mesh.material)
    if(units!==1)for(let j=0;j<pos.length;j++)pos[j]/=units
    const data:FieldMesh={name:mesh.name||mat.name||geometry.type,pos:encode(pos),material:mat.color?hex(mat.color):'#ffffff'}
    if(geometry.index)data.idx=encode(Uint32Array.from(geometry.index.array))
    if(colors)data.color=encode(colors)
    const glaze=geometry.attributes.glaze
    if(glaze){
      const pairs=new Float32Array(glaze.count*2)
      for(let i=0;i<glaze.count;i++){
        pairs[i*2]=glaze.getX(i)
        pairs[i*2+1]=glaze.getY(i)
      }
      data.glaze=encode(pairs)
    }
    if(mat.map?.name.startsWith('Studio ')&&geometry.attributes.uv){
      data.pattern=mat.map.name.slice(7)
      data.uv=encode(Float32Array.from(geometry.attributes.uv.array))
    }
    if(mesh.name==='Highland waterfalls'){data.rough=.2;data.opacity=.83}
    if(mat.name==='wetWater'){
      data.texture=true
      data.uv=encode(Float32Array.from(geometry.attributes.uv.array))
    }
    if(mat instanceof T.MeshStandardMaterial){
      data.metal=mat.metalness;data.rough=mat.roughness
      if(mat.emissive.getHex())data.glow=mat.emissiveIntensity
    }else if(mesh.material instanceof T.MeshBasicMaterial&&mesh instanceof T.InstancedMesh)data.glow=1
    if(mat.opacity<1)data.opacity=mat.opacity
    const index=field.meshes.push(data)-1
    existing.set(key,index)
    return index
  }
  const owned=new Map<T.Mesh,string[]>()
  const motes=new Map<string,number>()
  function particle(name:string,at:T.Vector3,size:number,c:T.Color,root?:string){
    let index=motes.get(name)
    if(index===undefined){
      const mesh=new T.Mesh(new T.OctahedronGeometry(1),new T.MeshBasicMaterial())
      mesh.name=name
      index=meshIndex(mesh,1)
      field.meshes[index].glow=name==='Snow'?.12:1.4
      mesh.geometry.dispose();mesh.material.dispose()
      motes.set(name,index)
    }
    const m=new T.Matrix4().makeScale(size,size,size).setPosition(at)
    field.instances.push({mesh:index,m:m.elements.map(rounded),root,tint:hex(c)})
  }
  function collect(parent:T.Object3D,root?:string,inverse?:T.Matrix4){
    parent.traverseVisible(mesh=>{
      // Camera-facing points are frozen as small emissive volumes that can
      // be viewed from any direction instead of fixed, edge-on billboards.
      if(mesh instanceof T.Points&&mesh.material instanceof T.PointsMaterial&&inverse){
        const {position,color}=mesh.geometry.attributes
        const local=inverse.clone().multiply(mesh.matrixWorld)
        for(let i=0;i<position.count;i++){
          const p=new T.Vector3().fromBufferAttribute(position,i).applyMatrix4(local)
          particle(mesh.material.blending===T.AdditiveBlending?'Ember':'Snow',p,mesh.material.size*.5,
            new T.Color().fromBufferAttribute(color,i),root)
        }
        return
      }
      if(!(mesh instanceof T.Mesh))return
      if(mesh.geometry instanceof T.InstancedBufferGeometry){
        const {origin:locations,radius,tint,drift}=mesh.geometry.attributes
        if(locations)for(let i=0;i<locations.count;i++){
          const id=owned.get(mesh)?.[i]
          const p=new T.Vector3().fromBufferAttribute(locations,i)
          const f=p.x+p.z*.14
          p.addScaledVector(new T.Vector3(Math.cos(f*.7),Math.sin(f*1.7),Math.sin(f)),drift.getX(i))
          p.sub(id?anchors.get(id)??origin:origin).divideScalar(20)
          const c=new T.Color().fromBufferAttribute(tint,i).multiplyScalar(.78+.22*Math.sin(f*3))
          particle('River lights',p,radius.getX(i)*.005,c,id)
        }
        return
      }
      // The scene background in Blender already uses the abyss colour.
      if(!inverse&&mesh.geometry instanceof T.PlaneGeometry&&mesh.material instanceof T.MeshBasicMaterial)return
      const batch=mesh instanceof T.InstancedMesh?mesh:undefined
      const m=new T.Matrix4(),color=new T.Color()
      for(let i=0;i<(batch?.count??1);i++){
        const id=root??(batch?owned.get(batch)?.[i]:mesh.material.name==='wetWater'?'ground':undefined)
        if(batch){
          batch.getMatrixAt(i,m)
          m.premultiply(mesh.matrixWorld)
          if(batch.instanceColor)batch.getColorAt(i,color)
        }else m.copy(mesh.matrixWorld)
        if(inverse)m.premultiply(inverse)
        else{
          const at=id?anchors.get(id)??origin:origin
          m.setPosition((m.elements[12]-at.x)/20,(m.elements[13]-at.y)/20,(m.elements[14]-at.z)/20)
        }
        field.instances.push({mesh:meshIndex(mesh,inverse?1:20),m:m.elements.map(rounded),root:id,
          tint:batch?.instanceColor?hex(color):undefined})
      }
    })
  }
  const scene=new T.Scene()
  const terrain=makeTerrain(scene,state,'Ultra',seed,(mesh,i,id)=>{
    if(!owned.has(mesh))owned.set(mesh,[])
    owned.get(mesh)![i]=id
  })
  const actors:ReturnType<typeof makeUnitVisual>[]=[]
  try{
    terrain.animate(0,wind,state.terrain,state)
    field.ground=bakeGround(terrain.water)
    scene.updateMatrixWorld(true)
    const shops=state.terrain.filter(t=>t.kind==='shop')
    scene.traverse(o=>{
      if(o instanceof T.InstancedMesh&&o.name==='Forge crew')owned.set(o,shops.map(t=>'shop-'+t.x+'-'+t.y))
    })
    collect(scene)
    for(const unit of state.units){
      if(unit.kind==='hero'||unit.kind==='creep')continue
      const id=unitMapId(unit,spec)
      const actor=makeUnitVisual(unit,spec)
      actors.push(actor)
      actor.root.position.set(unit.x,elevation(unit.x,unit.y,spec),unit.y)
      actor.root.rotation.y=unit.team?-Math.PI/4:Math.PI*.75
      actor.root.updateMatrixWorld(true)
      collect(actor.root,id&&anchors.has(id)?id:undefined)
    }
  }finally{
    terrain.dispose()
    for(const actor of actors)actor.dispose()
  }
  if(studio){
    const parent=new T.Group()
    const layer=mountStudio(parent,{...studio,quality:'high'},true,
      {metres:20,ground:(x,z)=>elevation(500+x*20,500+z*20,spec)/20})
    try{
      parent.updateMatrixWorld(true)
      for(const n of studio.nodes){
        const obj=layer.objects.get(n.id)!
        let visible=!n.hidden
        obj.traverseAncestors(o=>{if(!o.visible)visible=false})
        if(!visible)continue
        const id='studio:'+n.id
        const {position:p,rotation:r}=obj
        roots.push({id,name:n.name,kind:n.kind,p:[p.x,p.y,p.z],r:[r.x,r.y,r.z],parent:n.parent?'studio:'+n.parent:undefined})
        collect(obj.children[0],id,obj.matrixWorld.clone().invert())
      }
    }finally{layer.dispose()}
  }
  return field
}
