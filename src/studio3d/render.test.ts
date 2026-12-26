import * as T from 'three'
import {describe,test,expect,vi} from 'vitest'
import {defaultScene,newNode,kinds,validStudioScene} from './scene'
import {mountGuide} from './guide'
import {mountStudio} from './render'
import {mazeAdventure,moonlitAdventure} from '../game3d/adventure'
import {arenaWorld} from '../arena/project'
import {frostSpec} from '../arena/frostveil/spec'
import {creativeWorld} from '../creative/project'
import {neonRift} from '../creative/free/neonRift'
import {blackout} from '../creative/blackout'

describe('Studio visual layer',()=>{
  test('all node kinds are addressable, mounted once and disposable without touching native resources',()=>{
    const scene=defaultScene(),world=new T.Scene()
    const ambient=new T.HemisphereLight(0xffffff,0x010101,3)
    const sun=new T.DirectionalLight(0xffffff,2)
    world.add(ambient,sun)
    const old=new T.Color('#672424')
    world.background=old
    scene.nodes=kinds.map(kind=>newNode(kind,kind))
    scene.sky='#448877';scene.ambient=.5;scene.sun=.8;scene.fog=.14
    const stage=mountStudio(world,scene,true)
    stage.update(.3)
    expect(ambient.intensity).toBe(1.5)
    expect(sun.intensity).toBe(1)
    expect(world.fog).toBeInstanceOf(T.FogExp2)
    expect(world.background).toEqual(new T.Color('#448877'))
    for(const node of scene.nodes){
      const root=stage.objects.get(node.id)!
      expect(root.userData.studioId).toBe(node.id)
      expect(new T.Box3().setFromObject(root).isEmpty()).toBe(node.kind==='group')
    }
    const body=stage.objects.get('box')!.children[0].children[0] as T.Mesh
    const drop=vi.spyOn(body.geometry,'dispose')
    stage.dispose()
    expect(drop).toHaveBeenCalledOnce()
    expect(world.children).toEqual([ambient,sun])
    expect(world.background).toBe(old)
    expect(world.fog).toBeNull()
    expect(ambient.intensity).toBe(3)
    expect(sun.intensity).toBe(2)
  })
  test('objects inherit only parent pose, terrain vertices match the editor grid and time is absolute',()=>{
    const scene=defaultScene()
    const pivot=newNode('box','pivot'),child=newNode('hero','child'),terrain=newNode('terrain','dunes')
    pivot.w=11;pivot.x=4;pivot.ry=90;pivot.motion='patrol';pivot.range=4
    child.motion='wave';child.parent=pivot.id;child.z=3
    terrain.heights![0]=.25;terrain.heights![80]=-.5
    scene.nodes=[child,pivot,terrain]
    const view=mountStudio(new T.Scene(),scene,true)
    for(let i=0;i<5;i++)view.update(Math.PI/2)
    const actor=view.objects.get(child.id)!
    expect(actor.getWorldPosition(new T.Vector3()).x).toBeCloseTo(11)
    expect(actor.getObjectByName('rightArm')!.rotation.z).toBeGreaterThan(2)
    const g=(view.objects.get('dunes')!.children[0].children[0] as T.Mesh).geometry
    expect(g.attributes.position.getY(0)).toBeCloseTo(.75)
    expect(g.attributes.position.getZ(0)).toBeCloseTo(-terrain.d*.5)
    expect(g.attributes.position.getY(80)).toBeCloseTo(-1.5)
    view.dispose()
  })
  test('a rigged model has lit vertex color, independent joints and a cheaper far silhouette in live games',()=>{
    const scene=defaultScene(),hero=newNode('model','actor')
    const piece={shape:'box' as const,joint:'body' as const,color:'#5588ff',x:0,y:30,z:0,w:18,h:40,d:14,rx:0,ry:0,rz:0,glow:false}
    hero.model={version:1,parts:[piece,{...piece,joint:'leftLeg',x:-5,y:6,h:12,w:5},
      {...piece,joint:'rightLeg',x:5,y:6,h:12,w:5},{...piece,joint:'head',y:60,h:16,w:16}]}
    hero.motion='walk'
    scene.nodes=[hero]
    expect(validStudioScene(scene)).toBe(true)
    const live=mountStudio(new T.Scene(),scene)
    live.update(.1)
    const lod=live.objects.get('actor')!.children[0] as T.LOD
    expect(lod.levels.length).toBe(2)
    const leg=lod.getObjectByName('leftLeg')! as T.Mesh
    expect(Math.abs(leg.rotation.x)).toBeGreaterThan(.3)
    expect((leg.material as T.MeshStandardMaterial).vertexColors).toBe(true)
    live.dispose()
  })
  test('a dense mobile forest renders with three instanced batches, one tree template and a bounded light budget',()=>{
    const scene=defaultScene(),world=new T.Scene()
    scene.quality='mobile'
    for(let i=0;i<48;i++)scene.nodes.push({...newNode('tree','pine'+i),x:i})
    for(let i=0;i<8;i++)scene.nodes.push(newNode('light','light'+i))
    expect(validStudioScene(scene)).toBe(true)
    const view=mountStudio(world,scene,false,{metres:20,ground:x=>x*.1})
    const trees:T.InstancedMesh[]=[]
    let lights=0
    world.traverse(o=>{
      if(o instanceof T.InstancedMesh&&o.count>=48)trees.push(o)
      if(o instanceof T.PointLight)lights++
    })
    expect(lights).toBe(2)
    expect(trees.length).toBeLessThanOrEqual(3)
    expect(trees.reduce((s,t)=>s+t.count,0)).toBe(144)
    const matrix=new T.Matrix4()
    trees[0].getMatrixAt(20,matrix)
    expect(matrix.elements[13]).toBeGreaterThan(2)
    view.dispose()
  })
  test.each([mazeAdventure(),moonlitAdventure(),arenaWorld(frostSpec),creativeWorld(neonRift),creativeWorld(blackout)])(
    'native geometry for $title is read-only and temporary',spec=>{
      const world=new T.Scene(),saved=JSON.stringify(spec)
      const dispose=mountGuide(world,spec)
      expect(world.children).toHaveLength(1)
      expect(new T.Box3().setFromObject(world).isEmpty()).toBe(false)
      expect(new T.Raycaster().intersectObject(world,true)).toEqual([])
      expect(JSON.stringify(spec)).toBe(saved)
      dispose()
      expect(world.children).toEqual([])
    })
})
