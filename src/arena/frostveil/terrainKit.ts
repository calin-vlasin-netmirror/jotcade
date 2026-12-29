import * as THREE from 'three'
import {tau} from './terrainGround'
import {elevation} from './climate'
import type {Terrain,ArenaSpec} from '../types'
import {pineInk,snowFir,treeModel} from './terrainTrees'
import {bloom,fern,leafyTree,shrub,tuft} from './terrainFoliage'
import {block,crag,stoneMaterial} from './terrainStone'
import {propWindow,type TerrainWindow} from './terrainWindow'

// A carved, snow-loaded fir. Three skirts, the tips of each bough below the blanket
// of snow. Scale is one unit high and one unit in radius at the bottom branches.
function fir(distant=false){
  const positions:number[]=[],colors:number[]=[]
  const palette=['#0c243d','#0e4455','#225a70','#256764','#72a3bc','#bce3f9','#e2f5ff'].map(c=>new THREE.Color(c))
  function vertex(a:number,r:number,h:number,col:number){
    positions.push(Math.cos(a)*r,h,Math.sin(a)*r)
    const c=palette[col]
    colors.push(c.r,c.g,c.b)
  }
  for(let layer=0;layer<3;layer++){
    const radius=1-layer*.205,y=.09+.222*layer,top=layer===2?1:y+.415
    const branches=distant?8:12
    const step=tau/branches
    function corner(i:number,j:number){
      const a=i*step+layer*.64
      const tip=i%2===0
      const jitter=.035*Math.sin(7*a+layer)+.045*Math.sin(3*a)
      const r=radius*((tip?1:.665)+jitter)
      const base=y+(tip?0:.085)+jitter*.42
      if(j===0)vertex(a,0,y+.065,0)
      if(j===1)vertex(a,r,base,tip?1:0)
      if(j===2)vertex(a,r*.83,base+.074,tip?3:1)
      if(j===3)vertex(a,r*.83,base+.074,tip?5:3)
      if(j===4)vertex(a,0,top,layer===2?6:4)
    }
    for(let i=0;i<branches;i++){
      if(distant){
        corner(i,1);corner(i,4);corner(i+1,1)
        continue
      }
      corner(i,0);corner(i,1);corner(i+1,1)
      corner(i,1);corner(i,2);corner(i+1,1)
      corner(i+1,1);corner(i,2);corner(i+1,2)
      corner(i,3);corner(i,4);corner(i+1,3)
      if(i%2===0){
        // Secondary branches project between skirts. Underside and snow cap
        // meet along a serrated ridge, with no transparent leaf cards.
        const a=i*step+layer*.64+.35
        const h=y+.062
        vertex(a-.27,radius*.68,h+.015,1)
        vertex(a,radius*.49,h+.19,4)
        vertex(a,radius*1.09,h-.034,5)
        vertex(a,radius*1.09,h-.034,3)
        vertex(a,radius*.49,h+.19,6)
        vertex(a+.24,radius*.62,h+.022,2)
      }
    }
  }
  const g=new THREE.BufferGeometry()
  g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3))
  g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3))
  g.computeVertexNormals()
  return g
}

// Moving glints and warm lantern halos in one batch. Sized in world units and
// depth-tested so light can't leak through the bases or character silhouettes.
function willows(spec?:ArenaSpec,identify?:TerrainOwner){
  const positions:number[]=[],colors:number[]=[],radii:number[]=[],motion:number[]=[]
  const owners=identify?new Map<number,string>():undefined
  const time={value:0}
  const add=(x:number,y:number,z:number,size:number,ink:string,drift=0,owner?:string,transform?:ReturnType<typeof terrainTransform>)=>{
    const c=new THREE.Color(ink)
    if(owner)owners?.set(radii.length,owner)
    const p=new THREE.Vector3(x,y+elevation(x,z,spec),z)
    if(transform){
      p.applyMatrix4(transform.matrix)
      c.multiply(transform.tint)
      size*=transform.matrix.getMaxScaleOnAxis()
    }
    positions.push(p.x,p.y,p.z)
    colors.push(c.r,c.g,c.b)
    radii.push(size)
    motion.push(drift)
  }
  function build(){
    const g=new THREE.InstancedBufferGeometry()
    const plane=new THREE.PlaneGeometry(2,2)
    g.index=plane.index
    g.setAttribute('position',plane.attributes.position)
    g.setAttribute('origin',new THREE.InstancedBufferAttribute(new Float32Array(positions),3))
    g.setAttribute('tint',new THREE.InstancedBufferAttribute(new Float32Array(colors),3))
    g.setAttribute('radius',new THREE.InstancedBufferAttribute(new Float32Array(radii),1))
    g.setAttribute('drift',new THREE.InstancedBufferAttribute(new Float32Array(motion),1))
    g.instanceCount=radii.length
    plane.dispose()
    const m=new THREE.ShaderMaterial({
      transparent:true,blending:THREE.AdditiveBlending,depthWrite:false,uniforms:{time},
      vertexShader:[
        'attribute vec3 origin, tint;',
        'attribute float radius, drift;',
        'uniform float time;',
        'varying vec2 v;',
        'varying vec3 glow;',
        'void main(){',
        'float f = time * .9 + origin.x + origin.z*.14;',
        'vec3 p = origin + drift * vec3(cos(f*.7), sin(f*1.7), sin(f));',
        'vec4 view = modelViewMatrix * vec4(p,1.);',
        'v = position.xy;',
        'glow = tint * (.78 + .22*sin(f*3.));',
        'view.xy += v * radius;',
        'gl_Position = projectionMatrix * view;',
        '}'
      ].join('\n'),
      fragmentShader:[
        'varying vec2 v;',
        'varying vec3 glow;',
        'void main(){',
        'float falloff = max(0., 1.-length(v));',
        'gl_FragColor = vec4(glow, falloff*falloff*falloff);',
        '#include <colorspace_fragment>',
        '}'
      ].join('\n')
    })
    const mesh=new THREE.Mesh(g,m)
    mesh.name='River lights'
    if(identify)owners?.forEach((id,i)=>identify(mesh,i,id))
    mesh.frustumCulled=false
    return mesh
  }
  return {add,build,time}
}

export type TerrainOwner=(mesh:THREE.Mesh,index:number,id:string)=>void

export function terrainTransform(spec:ArenaSpec|undefined,id:string,x:number,z:number){
  const edit=spec?.visualEdits?.[id]
  if(!edit)return
  const y=elevation(x,z,spec)
  const m=new THREE.Matrix4().compose(new THREE.Vector3(x,y+20*edit.height,z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(...edit.r)),new THREE.Vector3(...edit.s))
  return {matrix:m.multiply(new THREE.Matrix4().makeTranslation(-x,-y,-z)),tint:new THREE.Color(edit.color)}
}

export function terrainKit(group:THREE.Group,theme:ArenaSpec['theme']='ice',spec?:ArenaSpec,identify?:TerrainOwner,detailed=false){
  const wooded=detailed&&theme==='forest'
  const canopy=(far:boolean)=>wooded?leafyTree(far?611:29,far):
    theme==='ice'?(detailed?snowFir():fir(far)):treeModel(theme,far,detailed)
  // Built on first use. A map only pays for the pieces that it places.
  const shapes={
    pine:()=>canopy(false),forest:()=>canopy(true),
    boulder:()=>detailed?crag(7,3):new THREE.DodecahedronGeometry(1),
    chip:()=>detailed?crag(19,1):new THREE.IcosahedronGeometry(1),
    crag:()=>crag(43,3),fir:()=>snowFir(pineInk),shrub:()=>shrub(83),
    tuft:()=>tuft(5),fern:()=>fern(11),bloom:()=>bloom(17),
    log:()=>new THREE.CylinderGeometry(.72,1,1,detailed?12:6),
    drum:()=>new THREE.CylinderGeometry(.9,1,1,16),
    box:()=>detailed?block():new THREE.BoxGeometry(1,1,1),brick:block,
    jewel:()=>new THREE.OctahedronGeometry(1),spire:()=>new THREE.ConeGeometry(1,1,5,1,true),
    roof:()=>new THREE.ConeGeometry(1,1,4),
  }
  type Shape=keyof typeof shapes
  const geometries:Partial<Record<Shape,THREE.BufferGeometry>>={}
  const lit=detailed?stoneMaterial('rock',theme):new THREE.MeshStandardMaterial({roughness:.93,flatShading:true})
  const mason=detailed?stoneMaterial('brick',theme):lit
  const tiles=detailed?stoneMaterial('tile',theme):undefined
  const leaves=new THREE.MeshStandardMaterial({vertexColors:true,roughness:theme==='neon'?.31:.93,flatShading:!detailed})
  const wood=new THREE.MeshStandardMaterial({roughness:.84,flatShading:true})
  const crystal=new THREE.MeshStandardMaterial({roughness:.24,metalness:.24,flatShading:true})
  const needles=new THREE.MeshStandardMaterial({roughness:.8,flatShading:true})
  const windDepth=new THREE.MeshDepthMaterial({depthPacking:THREE.RGBADepthPacking})
  const wind={value:0},clock={value:0}
  for(const material of [leaves,needles,windDepth]){
    material.onBeforeCompile=(shader)=>{
      Object.assign(shader.uniforms,{wind,clock})
      shader.vertexShader='uniform float wind,clock;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
        #include <begin_vertex>
        float sway=sin(clock*1.7+instanceMatrix[3].x*.035+instanceMatrix[3].z*.04);
        float bend=pow(max(0.,position.y),2.)*wind*(.065+.05*sway);
        transformed.x+=bend;
        transformed.z+=bend*.4;
      `)
    }
  }
  const bright=new THREE.MeshBasicMaterial()
  const layers=new Map<string,{shape:Shape;material:THREE.Material;transforms:THREE.Matrix4[];colors:THREE.Color[]}>()
  const dummy=new THREE.Object3D()
  const trees=new Map<THREE.Matrix4,Terrain>()
  const owners=identify?new Map<THREE.Matrix4,string>():undefined
  let ownerId:string|undefined,transform:ReturnType<typeof terrainTransform>
  function owner(id?:string,x=0,z=0){
    ownerId=id
    transform=id?terrainTransform(spec,id,x,z):undefined
  }
  let tree:Terrain|undefined
  const trunk=(t?:Terrain)=>{tree=t}
  const materials:Record<Shape,THREE.Material>={pine:leaves,forest:leaves,fir:leaves,shrub:leaves,tuft:leaves,fern:leaves,bloom:leaves,
    boulder:lit,chip:lit,crag:lit,brick:mason,drum:mason,log:wood,box:wood,jewel:crystal,spire:needles,roof:tiles??wood}
  const small=new Set<Shape>(['chip','forest','spire','fir','tuft','fern','bloom'])
  function put(shape:Shape,ink:string,x:number,y:number,z:number,w:number,h:number,d:number,turn=0,roll=0,pitch=0,glow=false){
    const key=shape+(glow?'*':'')
    let layer=layers.get(key)
    if(!layer){
      layer={shape,material:glow?bright:materials[shape],transforms:[],colors:[]}
      layers.set(key,layer)
    }
    dummy.position.set(x,y+elevation(x,z,spec),z)
    dummy.rotation.set(pitch,turn,roll,'YXZ')
    dummy.scale.set(w,h,d)
    dummy.updateMatrix()
    const matrix=dummy.matrix.clone(),color=new THREE.Color(ink)
    if(transform){
      matrix.premultiply(transform.matrix)
      color.multiply(transform.tint)
    }
    layer.transforms.push(matrix)
    if(ownerId)owners?.set(matrix,ownerId)
    if(tree)trees.set(matrix,tree)
    layer.colors.push(color)
  }
  const glints=willows(spec,identify)
  function glow(x:number,y:number,z:number,size:number,ink:string,drift=0){
    glints.add(x,y,z,size,ink,drift,ownerId,transform)
  }
  function build(shadows=true){
    const meshes:THREE.InstancedMesh[]=[]
    const batches:ReturnType<typeof propWindow>[]=[]
    for(const {shape,material,transforms,colors} of layers.values()){
      const mesh=new THREE.InstancedMesh(geometries[shape]??=shapes[shape](),material,transforms.length)
      mesh.name=shape
      if(owners&&identify)transforms.forEach((m,i)=>{
        const id=owners.get(m)
        if(id)identify(mesh,i,id)
      })
      mesh.castShadow=material!==bright&&!small.has(shape)
      mesh.receiveShadow=material!==bright
      if(material===leaves)mesh.customDepthMaterial=windDepth
      batches.push(propWindow(mesh,transforms,colors,trees,material===leaves||material===needles,shadows))
      meshes.push(mesh)
      group.add(mesh)
    }
    layers.clear()
    trees.clear()
    const motes=glints.build()
    group.add(motes)
    return {
      animate:(timeSeconds:number,gust:number,terrain:Terrain[],area?:TerrainWindow)=>{
        glints.time.value=clock.value=timeSeconds
        wind.value=gust
        for(const batch of batches)batch(area,timeSeconds,terrain)
      },
      dispose:()=>{
        for(const mesh of meshes)mesh.dispose()
        for(const geometry of Object.values(geometries))geometry.dispose()
        lit.dispose();mason.dispose();tiles?.dispose();leaves.dispose();bright.dispose()
        wood.dispose();crystal.dispose();needles.dispose();windDepth.dispose()
        motes.geometry.dispose();motes.material.dispose()
      }
    }
  }
  return {put,glow,build,trunk,owner,wooded}
}
