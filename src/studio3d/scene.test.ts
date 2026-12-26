import {expect,it,describe} from 'vitest'
import {changeFile} from '../creative/source'
import {projectFiles} from '../creative/project'
import {poseAt,defaultScene,descendants,newNode,sculpt,validStudioScene,readScene,writeScene,withoutScene} from './scene'
import {editScene} from './commands'
import {createPhysics,surfaceHeight} from './physics'
import {sceneEditBody} from '../../server/sceneEdit'
import {arenaWorld} from '../arena/project'
import {moonlitAdventure,mazeAdventure} from '../game3d/adventure'
import {creativeWorld} from '../creative/project'
import {blackout} from '../creative/blackout'
import {neonRift} from '../creative/free/neonRift'
import {orbit} from '../creative/free/examples'
import {compatibilitySource} from '../catalog'
import {checkWorld} from '../game2d/rules'

const a=newNode('group','forest'),b={...newNode('tree','pine'),parent:a.id},c=newNode('terrain','hill')
const scene={...defaultScene(),nodes:[a,b,c]}
describe('Studio object layer',()=>{
  it('attaches to each engine without invalidating prior progress',()=>{
    for(const spec of [arenaWorld(),moonlitAdventure(),mazeAdventure(),creativeWorld(blackout),creativeWorld(neonRift)]){
      const edited=JSON.parse(JSON.stringify(writeScene(spec,scene)))
      expect(checkWorld(edited)).toMatchObject({ok:true})
      expect(readScene(edited)).toEqual(scene)
      expect(compatibilitySource(edited)).toBe(compatibilitySource(spec))
      expect(JSON.parse(JSON.stringify(withoutScene(edited)))).toEqual(JSON.parse(JSON.stringify(spec)))
    }
    expect(()=>writeScene(creativeWorld(orbit),scene)).toThrow()
  })
  it('supports child graphs but rejects cycles, missing parents, scripts, external materials and oversized data',()=>{
    expect([...descendants(scene.nodes,a.id)]).toEqual(['forest','pine'])
    const bad=[[a,{...a}],[b],[a,{...b,parent:b.id}],[{...a,parent:b.id},b],[{...a,script:'alert()'}],
      [{...a,glow:Infinity}],[{...a,x:NaN}],[{...c,heights:[1]}],[{...a,texture:'https://example.org'}],
      [{...a,license:'123'}],Array.from({length:65},(_,i)=>newNode('box','n'+i)),
      Array.from({length:9},(_,i)=>({...a,id:'n'+i,parent:i?'n'+(i-1):''}))]
    for(const nodes of bad)expect(validStudioScene({...scene,nodes})).toBe(false)
  })
  it('applies safe AI edits only to the selected object, new children and lighting',()=>{
    const input={scene,selected:b.id}
    const result=editScene(input,{commands:[
      {op:'edit',fields:[{key:'w',value:'2.8'},{key:'color',value:'#e4ffaa'}]},
      {op:'light',fields:[{key:'fog',value:'0.4'}]},
      {op:'add',kind:'snow',fields:[]},
    ]})
    expect(result.scene.nodes[1]).toMatchObject({w:2.8,color:'#e4ffaa'})
    expect(result.scene.nodes.at(-1)?.parent).toBe(b.id)
    expect(result.scene.fog).toBe(.4)
    expect(b.color).not.toBe('#e4ffaa')
    const body=JSON.parse(sceneEditBody('Fă pomul auriu.',input))
    expect(JSON.parse(body.input).current.kind).toBe('tree')
    expect(body.store).toBe(false)
    for(const [key,value] of [['parent','hill'],['id','other'],['license','fake'],['__proto__','x'],['x','NaN'],['h','5000']])
      expect(()=>editScene(input,{commands:[{op:'edit',fields:[{key,value}]}]})).toThrow()
  })
  it('sculpts and samples a yawed heightfield and settles a moving body',()=>{
    const hill={...sculpt(c,40,.5,2),ry:72,body:'static' as const}
    expect(surfaceHeight(hill,0,0)).toBe(1.5)
    expect(surfaceHeight(hill,100,100)).toBe(-Infinity)
    const ball={...newNode('sphere','ball'),body:'dynamic' as const,y:4,bounce:0}
    const step=createPhysics({...scene,nodes:[hill,ball]})
    expect(step(0).get('ball')!.y).toBe(4)
    expect(step(1).get('ball')!.y).toBeCloseTo(1.5)
    expect(step(0).get('ball')!.y).toBe(4)
  })
  it('retains the layer through manifest edits and rejects scene overrides there',()=>{
    const value={...neonRift,studio:scene}
    const json=JSON.parse(projectFiles(value).find(file=>file.path==='game.json')!.content)
    json.title='New title'
    expect(changeFile(value,'game.json',JSON.stringify(json)).studio).toEqual(scene)
    expect(()=>changeFile(value,'game.json',JSON.stringify({...json,studio:defaultScene()}))).toThrow()
  })
  it('interpolates position and rotation between captured keyframes and loops',()=>{
    const n={...a,motion:'path' as const,poses:[[0,2,1,0,30,0],[8,3,1,0,60,0]]}
    expect(poseAt(n,.5)).toEqual([4,2.5,1,0,45,0])
    expect(poseAt(n,2)).toEqual(n.poses[0])
    expect(validStudioScene({...scene,nodes:[n]})).toBe(true)
    expect(validStudioScene({...scene,nodes:[{...n,poses:[[0,0,0,0,720,0]]}]})).toBe(false)
    expect(validStudioScene({...scene,nodes:[{...n,body:'dynamic'}]})).toBe(false)
  })
  it('runs sensors only in the same parent space',()=>{
    const ball={...newNode('sphere','ball'),body:'dynamic' as const,y:2,bounce:0}
    const sensor={...a,id:'pad',body:'sensor' as const,trigger:'reset' as const}
    const step=createPhysics({...scene,nodes:[ball,sensor]})
    expect(step(.5).get('ball')!.y).toBeGreaterThan(1.8)
    const independent=createPhysics({...scene,nodes:[a,ball,{...sensor,parent:a.id}]})
    expect(independent(.5).get('ball')!.y).toBeLessThan(1)
  })
})
