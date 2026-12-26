// Cosmetic data only. Meshes, particles and lighting are built by the renderer.
export const environmentChoices = {
  biome:['forest','tundra','desert','volcanic','coast','meadow','cosmic','ruins'],
  lighting:['day','sunset','moonlight','dawn','overcast'],
  vegetation:['none','pines','palms','mushrooms','oaks','cacti','crystals'],
  density:[0,1,2,3],
  weather:['clear','rain','snow','fog','embers','fireflies','sand','leaves'],
  intensity:[1,2,3],
  mist:[0,1,2,3],
  surface:['grass','stone','crystal','metal'],
  landmark:['castle','tower','temple','none'],
} as const
export const decorations = ['waterfall','lanterns','ruins','crystals','lava','fireflies','rocks','arches','flowers','mushrooms','torches'] as const
export type StageEnvironment = {
  [Key in keyof typeof environmentChoices]:(typeof environmentChoices)[Key][number]
} & {decor:(typeof decorations)[number][];accent:string}

export function validEnvironment(value:unknown):value is StageEnvironment {
  if (!value || typeof value!=='object' || Array.isArray(value)) return false
  const env=value as Record<string,unknown>
  return Object.keys(value).length===Object.keys(environmentChoices).length+2 &&
    Object.entries(environmentChoices).every(([k,list])=>Object.hasOwn(env,k) && (list as readonly unknown[]).includes(env[k])) &&
    Object.hasOwn(env,'decor') && Array.isArray(env.decor) && env.decor.length<=4 &&
    env.decor.every(key=>decorations.includes(key)) && new Set(env.decor).size===env.decor.length &&
    Object.hasOwn(env,'accent') && typeof env.accent==='string' && /^#[\da-f]{6}$/i.test(env.accent)
}
