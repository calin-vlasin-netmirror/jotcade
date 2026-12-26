import type {CreativeProject} from '../creative/types'

// Layout and gameplay remain authoritative. A visual recipe may only select
// bounded effects and geometry that the installed renderer knows how to draw.
export const spatialChoices={
  theme:['bunker','neon','ice','volcanic','overgrown','ruins','desert','orbital'],
  lighting:['day','sunset','moonlight','emergency','overcast'],
  material:['metal','stone','grid','brick','ice','wood'],
  vegetation:['none','vines','moss','mushrooms','pines','palms','crystals'],
  density:[0,1,2,3],
  weather:['clear','rain','snow','fog','embers','fireflies','sand','sparks'],
  intensity:[1,2,3],
  mist:[0,1,2,3],
} as const
export const spatialDecor=['pipes','cables','vents','lights','panels','crystals','lava','ruins','rocks','torches','vines','mushrooms'] as const
export type SpatialEnvironment={
  [Key in keyof typeof spatialChoices]:(typeof spatialChoices)[Key][number]
} & {decor:(typeof spatialDecor)[number][];accent:string}

export function validSpatialEnvironment(value:unknown):value is SpatialEnvironment {
  if(!value || typeof value!=='object' || Array.isArray(value))return false
  const env=value as Record<string,unknown>
  return Object.keys(value).length===Object.keys(spatialChoices).length+2 &&
    Object.entries(spatialChoices).every(([k,list])=>Object.hasOwn(env,k) && (list as readonly unknown[]).includes(env[k])) &&
    Object.hasOwn(env,'decor') && Array.isArray(env.decor) && env.decor.length<=4 &&
    env.decor.every(key=>spatialDecor.includes(key)) && new Set(env.decor).size===env.decor.length &&
    Object.hasOwn(env,'accent') && typeof env.accent==='string' && /^#[\da-f]{6}$/i.test(env.accent)
}

export function spatialFor(project:CreativeProject|undefined,id='world'){
  return project?.environments?.find(item=>item.id===id)?.environment
}

export function validSpatialMaps(project:CreativeProject){
  if(!Object.hasOwn(project,'environments'))return true
  const list=project.environments
  if(project.format==='2d'||!Array.isArray(list)||!list.length||list.length>8)return false
  const ids=new Set(project.format==='3d'?['world']:project.scenes.map(s=>s.id))
  return list.every(entry=>entry && typeof entry==='object' && !Array.isArray(entry) &&
    Object.keys(entry).length===2 && Object.hasOwn(entry,'id') && Object.hasOwn(entry,'environment') &&
    ids.delete(entry.id) && validSpatialEnvironment(entry.environment))
}
