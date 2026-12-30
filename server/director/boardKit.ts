import {drawings} from './figures'
import {libraryAdvice,libraryFigures} from '../../src/bases/action/figures'
import {finishes,hookLimits,levels,locales,moods,type Twist} from '../../src/bases/kit'
import {backdropKinds,spriteKinds} from '../../src/creative/free/api'
import type {CreativeProject} from '../../src/creative/types'
import type {GameDesign} from '../../src/director/types'
import type {FreePlay} from '../freePlayer'
import {buildContext,PreviewError,structuredBody} from '../openai'
import {briefLanguage} from '../creativeLanguage'
import {copy,pick,range,record} from './pursuit'
import {baseStep} from './baseStep'

// What the race, platform and aim boards have in common on the server: the
// parts of the answer that every game has, free repairs of small slips, and
// the loop that plays a game before it is accepted.
export {copy,pick,range,record}
export const list=(items:object,minItems:number,maxItems:number)=>({type:'array',minItems,maxItems,items})
export const hex={type:'string',pattern:'^#[0-9a-fA-F]{6}$'}
export const figure={type:'string',pattern:'^[a-z][a-z0-9]{1,15}$'}
export const maybe=(item:object)=>({anyOf:[item,{type:'null'}]})
export const partFields={name:copy(20),figure,color:hex,trim:hex}
export const commonFields={
  look:record({finish:pick(finishes),backdrop:pick(backdropKinds),ink:hex,accent:hex,good:hex,danger:hex,music:pick(moods)}),
  figures:list(record({id:figure,turn:{type:'boolean'},parts:list({type:'string',maxLength:90},3,9)}),0,8),
}
export const headFields={result:pick(['game','unsupported','unsafe','rights']),objective:copy(110),locale:pick(locales),level:pick(levels)}
export const twistField=(triggers:readonly string[],effects:readonly string[],hooks:Record<string,number>)=>record({name:copy(26),hint:copy(90),
  rule:record({on:pick(triggers),every:range(1,60),effect:pick(effects)}),
  code:maybe(record(Object.fromEntries(Object.entries(hooks).map(([key,most])=>[key,list({type:'string',maxLength:240},0,most)]))))})

export const guideLines={
  facts:(words:readonly string[])=>'Return unsupported when an explicit rule, control, count or subject of the request cannot be expressed here. Never drop or replace an explicit fact. Use the creator language for every visible string with its proper diacritics. language names it when it is known, otherwise it is the language the prompt is written in. locale is that language when listed: en for English, ro for Romanian, and words is then []. Use custom only for a language that is not listed, and then give words in this order: '+words.join(', ')+'.',
  figures:(names:readonly string[],sprites:readonly string[],turned:string)=>'figure is one of the built-in names or the id of one of your own figures. Built-in: '+names.join(', ')+'. Simple sprites: '+sprites.join(', ')+'. Draw your own figures for subjects that have no exact built-in match, above all the ones that make this world special. A figure is 4 to 8 bold parts painted back to front in a box from -1 to 1, up is negative y. Fill the whole box. Lines: "circle x y radius ink", "rect cx cy width height corner ink" with its middle at cx cy, "triangle x1 y1 x2 y2 x3 y3 ink", "line x1 y1 x2 y2 width ink". ink is body, trim, dark, light or #rrggbb. Append bob, flap, spin, pulse or step for motion. '+turned+' Give a character eyes, a readable outline and the detail that makes it recognizable, and colours that stand out from the world. Things with different roles must differ in shape and colour at a glance. '+libraryAdvice,
  twist:(moments:string)=>'twist is a small mechanic only this game has. rule is a cause and an effect that always works. Set code to null when the rule says everything. Otherwise code implements the full idea with plain JavaScript statements, one per line, for these moments: '+moments+'.',
  end:'Total code at most '+hookLimits.chars+' characters. hint tells the player in one short sentence how the mechanic works and must match what really happens. objective says how to win.',
}
export function boardRequest({name,schema,guide,maxOutput}:{name:string;schema:ReturnType<typeof record>;guide:readonly string[];maxOutput:number}){
  return (prompt:string,design:GameDesign,repair?:object)=>{
    const step=baseStep(schema,guide,design)
    return structuredBody({name,schema:step.schema,maxOutput,instructions:[buildContext,...step.guide].join('\n'),input:JSON.stringify({prompt,language:briefLanguage(prompt),...step.input,repair})})
  }
}

export type Raw=Record<string,unknown>
export const object=(value:unknown):Raw=>value&&typeof value==='object'&&!Array.isArray(value)?value as Raw:{}
export const array=(value:unknown)=>Array.isArray(value)?value as unknown[]:[]
export const plain=(value:unknown,max:number,spare:string)=>{
  const text=typeof value==='string'?value.replace(/[<>\x00-\x1f\x7f-\x9f\u2028-\u202e\u2066-\u2069]|\[\[/gu,' ').replace(/\s+/g,' ').trim():''
  if(!text)return spare
  return text.length<=max?text:text.slice(0,max+1).replace(/\s+\S*$/,'').slice(0,max)
}
export const within=(value:unknown,min:number,max:number,spare:number)=>Math.max(min,Math.min(max,Math.round(Number.isFinite(value)?value as number:spare)))
/** Small slips of the model are mended here for free. Only missing content costs another request. */
export function mendCommon(raw:Raw,title:string,names:readonly string[],sprites:readonly string[],wordKeys:readonly string[],stands=false){
  const drawn=drawings(raw.figures,{names,stands})
  const known=new Set([...drawn.map(item=>item.id),...names,...sprites,...libraryFigures]),twist=object(raw.twist)
  const worded=raw.locale!=='custom'||array(raw.words).length===wordKeys.length&&
    array(raw.words).filter((word,k)=>String(word).trim().toLowerCase()===wordKeys[k]).length<wordKeys.length/2
  return {
    /** A part with a name and a figure that exists. */
    named(item:unknown,name:string,other:string):Raw{const one=object(item),id=String(one.figure).toLowerCase();return {...one,name:plain(one.name,20,name),figure:known.has(id)?id:other}},
    common:{title:plain(title,46,'Game'),objective:plain(raw.objective,110,title),locale:worded?raw.locale:'en',figures:drawn,tune:{},
      twist:{...twist,name:plain(twist.name,26,title.slice(0,26)),hint:plain(twist.hint,90,title)}},
  }
}
/** Three decorations that exist. */
export const mendDecor=(value:unknown,sprites:readonly string[],spare:string[])=>{
  const good=array(value).map(String).filter(kind=>sprites.includes(kind))
  return Array.from({length:spare.length},(_,k)=>good[k]??good[0]??spare[k])
}

type Run={status:string;tick:number;score:number}
type Based={locale:string;twist:Twist}
export function boardPlayer<Spec extends Based,Result extends Run>(base:{
  mend:(raw:Raw,title:string,view:'2d'|'3d')=>Spec
  read:(project?:CreativeProject)=>Spec|undefined
  hint:(spec:Spec)=>string
  balance:(spec:Spec)=>{project:CreativeProject;fair:boolean;win?:Result}
  fly:(project:CreativeProject,how:{skill?:number;limit?:number;look?:number})=>Result
  stages:(run:Result)=>number
  /** Ticks until a player who does nothing has lost, at most. */
  idle:number
}){
  const played=new Map<string,FreePlay>(),{mend,read,hint,balance,fly,stages}=base
  const files=(game:CreativeProject)=>JSON.stringify(game.scripts.map((file,k)=>k===2?'':file.source))
  const rest=(game:CreativeProject)=>fly(game,{skill:0,limit:base.idle,look:120})
  const report=(win:Result|undefined,idle:Result,tried=win):FreePlay=>({verdict:win?'clean':'unsure',won:win&&{tick:win.tick,score:win.score},
    lost:idle.status==='lost'?{tick:idle.tick}:undefined,best:tried?.score??0,stages:tried?stages(tried):0,ticks:(tried?.tick??0)+idle.tick,runs:tried?2:1})
  /** Without own code only the rule runs, so the title card explains the rule and not the idea behind it. */
  const ruled=(spec:Spec):Spec=>({...spec,twist:{...spec.twist,code:null,hint:spec.locale==='custom'?spec.twist.hint:hint(spec)}})
  /** Plays the whole game in the sandbox. A mechanic that stops it gives way to its simple version. */
  function compile(data:Raw,title:string,view:'2d'|'3d'):{project:CreativeProject;codeError?:string;fair:boolean}{
    if(data.result==='unsupported')throw new PreviewError(422,'The game needs custom mechanics. Rebuild as a programmable game using the full brief.','playtest')
    if(data.result==='unsafe'||data.result==='rights')throw new PreviewError(422,'This request requires a different game design.',data.result)
    let spec:Spec
    try{spec=mend(data,title,view);if(!spec.twist.code)spec=ruled(spec)}
    catch(error){throw new PreviewError(422,'Complete the game description. '+(error instanceof Error?error.message:'')+'.','rules')}
    let codeError:string|undefined
    for(;;)try{
      const {project,fair,win}=balance(spec),idle=rest(project)
      // A mechanic must neither win by itself nor make the game impossible.
      if(spec.twist.code&&(!fair||idle.status==='won'))throw Error(fair?'The mechanic wins without playing.':'The mechanic makes the game too hard.')
      if(win){
        if(played.size>3)played.delete(played.keys().next().value!)
        played.set(files(project),report(win,idle))
      }
      return {project,codeError,fair:fair&&idle.status!=='won'}
    }catch(error){
      if(!spec.twist.code)throw new PreviewError(422,'The game stopped. '+(error instanceof Error?error.message:''),'rules')
      codeError=error instanceof Error?error.message.slice(0,200):'The mechanic stopped.'
      spec=ruled(spec)
    }
  }
  return {
    compile,rest,
    response(data:Raw,title:string,view:'2d'|'3d'):Raw{
      const {project:{format,objective,memory,scripts:[init,update,draw,...modules]}}=compile(data,title,view),lines=(source:string)=>source.split('\n')
      return {result:'project',format,title,objective,memory,init:lines(init.source),update:lines(update.source),draw:lines(draw.source),
        modules:modules.map(({id,source})=>({id,source:lines(source)}))}
    },
    /** The test player of the base knows the rules, so its report says more than a random one. */
    play(game:CreativeProject):FreePlay|undefined{
      if(!read(game))return
      const known=played.get(files(game))
      if(known)return known
      let tried:Result|undefined
      try{
        tried=fly(game,{look:40})
        if(tried.status!=='won'){const second=fly(game,{skill:1,look:60});if(second.status==='won')tried=second}
        return report(tried.status==='won'?tried:undefined,rest(game),tried)
      }catch(error){
        return {verdict:'defect',issue:'The game stopped while it was played. '+(error instanceof Error?error.message:''),best:tried?.score??0,stages:0,ticks:tried?.tick??0,runs:1}
      }
    },
  }
}
