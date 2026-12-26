import type { CreativeProject } from './types'
import { assetKind, expeditionKinds } from './free/api'

export type ModelTargets=Partial<Record<'modelHero'|'modelEnemy'|'modelProp',string>>

// Pick a single archetype per slot across the whole project. Re-evaluating
// on each frame would turn trees into gems when the last gem is collected.
export function modelTargets(project:CreativeProject):ModelTargets{
  if(project.format==='2d')return {}
  const free=project.format==='3d'
  const kinds=new Set<string>()
  if(free){
    // Read literal arguments (including ternaries) without running scripts.
    // For a variable argument also consider names assigned elsewhere in code.
    const code=project.scripts.map(s=>s.source).join('\n')
      .replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g,' ')
    let dynamic=false
    for(const match of code.matchAll(/\bmodel\s*\(\s*([^,;]+)/g)){
      const names=[...match[1].matchAll(/['"]([a-zA-Z]+)['"]/g)]
      if(!names.length)dynamic=true
      for(const [,name] of names)kinds.add(assetKind(name))
    }
    if(dynamic)for(const [,name] of code.matchAll(/['"]([a-zA-Z]+)['"]/g))kinds.add(assetKind(name))
  }else{
    for(const scene of project.scenes)for(const e of scene.entities)kinds.add(e.kind)
  }
  const targets:ModelTargets={}
  const hero=(free?['hero','robot','car','ship','boat','diver','rabbit']:['npc']).find(k=>kinds.has(k))
  const enemy=free?(kinds.has('enemy')?'enemy':'wolf'):'guard'
  const prop=(free?['crate','gem','coin','tree','rock','tower','flower','ball','cloud',...expeditionKinds]:['crate','item','orb','pillar'])
    .find(k=>k!==hero&&kinds.has(k))
  if(hero)targets.modelHero=hero
  if(kinds.has(enemy))targets.modelEnemy=enemy
  if(prop)targets.modelProp=prop
  return targets
}
