import type {GameConfig} from '../catalog'
import {isRunnerConfig} from '../game/engine'
import {suggestsMaze3D} from '../game3d/intent'
import {arenaPrompt} from '../arena/project'
import type {GameDesign} from './types'

export const nativeNames={arena:'MOBA',fps:'FPS maze',runner:'Runner'} as const
export type DedicatedEngine=keyof typeof nativeNames
export const isDedicated=(value:unknown):value is DedicatedEngine=>typeof value==='string'&&Object.hasOwn(nativeNames,value)
export const nativeDimension=(engine:DedicatedEngine)=>engine==='runner'?'2d':'3d'
export const nativeGate=(engine:DedicatedEngine)=>engine==='arena'?'controls':'win'
export function nativePlan(engine:DedicatedEngine,design:GameDesign){
  return (!design.engine||design.engine===engine)&&design.format===nativeDimension(engine)&&design.steps.every(step=>
    step.check===nativeGate(engine)&&!step.proofs?.length&&step.roles.includes('gameplay')&&step.roles.includes('qa'))
}

export function dedicatedEngine(config:GameConfig):DedicatedEngine|undefined {
  if(isRunnerConfig(config))return 'runner'
  if(!config||config.kind!=='world'||config.creative)return
  if(config.arena&&!config.scene3d)return 'arena'
  if(!config.arena&&config.scene3d?.route==='maze'&&config.scene3d.maze)return 'fps'
}

// The rooftop runner uses left/right to adjust pace. Lane movement and
// pursuers require programmable rules, even when the brief says "runner".
export function needsRunnerScripts(text:string){
  const requested=text.replace(/\b(?:no|without|fara|nu vreau)\s+(?:any\s+)?(?:lane[- ](?:changes?|switching)|(?:changing|switching) lanes|schimbar\w* de banda|lanes|benzi|enemies|inamici|dusmani|pursuers?|urmaritori|wolves|lupi|weapons?|arme|combat)\b/g,'')
  const multiLane=/\b(?:lanes|lane-?uri|(?:multi|two|three|four|\d+)[- ]lane|benzi(?:le)?|(?:doua|trei|patru|\d+) culoare)\b/
  const changeLane=/\b(?:lane[- ](?:switch\w*|chang\w*|shift\w*)|(?:switch|change) lane|schimb\w* (?:de |o |din )?(?:banda|culoarul)|de pe o banda)\b/
  const pursuit=/\b(?:pursu\w*|chas(?:e|ing)\w*|urmar(?:i|e)\w*|fugarit\w*|haita|horde|wolf|wolves|lup(?:ul|i|ii)?)\b/
  const combat=/\b(?:enemy|enemies|inamic(?:i+|ul)?|dusman(?:i+|ul)?|boss(?:es)?|weapons?|arm[ae]|combat)\b/
  return multiLane.test(requested)||changeLane.test(requested)||pursuit.test(requested)||combat.test(requested)
}

// Auto only suggests a native engine. A creator can override it before a
// charge. An existing game's engine always comes from its stored revision.
export function nativeSuggestion(brief:string):DedicatedEngine|undefined {
  if(arenaPrompt(brief))return 'arena'
  const text=brief.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'')
  if(suggestsMaze3D(text)&&/\b(fps|shooter|first[- ]person|bunker|buncar|gardieni|guards?)\b/.test(text.replace(/\b\d+\s*fps\b/g,'')))return 'fps'
  if(/\b(?:3[ -]?d|infinite|endless|infinit\w*|fara sfarsit)\b/.test(text))return
  if(/\b(?:runner|rooftop rush)\b/.test(text.replace(/\b(?:no|not|without|fara|nu(?: vreau)?)\s+(?:(?:a|un|joc|de tip|2d)\s+)*runner\b/g,''))&&
    !needsRunnerScripts(text))return 'runner'
}
