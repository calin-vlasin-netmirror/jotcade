import type {ArenaSpec,Hero,HeroDesign} from '../types'
import {bossName} from '../boss'
import {direction,styleNames} from '../direction'
import {appearanceOf,silhouetteOf,type Appearance} from '../frostveil/appearance'
import {teamNames} from '../world'
import {paintLimits as limits,short,type CastHero,type CastOrder,type PaintLook} from './orders'

// What the painter hears about a hero is what its 3D figure wears and holds, so that
// the painting and the figure on the battlefield are the same person.
const roles:Record<Hero['role'],string>={
  warden:'Tank who stands in front and protects the team',ranger:'Shoots from far away',mage:'Casts strong spells from far away',
  assassin:'Quick fighter who strikes alone',support:'Heals and helps the team',
}
const bodies:Record<Appearance,string>={
  knight:'knight',berserker:'wild berserker',archer:'elf archer',hunter:'hunter with a hood',sorcerer:'sorcerer',oracle:'oracle',
  rogue:'masked rogue',witch:'witch',druid:'druid',priest:'priest of a strange order',dragon:'dragon that walks on two legs, with wings',
  automaton:'walking machine with a visor',
}
const held:Record<Appearance,string>={
  knight:'lance and round shield',berserker:'double-faced hammer and round shield',archer:'bow',hunter:'crossbow',sorcerer:'crescent staff',
  oracle:'staff with a glass ball',rogue:'two daggers',witch:'two curved sickles',druid:'staff with a lantern',priest:'staff with a ring',
  dragon:'claws',automaton:'cannon arm',
}
const given:Record<HeroDesign['weapon'],string>={sword:'sword',hammer:'war hammer',bow:'bow',staff:'staff',daggers:'two daggers',claws:'long claws'}
const armors:Record<HeroDesign['armor'],string>={plate:'plate armor',leather:'leather armor',robes:'robes',scales:'scale armor',crystal:'clothes with crystals'}

const plain=(text:string,max:number)=>short(text.replace(/[\u0000-\u001f\u007f]+/g,' ').replace(/\s+/g,' ').trim(),max).trim()
export function heroFacts(hero:Hero){
  const form=appearanceOf(hero),build=silhouetteOf(form),{armor,weapon,cape,scale=1}=hero.design??{}
  const wears=armor??(form==='dragon'?'scales':build==='warden'?'plate':form==='sorcerer'||form==='witch'?'crystal':build==='mage'||build==='support'?'robes':'leather')
  return plain([roles[hero.role],'Body: '+bodies[form],'Wears '+armors[wears]+(cape!==false&&form!=='dragon'?' and a cape':''),
    'Weapon: '+(weapon?given[weapon]+(build==='warden'&&(weapon==='sword'||weapon==='hammer')?' and round shield':''):held[form]),
    ...(scale>=1.08?['Bigger than the others']:scale<=.92?['Smaller than the others']:[])].join('. ')+'.',limits.facts)
}
/** The main color, and the color of the glow and the trim. */
export function heroColors(hero:Hero):[string,string]{
  const accent=hero.design?.accent
  if(accent&&accent.toLowerCase()!==hero.color.toLowerCase())return [hero.color,accent]
  // One color alone gives a flat picture. Its light version takes the glow.
  return [hero.color,'#'+[1,3,5].map(i=>Math.round(parseInt(hero.color.slice(i,i+2),16)*.45+255*.55).toString(16).padStart(2,'0')).join('')]
}
export function castHero(hero:Hero,wish=''):CastHero{
  const asked=plain(wish,limits.wish)
  return {id:hero.id,name:plain(hero.name,limits.name)||hero.id,facts:heroFacts(hero),
    spells:Array.from({length:4},(_,i)=>{const a=hero.abilities[i];return plain(a?a.name+': '+a.description:'',limits.spell)||'A strong attack'}),...(asked?{wish:asked}:{})}
}

const lands:Record<ArenaSpec['theme'],string>={forest:'Old forest',desert:'Desert with red rock',ice:'Land of snow and ice',volcanic:'Burnt land with lava',neon:'City of neon light at night'}
const places={crossing:'a river crossing',valley:'a valley',highlands:'highlands',delta:'a river delta'} as const
const homes={citadel:'a citadel',ruins:'old ruins',village:'a village',outpost:'an outpost'} as const
export function worldFacts(spec:ArenaSpec,about=''){
  const {style,landscape,settlement}=direction(spec),time=spec.timeOfDay
  const [one,two]=teamNames(spec)
  return plain(`${lands[spec.theme]}, ${places[landscape]} with ${homes[settlement]}${time&&time!=='dynamic'?' at '+(time==='day'?'daytime':time):''}. `+
    (style==='custom'?'':`Look of the battlefield: ${styleNames[style]}. `)+`Teams: ${one} and ${two}. Boss: ${bossName(spec)}.`+(about.trim()?' About the game: '+about:''),limits.world)
}
export function castOrder(spec:ArenaSpec,heroes:Hero[],{look,title,about,language,wish,wishes,others}:{look:PaintLook;title:string;about?:string;language:string;wish?:string;wishes?:Record<string,string>;others?:string[]}):CastOrder{
  const asked=plain(wish??'',limits.wish),notes=(others??[]).map(note=>plain(note,limits.other)).filter(Boolean).slice(0,30)
  return {slot:'cast',look,language,title:plain(title,120)||'Lane battle',world:worldFacts(spec,about),heroes:heroes.slice(0,limits.heroes).map(hero=>castHero(hero,wishes?.[hero.id])),
    ...(asked?{wish:asked}:{}),...(notes.length?{others:notes}:{})}
}
