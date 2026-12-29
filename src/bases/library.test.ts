import {expect,test} from 'vitest'
import {createFree} from '../creative/free/game'
import {usedModels} from '../creative/free/usedModels'
import {isLibraryKind,libraryKinds} from '../models3d/names'
import {figureNames,flatName,libraryAdvice,libraryNature,libraryScenery} from './action/figures'
import {spriteKinds} from '../creative/free/api'
import {buildAction} from './action'
import {buildAim} from './aim'
import {buildBuild} from './build'
import {buildPlatform} from './platform'
import {buildRace} from './race'
import {mendAction} from '../../server/director/waveAction'
import {mendAim} from '../../server/director/aimBoard'
import {mendBuild} from '../../server/director/buildBoard'
import {mendPlatform} from '../../server/director/platformBoard'
import {mendRace} from '../../server/director/raceBoard'
import {aimSamples} from '../../server/director/aimSamples'
import {buildSamples} from '../../server/director/buildSamples'
import {platformSamples} from '../../server/director/platformSamples'
import {raceSamples} from '../../server/director/raceSamples'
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
}
test('every library name has a drawing for a flat game',()=>{
  for(const kind of libraryKinds)expect([...figureNames,...spriteKinds]).toContain(flatName(kind))
  expect(flatName('fox')).toBe('fox')
  for(const kind of [...libraryScenery,...libraryNature])expect(isLibraryKind(kind)).toBe(true)
  expect(libraryAdvice).toContain('skeletonwarrior')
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
