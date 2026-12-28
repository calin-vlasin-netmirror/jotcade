// Creative v1 project files. Coordinates are in metres, +Z south. Each map character is one square metre.
export type EntityKind = 'crate'|'door'|'guard'|'item'|'switch'|'light'|'exit'|'npc'|'orb'|'pillar'|'platform'|'glass'|'hazard'
export type Entity = {
  id:string; kind:EntityKind; x:number; z:number; y:number
  width:number; depth:number; height:number; color:string; label:string
  // rotation in degrees, speed in metres/s, hp, interaction radius
  yaw:number; speed:number; hp:number; radius:number
}
export type SceneFile = {
  id:string; name:string; map:string[]; spawn:{x:number;z:number;yaw:number}
  wall:string; floor:string; sky:string; texture:'metal'|'stone'|'grid'|'wood'|'brick'|'ice'
  entities:Entity[]
}
export type ScriptFile = {id:string;source:string}
// Only explicit channel exclusions are saved. Older games have no restrictions.
export type ProgramAudio = 'silent'|'no-effects'|'no-music'
// Unspecified axes keep the original arrow + WASD aliases. Replays, gamepad
// and touch controls use logical directions regardless of the physical keys.
export type ProgramKeyboard = { horizontal?:'arrows'|'letters'; vertical?:'arrows'|'letters' }
export const allowsEffects=(audio?:ProgramAudio)=>audio!=='silent'&&audio!=='no-effects'
export const allowsMusic=(audio?:ProgramAudio)=>audio!=='silent'&&audio!=='no-music'
export type CreativeProject = {
  studio?:import('../studio3d/scene').StudioScene
  environments?:{id:string;environment:import('../game3d/spatialEnvironment').SpatialEnvironment}[]
  // Original bunker projects have no format. Free projects use init/update/draw programs.
  format?:'2d'|'3d'
  audio?:ProgramAudio
  keyboard?:ProgramKeyboard
  version:1; title:string; objective:string; memory:string; scenes:SceneFile[]; scripts:ScriptFile[]
}
export type GameEvent = 'start'|'second'|'use'|'touch'|'kill'|'shoot'|'hurt'|'see'|'enter'|'jump'|'reload'
export type Effect = 'open'|'close'|'hide'|'show'|'destroy'|'teleport'|'color'|'move'|'sound'|'message'|'win'|'lose'|'alert'|'damage'|'speed'|'heal'|'ammo'|'goto'|'spawn'|'weapon'|'music'
export type Command = {effect:Effect;target:string;value:string}
export type ScriptInput = {event:GameEvent;id:string;scene:string;health:number;ammo:number;kills:number;seconds:number}
