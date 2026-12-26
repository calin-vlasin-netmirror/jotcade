import {builtins, worldGame, type GameConfig} from './catalog'
import type {Draft} from './projects'

// These are presentation options, never instructions or user-defined asset URLs.
// Keep them outside GameConfig so changing a look preserves compatible saves.
export const kitNames = {fox:'Rooftop fox', patrol:'Orbital fleet', post:'Lotus garden'}
export const grades = {
  original: 'none',
  amber: 'sepia(.36) saturate(1.34) brightness(1.04)',
  aurora: 'hue-rotate(65deg) saturate(1.25)',
  dusk: 'hue-rotate(-36deg) saturate(1.12) contrast(1.12)',
} as const
export const atmospheres = {native:'Original', rain:'Rain', snow:'Snow', quiet:'Reduced motion'}
export type ArtKit = {
  family:keyof typeof kitNames
  grade:keyof typeof grades
  atmosphere:keyof typeof atmospheres
}
export const defaultKit=(family:ArtKit['family']):ArtKit=>({family,grade:'original',atmosphere:'native'})
const runners=['rooftop-rush','coast-dash','blossom-leap','moonlit-run','ember-sprint'] as const
const gardenParts={player:'hero',parcel:'box',flower:'flower',wall:'bar'} as const

// A kit renderer must understand every object on the board. Never let a
// template edit replace a visible hazard or goal with an invisible collider.
export function compatibleFamily(config:GameConfig):ArtKit['family']|undefined {
  if(!worldGame(config))return 'fox'
  if(config.stages || config.scene3d || config.creative || config.arena ||
    config.mapWidth || config.mapHeight || config.coinArt || !config.objects.length)return
  const parts=config.objects
  if(parts.some(p=>p.shape==='ship') && parts.every(p=>['ship','drone','bolt','star'].includes(p.shape)))return 'patrol'
  if(parts.some(p=>p.id==='player') && parts.every(p=>Object.hasOwn(gardenParts,p.id) &&
    gardenParts[p.id as keyof typeof gardenParts]===p.shape))return 'post'
}

export function validKit(value:unknown,config:GameConfig):value is ArtKit|undefined {
  if(value===undefined)return true
  if(!value || typeof value!=='object'|| Array.isArray(value) || Object.keys(value).length!==3)return false
  const kit=value as ArtKit
  return typeof kit.family==='string' && kit.family===compatibleFamily(config)
    && typeof kit.grade==='string' && Object.hasOwn(grades,kit.grade)
    && typeof kit.atmosphere==='string' && Object.hasOwn(atmospheres,kit.atmosphere)
}

export function activeKit(game:Pick<Draft,'kit'|'config'|'artwork'>){
  if(game.kit && !Object.keys(game.artwork??{}).length && validKit(game.kit,game.config))return game.kit
}

export function kitCover(game:Pick<Draft,'kit'|'art'|'config'|'artwork'>){
  const kit=activeKit(game)
  if(kit)return kit.family==='fox'?runners[(game.art??-1)+1]:kit.family==='patrol'?'pulse-patrol':'petal-post'
}

export function templateDraft(slug:string):Draft|undefined{
  const source=builtins.find(game=>game.slug===slug)
  if(!source)return
  if(worldGame(source.config)&&source.config.creative){
    return {title:source.title,description:source.description,prompt:'',config:structuredClone(source.config)}
  }
  const family=compatibleFamily(source.config)
  if(!family)return
  return {title:source.title,description:source.description,prompt:'',config:structuredClone(source.config),
    art:source.art,kit:defaultKit(family)}
}

// A sign-in may return to the chooser, never to an arbitrary query string.
export const templateRoute=(path:string)=>builtins.some(game=>path==='/studio?template='+game.slug)

export function carryKit<T extends Pick<Draft,'config'|'kit'>>(draft:T):T{
  return validKit(draft.kit,draft.config)?draft:{...draft,kit:undefined}
}
