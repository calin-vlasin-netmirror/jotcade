import type {GameDesign} from './director/types'
import {saidIn} from './pin'

// Jotcade picks the model from the size of the request. The Studio shows the
// same choice before a build, so keep this file free of server-only code.
export type Tier='simple'|'medium'|'complex'
export const tiers=['simple','medium','complex'] as const
export const isTier=(value:unknown):value is Tier=>tiers.some(t=>t===value)

export const tierInfo:Record<Tier,{label:string;model:string;id:string;reason:string}>={
  simple:{label:'Simple',model:'Claude Haiku 5.5',id:'claude-haiku-5-5',reason:'one clear mechanic'},
  medium:{label:'Medium',model:'Claude Sonnet 5.6',id:'claude-sonnet-5-6',reason:'several connected mechanics'},
  complex:{label:'Complex',model:'Claude Opus 5.6',id:'claude-opus-5-6',reason:'many systems working together'},
}
const names:Record<string,string>={'gpt-5.4-mini':'GPT-5.4 mini','gpt-5.4-nano':'GPT-5.4 nano',
  ...Object.fromEntries(tiers.map(t=>[tierInfo[t].id,tierInfo[t].model]))}
/** Show a name for models we chose, and the raw ID for any other. */
export const modelName=(id:string)=>id.split('+').map(m=>names[m]??m).join(' + ')

/** The only size a creator can ask for by hand. Everything else is measured. */
export const asksComplex=(size:unknown):size is 'complex'=>size==='complex'

/** Size of the code that an edit has to fit into. Zero for a new game. */
export function sourceSize(config:unknown){
  const creative=(config as {creative?:{scripts?:unknown}}|null|undefined)?.creative
  return creative?.scripts?JSON.stringify(creative.scripts).length:0
}
// These two messages stand for the conversation above them.
export const plannedMessages=['Build the game we just planned.','Apply the changes we just discussed.']
export const requestText=(prompt:string,history:{role:string;text:string}[]=[])=>plannedMessages.includes(prompt.trim())?
  history.filter(m=>m.role==='user').map(m=>saidIn(m.text)).slice(-4).join('\n')||prompt:prompt

const rank=(tier:Tier)=>tiers.indexOf(tier)
export const higher=(a:Tier,b:Tier)=>rank(a)>=rank(b)?a:b
export const lower=(a:Tier,b:Tier)=>rank(a)<=rank(b)?a:b
export const nextTier=(tier:Tier)=>tiers[Math.min(rank(tier)+1,tiers.length-1)]

/** The plan reveals work that a short prompt hides. It can only raise the tier. */
export function planComplexity(design:Pick<GameDesign,'steps'|'mechanics'|'architecture'>):Tier{
  const size=design.steps.length+(design.mechanics?.length??0)/3+(design.architecture?.systems.length??0)/2
  return size>=9?'complex':size>=4.5?'medium':'simple'
}
