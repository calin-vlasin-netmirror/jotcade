import {describe,expect,it} from 'vitest'
import {SkinnedMesh} from 'three'
import {appearances,type Hero} from '../types'
import {arenaHeroes,heroes} from '../catalog'
import {draftFrost,frostSpec} from './spec'
import {appearanceOf,isFrostHero,silhouetteOf} from './appearance'
import {makeUnitVisual} from './models'
import {portraitMesh} from './portraitMesh'

const hero:Hero={...heroes[0],id:'aurora-5',name:'Aurora'}

function actorFor(h:Hero){
  const unit=draftFrost('vaeli',1,123).units[0]
  unit.hero=h.id
  const model=makeUnitVisual(unit,{...frostSpec,heroes:[h.id],customHeroes:[h]})
  unit.items.push('damage-1','armor-1')
  model.pose(.35,true,1,{unit})
  model.root.updateMatrixWorld(true)
  const layers:SkinnedMesh[]=[]
  model.root.traverse(o=>{if(o instanceof SkinnedMesh)layers.push(o)})
  return {model,layers}
}

describe('Generated arena characters',()=>{
  it('keeps authored art for the original roster only and resolves legacy heroes by role',()=>{
    const roster=arenaHeroes(frostSpec)
    expect(roster.filter(isFrostHero)).toHaveLength(10)
    expect(new Set(roster.map(appearanceOf)).size).toBe(10)
    expect(isFrostHero({...roster[0],name:'New hero'})).toBe(false)
    expect(isFrostHero({...roster[0],appearance:'dragon'})).toBe(false)
    for(const h of [...heroes,hero,{...hero,id:'constructor'}]){
      expect(isFrostHero(h)).toBe(false)
      expect(silhouetteOf(appearanceOf(h))).toBe(h.role)
      const {model,layers}=actorFor(h)
      expect(layers).toHaveLength(2)
      model.dispose()
    }
  })

  it('binds every appearance to the same custom role, with independent skins and responsive equipment',()=>{
    const actors=appearances.map(appearance=>actorFor({...hero,appearance}))
    expect(new Set(actors.map(a=>a.layers[0].geometry)).size).toBe(appearances.length)
    const poses=new Set<string>()
    for(const {model,layers} of actors){
      expect(layers).toHaveLength(2)
      const [body,gear]=layers
      expect(body.skeleton).toBe(gear.skeleton)
      for(const mesh of layers){
        const {position,skinWeight,skinIndex}=mesh.geometry.attributes
        expect(position.count).toBe(skinWeight.count)
        expect(position.count).toBe(skinIndex.count)
        expect(skinIndex.array.every(i=>i<mesh.skeleton.bones.length)).toBe(true)
        mesh.computeBoundingBox()
        expect(Number.isFinite(mesh.boundingBox!.max.lengthSq())).toBe(true)
      }
      model.pose(.45,false,1)
      model.root.updateMatrixWorld(true)
      const wrist=body.skeleton.getBoneByName('gripR')!
      poses.add(wrist.matrixWorld.elements.map(x=>x.toFixed(2)).join(','))
      model.dispose()
    }
    expect(poses.size).toBe(appearances.length)
  })

  it('renders distinct portraits from the live geometry, stable across renames and replays',()=>{
    const faces=new Set<number>()
    for(const appearance of appearances){
      const image=portraitMesh({...hero,appearance},64)
      const solid=image.filter((_,i)=>i%4===3&&image[i]===255).length
      expect(solid).toBeGreaterThan(64*64*.2)
      expect(solid).toBeLessThan(64*64*.94)
      faces.add(image.reduce((n,c)=>Math.imul(n,31)+c|0,0))
    }
    expect(faces.size).toBe(appearances.length)
    const splash=portraitMesh(hero,80,true)
    expect(splash).toEqual(portraitMesh({...hero,name:'Aurora Prime'},80,true))
    expect(splash).not.toEqual(portraitMesh({...hero,color:'#391ec2'},80,true))
  })
})
