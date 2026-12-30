import {artSlots,figureSlot,isModelSlot,takesFigures,type Artwork,type ArtSlot,type ModelSlot} from '../artwork'
import {getHero} from '../arena/catalog'
import type {ArenaSpec} from '../arena/types'
import type {GameConfig} from '../catalog'
import {modelsIn} from '../creative/free/castModels'
import {modelTargets} from '../creative/modelTargets'
import {modelLabel} from '../models3d/labels'
import {libraryGroups,libraryKinds} from '../models3d/names'
import {assetKind} from '../creative/free/api'
import {castTable} from '../bases/desk'
import type {CreativeProject} from '../creative/types'

/** Something in the game that can get an own model. */
export type Target={id:string;label:string;kind?:string;hero?:string
  /** The creator wrote this name. It is never translated. */
  named?:boolean
  role?:'player'|'opponent'
  /** A figure of the game that is drawn from simple shapes until it gets a model. */
  figure?:string;moves?:boolean}
export type Cast={artwork:Artwork;slots:NonNullable<ArenaSpec['modelSlots']>
  /** Figures of the game that stand in for a kind of the library. */
  models:Record<string,string>}
// The game draws an own model under a name of the library. Without the model that is what people see.
const stand={moves:[...libraryGroups.people,...libraryGroups.monsters,'taxi','sedan','wagon'],rests:'trophy barrel banner emblem stool bench pillar bottle candle table chair keg'.split(' ')}
export const castOf=(config:GameConfig,artwork:Artwork={}):Cast=>{
  const world='kind' in config&&config.kind==='world'?config:undefined
  return {artwork,slots:world?.arena?.modelSlots??{},models:castTable(world?.creative)?.models??{}}
}
const roles:Record<ModelSlot,string>={modelHero:'Player',modelEnemy:'Opponents',modelProp:'Objects'}
const shelves:ModelSlot[]=['modelHero','modelEnemy','modelProp']

export function targetsOf(config:GameConfig):Target[]{
  if(!('kind' in config)||config.kind!=='world')return []
  if(config.arena){const {arena}=config;return arena.heroes.map(hero=>({id:'hero-'+hero,label:getHero(arena,hero)!.name,named:true,hero}))}
  if(takesFigures(config)){
    const kinds=modelsIn(config.creative!),table=castTable(config.creative),own=new Set(Object.values(table?.models??{}))
    const actors:Target[]=[]
    for(const {figure,looks,names,role,moves} of table?.actors??[]){
      const kind=assetKind(looks),drawn=figure===looks&&!table!.models[figure]&&kinds.includes(kind),same=drawn&&actors.find(actor=>actor.kind===kind)
      // Two words for one kind are one model.
      if(same)same.label+=', '+names[0]
      else actors.push({id:drawn?figureSlot(kind):'cast-'+figure,label:names.slice(0,3).join(', '),named:true,...(role==='other'?{}:{role}),...(drawn?{kind}:{figure,moves})})
    }
    return [...actors,...kinds.filter(kind=>!own.has(kind)&&!actors.some(actor=>actor.kind===kind)).map(kind=>({id:figureSlot(kind),label:modelLabel(kind),kind}))]
  }
  const kinds=config.creative?modelTargets(config.creative):{}
  return artSlots(config).filter(isModelSlot).map(id=>({id,label:kinds[id]?modelLabel(kinds[id]!):roles[id]}))
}
export const slotOf=({id,hero,figure}:Target,{slots,models}:Cast):ArtSlot|undefined=>hero?shelves.find(slot=>slots[slot]===hero):figure?models[figure]?figureSlot(models[figure]):undefined:id as ArtSlot
export const modelOf=(target:Target,cast:Cast)=>{const slot=slotOf(target,cast);return slot&&cast.artwork[slot]}
/** An arena shows up to three heroes with their own model. */
export const hasRoom=(target:Target,cast:Cast)=>!target.hero||!!slotOf(target,cast)||shelves.some(slot=>!cast.slots[slot])
/** Gives a figure its own model, or takes it back. */
export function giveModel(target:Target,cast:Cast,asset:string|undefined,config:GameConfig):Cast{
  const artwork={...cast.artwork},slots={...cast.slots},models={...cast.models}
  if(target.figure){
    const scripts='creative' in config&&config.creative?.scripts||[],taken=Object.values(models)
    if(asset&&!models[target.figure]){
      const free=[...stand[target.moves?'moves':'rests'],...libraryKinds].find(kind=>!taken.includes(kind)&&!scripts.some(({source})=>source.includes("'"+kind+"'")||source.includes('"'+kind+'"')))
      if(!free||taken.length>=16)return cast
      models[target.figure]=free
    }
    const kind=models[target.figure]
    if(!kind)return cast
    if(asset)artwork[figureSlot(kind)]=asset
    else{delete artwork[figureSlot(kind)];delete models[target.figure]}
    return {artwork,slots,models}
  }
  const slot=slotOf(target,cast)??(target.hero&&asset?shelves.find(one=>!slots[one]):undefined)
  if(!slot)return cast
  if(asset){
    artwork[slot]=asset
    if(target.hero&&isModelSlot(slot))slots[slot]=target.hero
  }else{
    delete artwork[slot]
    if(isModelSlot(slot))delete slots[slot]
  }
  return {artwork,slots,models}
}
/** The game with the figures that a cast gives a model of the library. */
export function withCast(project:CreativeProject,cast:Cast):CreativeProject{
  const table=castTable(project)
  return table&&JSON.stringify(table.models)!==JSON.stringify(cast.models)?table.change(project,cast.models):project
}
