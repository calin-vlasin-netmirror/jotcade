import {createFree} from '../../src/creative/free/game'
import {direction} from '../../src/arena/direction'
import type {GameConfig} from '../../src/catalog'
import {spatialFor} from '../../src/game3d/spatialEnvironment'
import type {CreativeProject} from '../../src/creative/types'
import type {VisualMemory} from '../../src/director/types'

function color(value:string|number){
  if(typeof value!=='string')return
  const normalized=value.toLowerCase().replace(/\s+/g,' ')
  if(/^(#[0-9a-f]{3,8}|[a-z]{3,20}|(?:rgb|hsl)a?\([\d,.% /+\-]+\))$/.test(normalized))return normalized
}
function rounded(value:string|number){return Math.round(Number(value)*1000)/1000}

function environment(env:ReturnType<typeof spatialFor>){
  return env?[env.theme,env.lighting,env.material,env.weather,env.vegetation,...env.decor].join(' '):''
}

export const runnerScenery=(art?:number|null)=>['coast','blossom','moonlight','lanterns'][art??-1]??'sunset'

/** Native games store scene choices in the renderer configuration. Skip
 * private model identifiers, scene files and the contents of uploaded art. */
export function dedicatedVisualMemory(game:GameConfig,art?:number|null):VisualMemory|undefined{
  if(!('kind' in game))return {
    palette:[],subjects:[game.player,game.collectible],scenery:[game.scene,runnerScenery(art)],
  }
  if(game.arena){
    const {theme,timeOfDay,weather,heroes,customHeroes}=game.arena
    const style=direction(game.arena)
    return {palette:[...new Set([style.palette,...customHeroes?.map(hero=>hero.color)??[]])].slice(0,8),
      subjects:heroes.slice(0,12),scenery:[theme,style.style,style.landscape,style.settlement,timeOfDay??'',weather??''].filter(Boolean)}
  }
  if(game.scene3d?.route==='maze'){
    const {style,camera,sky,surface,heroColor,hero}=game.scene3d
    return {palette:[...new Set([heroColor,game.background,...game.atmosphere?[game.atmosphere.accent]:[]])],
      subjects:[hero],scenery:[style,camera+' person',sky,surface,environment(game.atmosphere)].filter(Boolean)}
  }
}

/** Read the actual draw commands after aliases and palette overrides are
 * applied. Keep only bounded descriptions. Never copy UI text or source.
 * One opening frame keeps this independent of replay length and browser QA. */
export function visualMemory(game:CreativeProject):VisualMemory|undefined{
  if(!game.format)return
  try{
    const colors=new Map<string,number>(), assets=new Set<string>(), scenery=new Set<string>()
    const env=spatialFor(game)
    if(env){colors.set(env.accent,1);scenery.add(environment(env))}
    const shapes=new Set<string>()
    let camera:number[]|undefined
    for(const {op,args,material} of createFree(game).frame().commands){
      if(op==='text'||op==='worldLabel')continue
      if(op==='camera'){camera=args.map(rounded);continue}
      if(op==='backdrop'){scenery.add('backdrop '+args[0]);continue}
      if(op==='streamWorld'){scenery.add('biome '+args[2]);continue}
      const asset=op==='model'||op==='sprite'
      const shades=args.slice(asset?1:0).map(color).filter((c):c is string=>!!c)
      for(const c of shades)colors.set(c,1+(colors.get(c)??0))
      if(asset){
        const size=rounded(args[op==='model'?4:3])
        assets.add([op,args[0],size,shades[0]].join(' ').trim().slice(0,120))
      }else if(material)scenery.add(('surface '+material+' '+shades.join(' ')).trim())
      else if(op==='gradient'||op==='sky'||op==='clear')scenery.add((op+' '+shades.join(' ')).trim().slice(0,120))
      else shapes.add((op+' '+shades.join(' ')).trim())
    }
    if(!colors.size&&!assets.size&&!scenery.size&&!shapes.size)return
    const palette=[...colors].sort((a,b)=>b[1]-a[1]).slice(0,8).map(([name])=>name)
    return {palette,subjects:[...assets,...shapes].slice(0,12),scenery:[...scenery].slice(0,8),...(camera?{camera}:{})}
  }catch{
    // Older and partially edited projects can be reopened for repair even
    // when the current draw function cannot run.
    return
  }
}
