import type {WorldSpec} from '../game2d/rules'
import type {ArenaSpec} from './types'
import {defaultArena} from './spec'
import {ruleNames,type MatchName} from './ruleNames'
import {defaultRules,rule,type RuleName} from './types'
export function arenaPrompt(prompt:string){
  const s=prompt.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'')
    .replace(/\b(?:no|without|not|fara|nu(?: mai)?(?: vreau)?)\s+(?:(?:a|un|joc|de tip)\s+)*(?:moba|frostveil|dota|riftbound|league of legends)\b/g,'')
  if(/\b(moba|dota(?:\s*[12])?|frost[ -]?veil|riftbound|league of legends|multiplayer online battle arena)\b/.test(s))return true
  const heroes=/\b(hero(?:es)?|eroi(?:i)?|erou(?:l)?)\b/.test(s)
  const lanes=/\b(lane(?:-?uri|s)?|culoar(?:e)?|benzi)\b/.test(s)
  const defenses=/\b(towers?|turrets?|turnuri(?:le)?|turele|(?:enemy|rival|opposing) core|nucleul advers(?:ar)?|nucleul inamic)\b/.test(s)
  const teams=/\b[1-5]\s*(?:vs?\.?|x|contra|versus)\s*[1-5]\b/.test(s)
  return (lanes&&heroes&&defenses)||(teams&&((heroes&&defenses)||(lanes&&(heroes||defenses))))
}

// Explicit requests for a local experiment do not reserve a generation.
export function simulationCount(prompt:string){
  const s=prompt.normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim()
  const m=/^(?:(?:te rog|please)[, ]+)?(?:simuleaza|ruleaza|simulate|run|test)\s+(1|10|100)\s+(?:de\s+)?(?:bot\s+)?(?:matches|match|games|meciuri|meci|jocuri)\b(.*)$/i.exec(s)
  if(!m || /\b(adauga|modifica|fa|schimba|set|change|add|make|edit|increase|decrease)\b/i.test(m[2]))return 0
  return Number(m[1])
}
export function arenaWorld(arena:ArenaSpec=defaultArena(),title='Riftbound'):WorldSpec & {arena:ArenaSpec}{
  return {kind:'world',schema:1,theme:'space',background:'#142633',arena,title,
    description:arena.teamSize+'v'+arena.teamSize+' · '+arena.theme+' arena · '+arena.lanes+(arena.lanes===1?' lane':' lanes')+' · '+arena.minutes+' min. Fight alongside your wave and break the enemy core.',
    instructions:'Pick a hero and push with your wave. Buy gear at a shop, defend your towers and destroy the enemy core.',
    variables:[],objects:[],rules:[]}
}
// Every setting whose value differs, with the old and the new one.
function changes(spec:ArenaSpec,before:ArenaSpec){
  const plain=(v:unknown)=>v===true?'on':v===false?'off':String(v)
  const settings=[['teamSize','Team size'],['lanes','Lanes'],['theme','Region'],['weather','3D weather'],['timeOfDay','3D lighting'],['difficulty','Bot skill'],['fog','Fog of war']] as const
  const match:MatchName[]=['minutes','startingGold','towerPower','waveSeconds']
  return [
    ...(Object.keys(defaultRules) as RuleName[]).filter(k=>rule(spec,k)!==rule(before,k)).map(k=>ruleNames[k]+' '+rule(before,k)+' → '+rule(spec,k)),
    ...match.filter(k=>spec[k]!==before[k]).map(k=>ruleNames[k]+' '+before[k]+' → '+spec[k]),
    ...settings.filter(([k])=>(spec[k]??'dynamic')!==(before[k]??'dynamic')).map(([k,name])=>name+' '+plain(before[k]??'dynamic')+' → '+plain(spec[k]??'dynamic')),
  ]
}
/** Why a wish was left out of a change. The creator reads it next to the wish. */
export const undoneReasons={painted:'Paint heroes above the preview makes this.',unavailable:'The battle engine cannot do this yet.',
  missed:'Nothing was changed for this. Ask for it on its own or set it in the Arena editor.'} as const
/** Describe the validated draft, so a chat reply cannot promise unbuilt features.
 * What changed and what could not be done come first. */
export function arenaSummary(title:string,spec:ArenaSpec,before?:ArenaSpec,undone:string[]=[]){
  const changed=before?changes(spec,before):[]
  const heroes=spec.customHeroes?.filter(h=>spec.heroes.includes(h.id)&&
    JSON.stringify(before?.customHeroes?.find(prev=>prev.id===h.id))!==JSON.stringify(h))??[]
  const items=spec.customItems?.filter(i=>JSON.stringify(before?.customItems?.find(prev=>prev.id===i.id))!==JSON.stringify(i))??[]
  const names=(entries:{name:string}[])=>entries.slice(0,3).map(e=>e.name).join(', ')+(entries.length>3?' and '+(entries.length-3)+' more':'')
  // A new hero can take the place of an own one that was switched off, and new lanes can push towers away.
  const gone=before?.customHeroes?.filter(h=>!spec.customHeroes?.some(own=>own.id===h.id))??[]
  const reset=Object.keys(before?.mapEdits??{}).filter(id=>/^(?:tower|waypoint)-/.test(id)&&!spec.mapEdits?.[id]).length
  const time=!spec.timeOfDay||spec.timeOfDay==='dynamic'?'day/night cycle':spec.timeOfDay
  return [
    changed.length?'Changed · '+changed.slice(0,8).join(', ')+(changed.length>8?' and '+(changed.length-8)+' more':'')+'.':'',
    undone.length?'Not done · '+undone.slice(0,3).join(' '):'',
    gone.length?'Left the arena · '+names(gone)+'.':'',
    reset?'Back in the usual place · '+reset+(reset===1?' tower or bend':' towers and bends')+' moved by hand.':'',
    '“'+title+'” is ready for 3D practice. '+spec.teamSize+'v'+spec.teamSize+' · '+spec.lanes+(spec.lanes===1?' lane':' lanes')+' · '+spec.minutes+' min · '+spec.difficulty+' bots.',
    'Map · '+spec.theme+' · '+(!spec.weather||spec.weather==='dynamic'?'dynamic weather':spec.weather)+' · '+time+' · fog of war '+(spec.fog?'on':'off')+'.',
    spec.art?'Art · '+[spec.art.style,spec.art.landscape,spec.art.settlement,spec.art.wildlife&&'wildlife',spec.art.bridges&&'breakable bridges',spec.art.boss&&'neutral boss',spec.art.weatherEffects&&'storm slowdown'].filter(Boolean).join(' · ')+'.':'',
    'Tower power '+spec.towerPower+'%, '+spec.startingGold+' starting gold, waves every '+spec.waveSeconds+'s.',
    spec.heroes.length+' playable '+(spec.heroes.length===1?'hero':'heroes')+'.',
    heroes.length?(before?'Updated heroes':'Custom heroes')+' · '+names(heroes)+'.':'',
    items.length?'Shop · '+names(items)+'.':'',
  ].filter(Boolean).join(' ')
}
export const arenaIdeas=[
  {name:'Frostline',text:'Build a cinematic 5v5 3D MOBA called Frostline. Three lanes in icy highlands with citadels, wildlife, a neutral boss, breakable bridges, snow and a day/night cycle. Give the ten heroes distinct costumes, including a knight in plate with a crimson cape, and spells that can trigger Shatter. Use 600 starting gold, fog of war and 12 minute matches.'},
  {name:'Volcanic duel',text:'Build a volcanic 1v1 MOBA at dusk with falling ash, one lane and 8 minute matches. Add a dragon mage with poison, a dash, a shield and a meteor strike for Wildfire.'},
  {name:'Neon jungle',text:'Make a 4v4 neon MOBA at night with sparks, two lanes, tough bots and camps in the jungle. Add an automaton warden with stun and dash and a new item called Prism Shard that gives +25 damage.'}
]
