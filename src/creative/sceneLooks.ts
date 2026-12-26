import type {SpatialEnvironment} from '../game3d/spatialEnvironment'
import type {CreativeProject} from './types'

// Presets are plain spatial recipes. They use the same data as the environment
// generator and can be edited later or cleared without changing the level.
export const looks:Record<string,SpatialEnvironment>={
  'Neon downpour':{theme:'neon',lighting:'moonlight',material:'grid',vegetation:'none',
    decor:['lights','panels','cables'],density:2,weather:'rain',intensity:2,mist:2,accent:'#42efff'},
  'Bunker lockdown':{theme:'bunker',lighting:'emergency',material:'metal',vegetation:'none',
    decor:['pipes','panels','vents','lights'],density:2,weather:'sparks',intensity:1,mist:1,accent:'#ff8234'},
  'Sunset ruins':{theme:'overgrown',lighting:'sunset',material:'stone',vegetation:'vines',
    decor:['ruins','vines','torches'],density:3,weather:'fireflies',intensity:2,mist:1,accent:'#ffd778'},
  'Glacier pass':{theme:'ice',lighting:'day',material:'ice',vegetation:'crystals',
    decor:['rocks','crystals'],density:2,weather:'snow',intensity:2,mist:2,accent:'#70ffd8'},
}
export function setLook(p:CreativeProject,id:string,environment?:SpatialEnvironment):CreativeProject{
  const {environments=[],...project}=p
  const next=environments.filter(m=>m.id!==id)
  if(environment)next.push({id,environment:{...environment,decor:[...environment.decor]}})
  return next.length?{...project,environments:next}:project
}
export function lookName(env?:SpatialEnvironment){
  if(!env)return ''
  return Object.entries(looks).find(([,e])=>Object.entries(e).every(([k,v])=>
    JSON.stringify(v)===JSON.stringify(env[k as keyof SpatialEnvironment])))?.[0]??'Custom'
}
