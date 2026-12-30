import {expect,test} from 'vitest'
import {createFree} from '../creative/free/game'
import {usedModels} from '../creative/free/usedModels'
import {isLibraryKind,libraryKinds} from '../models3d/names'
import {figureNames,flatName,libraryAdvice,libraryNature,libraryScenery} from './action/figures'
import {spriteKinds} from '../creative/free/api'
import {aimNames} from './aim/shapes'
import {buildingNames} from './build/shapes'
import {platformNames} from './platform/shapes'
import {vehicleNames} from './race/shapes'
import {buildAction} from './action'
import {buildAim} from './aim'
import {buildBuild} from './build'
import {buildPlatform} from './platform'
import {buildRace} from './race'
import {buildStory} from './story'
import {mendAction} from '../../server/director/waveAction'
import {mendAim} from '../../server/director/aimBoard'
import {mendBuild} from '../../server/director/buildBoard'
import {mendPlatform} from '../../server/director/platformBoard'
import {mendRace} from '../../server/director/raceBoard'
import {mendStory} from '../../server/director/storyBoard'
import {aimSamples} from '../../server/director/aimSamples'
import {buildSamples} from '../../server/director/buildSamples'
import {platformSamples} from '../../server/director/platformSamples'
import {raceSamples} from '../../server/director/raceSamples'
import {storySamples} from '../../server/director/storySamples'
import {waveSamples} from '../../server/director/waveSamples'

type Raw=Record<string,unknown>
const cast=(list:unknown,...names:string[])=>(list as Raw[]).map((item,k)=>({...item,figure:names[k%names.length]}))
const person=(raw:unknown,figure:string)=>({...raw as Raw,figure})
const bases={
  action:(view:'2d'|'3d')=>{const {title,answer}=waveSamples[0],a=answer as Raw
    return buildAction(mendAction({...a,camera:view==='2d'?'arena2d':'arena3d',hero:person(a.hero,'ranger'),foes:cast(a.foes,'skeleton','skeletonwarrior'),look:{...a.look as Raw,decor:['spruce','house']}},title,view))},
  race:(view:'2d'|'3d')=>{const {title,answer}=raceSamples[0],a=answer as Raw
    return buildRace(mendRace({...a,camera:view==='2d'?'turn2d':'chase3d',hero:person(a.hero,'taxi'),track:{...a.track as Raw,decor:['house','spruce','streetlight']}},title,view))},
  platform:(view:'2d'|'3d')=>{const {title,answer}=platformSamples[0],a=answer as Raw
    return buildPlatform(mendPlatform({...a,hero:person(a.hero,'ranger'),foes:cast(a.foes,'skeleton'),world:{...a.world as Raw,decor:['house','spruce','rocks']}},title,view))},
  aim:(view:'2d'|'3d')=>{const {title,answer}=aimSamples[0],a=answer as Raw
    return buildAim(mendAim({...a,hero:person(a.hero,'barbarian'),world:{...a.world as Raw,decor:['windmill','spruce','boulder']}},title,view))},
  build:(view:'2d'|'3d')=>{const {title,answer}=buildSamples[0],a=answer as Raw
    return buildBuild(mendBuild({...a,buildings:cast(a.buildings,'catapult','well','market'),foes:cast(a.foes,'skeleton'),map:{...a.map as Raw,decor:['spruce','boulder']}},title,view))},
  story:(view:'2d'|'3d')=>{const {title,answer}=storySamples[1],a=answer as Raw
    return buildStory(mendStory({...a,hero:person(a.hero,'ranger'),people:cast(a.people,'mage','barbarian'),places:(a.places as Raw[]).map(place=>({...place,decor:['house','spruce','rocks']}))},title,view))},
}
test('every library name has a drawing for a flat game',()=>{
  for(const kind of libraryKinds)expect([...figureNames,...spriteKinds]).toContain(flatName(kind))
  expect(flatName('fox')).toBe('fox')
  for(const kind of [...libraryScenery,...libraryNature])expect(isLibraryKind(kind)).toBe(true)
  expect(libraryAdvice).toContain('skeletonwarrior')
})
test('a new model takes no name from a drawing of a base, because a small change of an old game would swap its look',()=>{
  const drawings=[...figureNames,...platformNames,...aimNames,...buildingNames,...vehicleNames]
  // These are older than the rule.
  expect([...new Set(drawings.filter(isLibraryKind))].sort()).toEqual(['ballista','banner','barrel','bottle','cannon','castle','dome','ghost','house','knight','mage','market','mine','obelisk','parcel','sedan','spikes','spire','turret'])
  for(const [name,twin] of [['redfox','fox'],['graywolf','wolf'],['horse','fox'],['slime','blob'],['pinewood','tree'],['citadel','shrine']])expect(flatName(name)).toBe(twin)
})
test.each(Object.keys(bases) as (keyof typeof bases)[])('the %s base draws library models in 3D and their drawings in 2D',name=>{
  const solid=bases[name]('3d'),flat=bases[name]('2d')
  expect(solid.format).toBe('3d')
  expect(usedModels(solid)).toContain('spruce')
  expect(usedModels(flat)).toEqual([])
  for(const project of [solid,flat]){
    const sim=createFree(project),drawn=new Set<string>()
    for(let n=0;n<240;n++){
      sim.step(n===20||n===60?16:n%80<40?2:0)
      if(n%6===0)for(const {op,args} of sim.frame().commands){
        if(op==='model'&&isLibraryKind(String(args[0])))drawn.add(String(args[0]))
        if(op==='sprite')expect(isLibraryKind(String(args[0]))).toBe(false)
      }
    }
    if(project===flat)expect(drawn.size).toBe(0)
    else expect(drawn.size).toBeGreaterThan(1)
  }
})

test('a 3D arena stands in a place: one landmark, buildings behind the fence, only low things in front and inside',()=>{
  const {title,answer}=waveSamples[0],a=answer as Raw
  for(const list of [['house','windmill','torch','tree'],['watchtower','church'],['spruce','boulder']])for(const floor of ['tufts','tiles']){
    const project=buildAction(mendAction({...a,camera:'arena3d',look:{...a.look as Raw,floor,decor:list}},title,'3d'))
    const init=project.scripts[0].source,decor=JSON.parse(/s\.decor=(\[.*?\]);/.exec(init)![1].replace(/(\w+):/g,'"$1":')) as {k:string;x:number;y:number;z:number;a:number;c:string}[]
    const [width,height]=[/s\.fw=(\d+)/,/s\.fh=(\d+)/].map(find=>Number(find.exec(init)![1]))
    expect(new Set(decor.map(d=>d.k))).toEqual(new Set(list))
    if(list.length>2)expect(decor.filter(d=>d.k==='windmill')).toHaveLength(1)
    for(const d of decor){
      const tall=['house','windmill','watchtower','church'].includes(d.k),inside=d.x>0&&d.x<width&&d.y>0
      if(tall)expect(inside,d.k).toBe(false)
      if(d.y>height)expect(d.z).toBeLessThan(60)
      if(d.k==='spruce')expect(d.c).toBe('#ffffff')
    }
    expect(createFree(project).frame().commands.length).toBeGreaterThan(20)
  }
})
