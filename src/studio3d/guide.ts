import * as T from 'three'
import {mountMapGuide} from './mapGuide'
import {WALL_HEIGHT} from '../creative/collision'
import {createFree} from '../creative/free/game'
import {makeScene} from '../creative/free/scene'
import {colorReader} from '../creative/free/drawing'
import {worldHeight,worldSpec} from '../creative/free/worldTiles'
import {createWorld,frame,type WorldSpec} from '../game2d/rules'
import {createMaze} from '../game3d/maze'

// Arena has native editable map data. Other guides remain static references
// which never receive picks, change a save or run a live loop.
export function mountGuide(parent:T.Object3D,spec:WorldSpec){
  if(spec.arena){
    const map=mountMapGuide(parent,spec.arena)
    return Object.assign(map.dispose,{map})
  }
  const group=new T.Group()
  group.name='Jotcade base scene'
  const basic=new T.MeshLambertMaterial()
  const box=new T.BoxGeometry(),cone=new T.ConeGeometry(.5,1,8),sphere=new T.DodecahedronGeometry(.5)
  const shapes=new Set<T.BufferGeometry>([box,cone,sphere])
  const fills=new Set<T.Material>([basic])
  const buckets=new Map<T.BufferGeometry,{m:T.Matrix4,c:T.Color}[]>()
  const batches:T.InstancedMesh[]=[]
  const local=new T.Object3D()
  let original:ReturnType<typeof makeScene>|undefined
  function add(geo:T.BufferGeometry,c:string,x:number,y:number,z:number,w:number,h:number,d:number,yaw=0){
    const list=buckets.get(geo)??[]
    local.position.set(x,y+h/2,z)
    local.scale.set(w,h,d)
    local.rotation.y=yaw
    local.updateMatrix()
    list.push({m:local.matrix.clone(),c:new T.Color(c)})
    buckets.set(geo,list)
  }
  function floor(span:number,steps:number,colour:string,at:(x:number,z:number)=>number,cx=0,cz=0){
    const plane=new T.PlaneGeometry(span,span,steps,steps).rotateX(-Math.PI/2)
    const p=plane.attributes.position
    for(let i=0;i<p.count;i++)p.setY(i,at(cx+p.getX(i),cz+p.getZ(i)))
    plane.computeVertexNormals()
    shapes.add(plane)
    const fill=new T.MeshLambertMaterial({color:colour})
    fills.add(fill)
    const surface=new T.Mesh(plane,fill)
    surface.position.set(cx,0,cz)
    group.add(surface)
  }
  const {creative,scene3d}=spec
  function dispose(){
    group.removeFromParent()
    original?.dispose()
    for(const b of batches)b.dispose()
    for(const g of shapes)g.dispose()
    for(const m of fills)m.dispose()
  }
  try{
    if(creative?.format==='3d'){
      // The same bounded, interpreted first frame used by the poster renderer.
      const {commands}=createFree(creative).frame()
      original=makeScene(true)
      original.update(commands,typeof document==='undefined'?
        a=>typeof a==='string'?a:'#ffffff':colorReader(true),new T.Color(0x555577))
      for(const b of Object.values(original.batches))if(b.count)group.add(b)
      const terrain=commands.find(c=>c.op==='streamWorld')?.args
      if(terrain){
        const world=worldSpec(terrain[0],terrain[1],terrain[2])
        const c=original.camera.position
        floor(192,96,world.biome==='desert'?'#bf9565':'#589165',(x,z)=>worldHeight(world,x,z),
          2*Math.round(c.x/2),2*Math.round(c.z/2))
      }
    }else if(creative?.scenes.length||scene3d?.maze){
      const file=creative?.scenes[0]
      const maze=scene3d?.maze&&createMaze(scene3d.maze,scene3d.seed)
      const w=file?.map[0]?.length??maze!.size,d=file?.map.length??maze!.size
      const spawn=file?.spawn??maze!
      add(box,file?.floor??'#4c5e76',w/2,-.05,d/2,w,.05,d)
      for(let z=0;z<d;z++)for(let x=0;x<w;x++){
        if(file?file.map[z][x]==='#':maze!.walls[z*w+x])
          add(box,file?.wall??'#324568',x+.5,0,z+.5,1,file?WALL_HEIGHT:1,1)
      }
      add(cone,'#beff6d',spawn.x,0,spawn.z,.48,.74,.48)
      if(file){
        for(const e of file.entities)add(e.kind==='orb'?sphere:box,e.color,e.x,e.y,e.z,e.width,e.height,e.depth,e.yaw*Math.PI/180)
      }else if(maze){
        for(const gate of maze.doors)add(box,'#bc6891',gate.x,0,gate.z,.84,.9,.17,gate.axis==='x'?0:Math.PI/2)
        for(const key of maze.keys)add(sphere,'#ffd945',key.x,.32,key.z,.22,.22,.22)
        for(const enemy of maze.enemies)add(cone,'#dc5545',enemy.x,0,enemy.z,.42,.82,.42)
        add(box,'#68eedd',maze.exit.x,0,maze.exit.z,.66,.86,.66)
      }
    }else if(scene3d){
      const f=frame(createWorld(spec)),start=f.objects.find(o=>o.id==='path0')
      if(start){
        const forward=f.variables.forward===-1?-1:1
        for(const o of f.objects){
          if(o.x===-200)continue
          add(o.shape==='bar'?box:sphere,o.color,(o.x-start.x)*.04*forward,
            (start.y-start.h*.5-o.y-o.h*.5)*.04,(o.z??0)*.04*forward,
            o.w*.04,o.h*.04,(o.d??o.w)*.04)
        }
      }
    }
    for(const [geo,instances] of buckets){
      const b=new T.InstancedMesh(geo,basic,instances.length)
      instances.forEach(({m,c},i)=>{b.setMatrixAt(i,m);b.setColorAt(i,c)})
      group.add(b)
      batches.push(b)
    }
    group.traverse(o=>{o.raycast=()=>{}})
    parent.add(group)
    return Object.assign(dispose,{map:undefined})
  }catch(error){
    dispose()
    throw error
  }
}
