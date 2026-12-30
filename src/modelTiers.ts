import type {GameDesign} from './director/types'
import {basesFor,forOne,sharedBases} from './director/baseWords'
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

// English and Romanian, the two languages used in the Studio. Each entry is a
// system that needs its own rules, state and tests, not a visual detail.
const systems:[RegExp,number][]=[
  [/\b(?:multiplayer|co-?op|pvp|online|battle royale|doi jucatori|mai multi jucatori|two players?|2 players?)\b/,3],
  [/\b(?:open world|lume deschisa|mmo\w*|moba|rpg|roguelike|metroidvania|tycoon|city builder|rts|real.time strategy|grand strategy)\b/,3],
  [/\b(?:fps|first.person|third.person|shooter 3d|persoana (?:intai|a treia))\b/,2],
  [/\b3d\b/,1],
  [/\b(?:boss\w*|sefi?)\b/,1],
  [/\b(?:inventor\w*|crafting|loot|echipament\w*|equipment|items?|obiecte)\b/,1],
  [/\b(?:upgrade\w*|skill trees?|abilit\w*|level.?up|experien\w*|xp|imbunatatir\w*)\b/,1],
  [/\b(?:shops?|shopkeep\w*|magazin\w*|econom\w*|trad(?:e|ing)|comert|currency|resurse|resources)\b/,1],
  [/\b(?:quests?|misiun\w*|story\w*|poveste\w*|dialog\w*|npcs?|campaign|campanie)\b/,1],
  [/\b(?:levels|stages|waves|worlds|nivel\w*|stagii|etape|valuri|lumi)\b/,1],
  [/\b(?:enem(?:y|ies)|inamic\w*|dusman\w*|ai opponents?|pathfinding|patrol\w*|patrul\w*)\b/,1],
  [/\b(?:procedural\w*|generat\w* aleator\w*|random(?:ly)? generated)\b/,1],
  [/\b(?:physics|fizica|gravity|gravitat\w*|ragdoll|vehicles?|vehicul\w*|driving)\b/,1],
  [/\b(?:build(?:ing)? (?:bases?|towers?|cities)|tower defen[sc]e|turrets?|turnuri|construi\w*)\b/,1],
  [/\b(?:turn.based|pe ture|card games?|deck|simulat\w*)\b/,1],
]
const classics=/\b(?:pong|snake|sarpe\w*|flappy|breakout|arkanoid|tic.?tac.?toe|x si 0|memory|memorie|whack|clicker|quiz|catch|dodge|simon says|reaction|endless runner)\b/
const small=/\b(?:simple|simplu|simpla|simplut\w*|basic|minimal\w*|tiny|mic|mica|small|quick|rapid|one.button|un singur buton|for (?:kids|toddlers)|pentru copii)\b/
// An edit that touches a value, a color or a text does not need a big model.
const tweak=/\b(?:colou?rs?|culo\w*|speed|vitez\w*|faster|slower|bigger|smaller|larger|mai (?:rapid|lent|mare|mic|greu|usor)\w*|rename|title|titlu\w*|text\w*|font|background|fundal\w*|sound|sunet\w*|volume|score|scor\w*|lives|vieti|harder|easier)\b/

// Rules that depend on other rules are what small models get wrong.
const conditions=/\b(?:if|unless|only|until|before|after|when|while|each time|every|needs?|requires?|locked?|daca|doar|numai|pana|inainte|dupa|cand|cat timp|fiecare|trebuie|altfel)\b/g

const plain=(text:string)=>text.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase()
const requirements=(text:string)=>text.split(/[\n;.!?]+|,|\s(?:and|then|plus|si|apoi)\s/).filter(part=>part.trim().split(/\s+/).length>1).length

/** A pure function of the request, so the browser and the ledger always agree. */
export function complexityOf(prompt:string,sourceBytes=0):Tier{
  const text=plain(saidIn(prompt))
  const editing=sourceBytes>0
  // Friends share the games of some tested bases without any work on it.
  const counted=!editing&&basesFor(text).some(name=>sharedBases.includes(name))?forOne(text):text
  let score=systems.reduce((n,[pattern,weight])=>pattern.test(counted)?n+weight:n,0)
  const parts=requirements(text)
  score+=parts>=14?3:parts>=9?2:parts>=5?1:0
  const rules=text.match(conditions)?.length??0
  score+=rules>=6?2:rules>=3?1:0
  if(text.length>1600)score++
  if(!editing&&classics.test(text))score--
  if(small.test(text))score--
  // A tested base already has the waves, levels, driving or physics that a
  // short request names, so writing its data is not the work of a big model.
  // The people, clues and dialogues of an adventure are, so it keeps its model.
  if(!editing&&score===2&&text.length<=160&&basesFor(text).some(name=>name!=='storyWorld'))score--
  if(editing){
    if(score<=1&&parts<=2&&text.length<=160&&tweak.test(text))return 'simple'
    // A change has to fit into the code that is already there.
    score+=sourceBytes>40_000?2:sourceBytes>14_000?1:0
  }
  return score>=5?'complex':score>=2?'medium':'simple'
}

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
  history.filter(m=>m.role==='user').map(m=>m.text).slice(-4).join('\n')||prompt:prompt

const rank=(tier:Tier)=>tiers.indexOf(tier)
export const higher=(a:Tier,b:Tier)=>rank(a)>=rank(b)?a:b
export const lower=(a:Tier,b:Tier)=>rank(a)<=rank(b)?a:b
export const nextTier=(tier:Tier)=>tiers[Math.min(rank(tier)+1,tiers.length-1)]

/** The plan reveals work that a short prompt hides. It can only raise the tier. */
export function planComplexity(design:Pick<GameDesign,'steps'|'mechanics'|'architecture'>):Tier{
  const size=design.steps.length+(design.mechanics?.length??0)/3+(design.architecture?.systems.length??0)/2
  return size>=9?'complex':size>=4.5?'medium':'simple'
}
