import {heroOf,heroSlot,isHeroSlot,type Artwork,type HeroShelf,type HeroSlot} from '../../artwork'
import type {GameConfig} from '../../catalog'
import {castCeiling,ceilings} from '../../coins'
import {language} from '../../i18n/language'
import {arenaHeroes} from '../catalog'
import {direction} from '../direction'
import {castLimits} from '../spec'
import type {ArenaSpec,Hero,HeroStory} from '../types'
import {castHero,castOrder,heroColors,heroFacts} from './brief'
import {hold,keepFace,order,outcome,paintingsOf,PaintError,versionOf,type Answer,type Outcome} from './client'
import {faceIn,lookName,paintLimits,paintLooks,short,type CastCard,type CastOrder,type Face,type HeroAsset,type PaintLook,type PaintOrder} from './orders'

// Painting a whole roster takes a few minutes. The work belongs to the page, not to
// the window that shows it, so the window can be closed while the painter goes on.

export type PaintedGame={id:string;version:number;config:GameConfig;artwork?:Artwork}
type Slot='splash'|'skills'
const both:Slot[]=['splash','skills']
/** What is happening with a hero, or what went wrong. */
export type Work={doing?:'waiting'|'painting'|'icons';problem?:string}
/** Notes about a hero, and what they were written for. They no longer fit once that changes. */
type Notes={card:CastCard;about:string}
/** The parts of a story that changed. An empty text takes that part away, and so does `null` for the place of the face. */
type Change={title?:string;story?:string;face?:[number,number]|null}
export type PaintState={
  look:PaintLook
  /** One line for all heroes. */
  wish:string
  /** And one for a single hero: what he should look like, or what should change about his painting. A painting that was made with it uses it up. */
  wishes:Record<string,string>
  /** Pictures that the game does not have yet. `null` takes one away. */
  art:Partial<Record<HeroSlot,string|null>>
  /** What the game does not have yet of the titles and stories. Another tab can have saved the rest meanwhile, so the rest is not in here. */
  cast:Record<string,Change>
  notes:Record<string,Notes>
  library:HeroAsset[];loaded:boolean
  work:Record<string,Work>
  phase:''|'texts'|'paint';stopping:boolean
  heroes:number;ready:number
  /** What this visit used, and how many orders ended. */
  coins:number;orders:number
  problem:string
}
/** `wish`: what the creator said about this hero. The writer works it into the notes, or the painter gets it together with `base`, the picture to change. */
type Task={hero:Hero;slot:Slot;wish?:string;base?:string}
/** An order, until what it brought is put away. Its number finds the answer again after a lost connection or a closed page. */
type Sent={id:string;slot:Slot|'cast';heroes:string[]
  /** What the texts were written for, hero by hero. */
  about?:string[]
  /** What the creator said about the painting. */
  wish?:string}
export type Tools={order:typeof order;outcome:typeof outcome;face:typeof keepFace;library:typeof paintingsOf;version:typeof versionOf;hold:typeof hold
  pause:(ms:number)=>Promise<void>;store?:Pick<Storage,'getItem'|'setItem'>}

const usualLook=(spec:ArenaSpec):PaintLook=>({anime:'anime',dark:'dark',cyberpunk:'neon',scifi:'neon'} as Partial<Record<string,PaintLook>>)[direction(spec).style]??'painted'
export const arenaOf=(game:PaintedGame)=>'kind' in game.config&&game.config.kind==='world'?game.config.arena:undefined

/** The picture that a hero has once the changes are in the game. */
export function pictureOf(state:PaintState,game:PaintedGame,shelf:HeroShelf,hero:string){
  const slot=heroSlot(shelf,hero),own=state.art[slot]
  return own===undefined?game.artwork?.[slot]:own??undefined
}
/** The story that a hero has once the changes are in the game. */
export function storyOf(state:PaintState,game:PaintedGame,hero:string):HeroStory{
  const {face,...words}={...arenaOf(game)?.cast?.[hero],...state.cast[hero]}
  return face?{...words,face}:words
}
/** A story as the game keeps it, without empty texts. */
const tidy=({title,story,face}:HeroStory={}):HeroStory=>({...(title?.trim()?{title:title.trim()}:{}),...(story?.trim()?{story:story.trim()}:{}),...(face?{face}:{})})
const told=(story?:HeroStory)=>JSON.stringify(tidy(story))
/** The game with everything that was made here. The heroes that left keep nothing. */
export function withPaintings(state:PaintState,game:PaintedGame){
  const arena=arenaOf(game)!,artwork:Artwork={...game.artwork},cast:Record<string,HeroStory>={}
  for(const [slot,id] of Object.entries(state.art) as [HeroSlot,string|null][])if(arena.heroes.includes(heroOf(slot))){
    if(id)artwork[slot]=id
    else delete artwork[slot]
  }
  for(const hero of arena.heroes){
    const story=tidy(storyOf(state,game,hero))
    if(Object.keys(story).length)cast[hero]=story
  }
  const {cast:_,...plain}=arena
  return {artwork,arena:(Object.keys(cast).length?{...plain,cast}:plain) as ArenaSpec}
}
export function isChanged(state:PaintState,game:PaintedGame){
  const arena=arenaOf(game)
  return !!arena&&arena.heroes.some(hero=>state.cast[hero]&&told(storyOf(state,game,hero))!==told(arena.cast?.[hero])||
    (['portrait','splash','skills'] as const).some(shelf=>pictureOf(state,game,shelf,hero)!==game.artwork?.[heroSlot(shelf,hero)]))
}
/** The pictures that a hero does not have in the chosen look. */
const lacking=(state:PaintState,game:PaintedGame,hero:string)=>both.filter(slot=>{
  const id=pictureOf(state,game,slot,hero),asset=state.library.find(a=>a.id===id)
  return !id||!!asset&&asset.style!==lookName(state.look)
})
/** Heroes that the main button paints. Whoever was just sent back to the figure stays one. */
export function unpainted(state:PaintState,game:PaintedGame){
  const arena=arenaOf(game)
  return arena?arenaHeroes(arena).filter(hero=>state.art[heroSlot('splash',hero.id)]!==null&&lacking(state,game,hero.id).length>0):[]
}

/** What a painting and a row of icons usually cost in coins, measured with the real service on 1 January 2027. */
export const usually={splash:30,skills:10} as const
/** `all`: also what they have already. `slots`: a new version of only these pictures. */
type Wanted={all?:boolean;slots?:Slot[]}
/** What the painter does for these heroes, what that usually costs and the most that it can cost. What fits is not made again. */
export function planFor(state:PaintState,game:PaintedGame,heroes:Hero[],{all,slots}:Wanted={}){
  const texts:Hero[]=[]
  const tasks=heroes.flatMap(hero=>{
    const wish=slots?'':wishOf(state,hero.id),fits=!!notesFor(state,game,hero,wish)
    let wanted=slots??(all||wish&&!fits?both:lacking(state,game,hero.id))
    // The painting and the icons follow the same notes.
    if(!slots&&!fits&&wanted.includes('splash'))wanted=both
    if(wanted.length&&!fits)texts.push(hero)
    return wanted.map((slot):Task=>({hero,slot,...(wish?{wish}:{})}))
  })
  const sum=(price:Record<Slot,number>)=>tasks.reduce((all,{slot})=>all+price[slot],0)
  let coins=sum(ceilings),usual=sum(usually)
  for(let left=texts.length;left>0;left-=paintLimits.heroes){
    const group=Math.min(left,paintLimits.heroes)
    coins+=castCeiling(group);usual+=8+group
  }
  return {tasks,texts,coins,usual,orders:tasks.length+Math.ceil(texts.length/paintLimits.heroes)}
}
export type Plan=ReturnType<typeof planFor>

/** What the creator said about one hero and no painting followed yet. */
const wishOf=({wishes}:PaintState,hero:string)=>wishes[hero]?.trim()??''
/** What notes are written for. Words about this hero alone come last, on a line of their own. */
const aboutHero=(wish:string,hero:Hero,own='')=>JSON.stringify([wish.trim(),castHero(hero)])+(own&&'\n'+own)
/** What the library wrote down about a picture that this hero has. */
const noteOn=(state:PaintState,game:PaintedGame,slot:Slot,hero:string)=>state.library.find(a=>a.id===pictureOf(state,game,slot,hero))?.prompt
function iconsOf(note=''){
  const icons=note.split(' · ').slice(0,4)
  return icons.length===4&&icons.every(text=>text.trim()&&text.length<=paintLimits.icon)?icons:undefined
}
/** The notes for the painter, as long as nothing about the hero changed since. With a new wish, they have to follow that one. */
function notesFor(state:PaintState,game:PaintedGame,hero:Hero,wish=''):Pick<CastCard,'brief'|'icons'>|undefined{
  const kept=state.notes[hero.id]
  if(kept)return (wish?kept.about:kept.about.split('\n')[0])===aboutHero(state.wish,hero,wish)?kept.card:undefined
  // Painted on another computer: the pictures themselves remember how they were described.
  const brief=short(noteOn(state,game,'splash',hero.id)??'',paintLimits.brief),icons=iconsOf(noteOn(state,game,'skills',hero.id))
  return brief&&icons&&!state.wish.trim()&&!wish?{brief,icons}:undefined
}

const key=(game:string)=>'jotcade-paint-'+game
const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v)
const words=(v:unknown):v is string[]=>Array.isArray(v)&&v.every(text=>typeof text==='string')
/** The look is kept only when the creator chose it. */
type Kept=Pick<PaintState,'wish'|'wishes'|'art'|'cast'|'notes'>&{look?:PaintLook;open:Sent[]
  /** The newest version of the game that the changes were compared with, and the stories in it. */
  seen:{version:number;cast:Record<string,HeroStory>}}
/** What an earlier visit left behind. Anything strange in it is dropped. */
function restore(left='null'):Kept{
  let kept:unknown
  try{kept=JSON.parse(left)}catch{/* Starts from what the game has. */}
  const text=(v:unknown,max:number)=>typeof v==='string'&&v.length<=max?v:undefined
  const {look,wish,wishes,art,cast,notes,open,seen}=record(kept)?kept:{}
  return {
    ...(paintLooks.some(l=>l.id===look)?{look:look as PaintLook}:{}),wish:text(wish,paintLimits.wish)??'',
    wishes:Object.fromEntries(Object.entries(record(wishes)?wishes:{}).filter(([,v])=>text(v,paintLimits.wish)!==undefined)) as PaintState['wishes'],
    art:Object.fromEntries(Object.entries(record(art)?art:{}).filter(([slot,id])=>isHeroSlot(slot)&&(id===null||!!text(id,40)))) as PaintState['art'],
    cast:Object.fromEntries(Object.entries(record(cast)?cast:{}).flatMap(([hero,v])=>{
      if(!record(v))return []
      const title=text(v.title,castLimits.title),story=text(v.story,castLimits.story),face=v.face===null?null:Array.isArray(v.face)&&v.face.length===2&&v.face.every(n=>Number.isInteger(n)&&n>=0&&n<=100)?v.face as [number,number]:undefined
      return [[hero,{...(title===undefined?{}:{title}),...(story===undefined?{}:{story}),...(face===undefined?{}:{face})}]]
    })),
    notes:Object.fromEntries(Object.entries(record(notes)?notes:{}).filter(([,v])=>record(v)&&typeof v.about==='string'&&record(v.card)&&
      ['id','title','story','brief'].every(k=>typeof (v.card as Record<string,unknown>)[k]==='string')&&words(v.card.icons)&&v.card.icons.length===4)) as PaintState['notes'],
    open:(Array.isArray(open)?open:[]).filter((v):v is Sent=>record(v)&&!!text(v.id,40)&&[...both,'cast'].includes(v.slot as string)&&words(v.heroes)&&(v.slot!=='cast'||words(v.about))&&['string','undefined'].includes(typeof v.wish)),
    seen:record(seen)&&typeof seen.version==='number'&&record(seen.cast)?seen as Kept['seen']:{version:0,cast:{}},
  }
}

const waits=[5_000,15_000,30_000,60_000]
/** Three at once, or a busy painter: that passes. */
const passes=({status,message}:PaintError)=>status===409&&/progress/.test(message)||status===429&&/in a minute/.test(message)
const said=(reason:unknown)=>reason instanceof Error&&(reason.name==='Error'||'status' in reason)?reason.message:'This did not work. Try again.'
/** The creator pressed Stop, or the work ended for another reason. Nobody needs to read that. */
const stopped=Error('Stopped')
const outdated='A newer version of this game was saved. Reload the page to go on.'

export function createPainter(first:PaintedGame,tools:Tools){
  let game=first
  const listeners=new Set<()=>void>(),read=()=>{try{return tools.store?.getItem(key(first.id))??undefined}catch{return undefined}}
  /** The list in this browser, as this tab last read or wrote it. */
  let known=read()
  const {look,open:left,seen:before,...kept}=restore(known)
  let state:PaintState={look:look??usualLook(arenaOf(game)!),...kept,
    library:[],loaded:false,work:{},phase:'',stopping:false,heroes:0,ready:0,coins:0,orders:0,problem:''}
  let open=left,seen=before,chosen=!!look,halted=false
  /** This tab is the one that paints. `later`: the look and the wish that another tab chose meanwhile. They count afterwards. */
  let mine=false,later:{look?:PaintLook;wish:string}|undefined
  const save=()=>{
    const {look,wish,wishes,art,cast,notes}=state,text=JSON.stringify({...(chosen?{look}:{}),wish,...later,wishes,art,cast,notes,open,seen} satisfies Kept)
    try{tools.store?.setItem(key(game.id),text);known=text}
    catch{/* The paintings stay in the library. Only this list lasts no longer than the page. */}
  }
  /** For what only this page needs to know. */
  const show=(next:Partial<PaintState>)=>{
    state={...state,...next}
    for(const tell of listeners)tell()
  }
  /** What still counts of the changes. Words that were saved since `seen` go before words of the painter: they can come from another computer, or from an older version. */
  const settle=({cast,notes}:Pick<PaintState,'cast'|'notes'>):PaintState['cast']=>{
    const was=seen,now=arenaOf(game)!.cast??{}
    if(game.version<was.version)return cast
    seen={version:game.version,cast:now}
    return Object.fromEntries(Object.entries(cast).map(([hero,change])=>{
      const next={...change}
      for(const part of ['title','story'] as const){
        const text=now[hero]?.[part]
        if(text&&text!==was.cast[hero]?.[part]&&next[part]===notes[hero]?.card[part])delete next[part]
      }
      return [hero,next]
    }))
  }
  /** Takes over what another tab did. The one that paints keeps its own list and adds what is new: words, or a picture that was chosen. */
  const pull=()=>{
    const text=read()
    if(!text||text===known)return
    const before=restore(known),{look,wish,open:list,seen:since,...theirs}=restore(text),choice={wish,...(look?{look}:{})}
    known=text
    if(!mine){
      open=list
      chosen=!!look
      seen=since
      show({...theirs,...choice,cast:settle(theirs)})
      return
    }
    later=choice
    const art={...state.art},cast={...state.cast},wishes={...state.wishes}
    for(const [hero,text] of Object.entries(theirs.wishes))if(text!==before.wishes[hero])wishes[hero]=text
    for(const [slot,id] of Object.entries(theirs.art) as [HeroSlot,string|null][])if(id!==before.art[slot])art[slot]=id
    for(const [hero,story] of Object.entries(theirs.cast)){
      const parts=Object.entries(story).filter(([part,v])=>JSON.stringify(v)!==JSON.stringify(before.cast[hero]?.[part as keyof Change]))
      if(parts.length)cast[hero]={...cast[hero],...Object.fromEntries(parts)}
    }
    show({art,cast,wishes})
  }
  /** For what the next visit needs too. */
  const set=(next:()=>Partial<PaintState>)=>{pull();show(next());save()}
  const spec=()=>arenaOf(game)!
  const plays=(hero:string)=>spec().heroes.includes(hero)
  const work=(hero:string,next?:Work)=>{
    const {[hero]:_,...others}=state.work
    show({work:next?{...others,[hero]:next}:others})
  }
  /** What the card of a hero says who is not being painted. */
  const note=(hero:string,problem?:string)=>{if(!state.work[hero]?.doing)work(hero,problem?{problem}:undefined)}
  const story=(hero:string,next:Change)=>set(()=>({cast:{...state.cast,[hero]:{...state.cast[hero],...next}}}))
  /** What a hero takes of new texts. What the creator wrote stays, and so does what was taken away from a hero with a painting. Without a painting, an empty text waits for the painter. */
  const worded=(hero:string,card:CastCard,old?:CastCard):Change=>{
    const now=storyOf(state,game,hero),painted=!!pictureOf(state,game,'splash',hero),next:Change={}
    // Saved with a painting. Somebody without any words never had some: his painting was chosen on another computer.
    const saved=!!spec().cast?.[hero]?.face&&!!(old||now.title||now.story)
    for(const part of ['title','story'] as const){
      const text=now[part]
      if(text?text===old?.[part]:!painted||text===undefined&&!saved)next[part]=card[part]
    }
    return next
  }
  /** What the open version of the game has already needs no change. */
  const trim=()=>{
    const art=Object.fromEntries((Object.entries(state.art) as [HeroSlot,string|null][]).filter(([slot,id])=>{
      const hero=heroOf(slot),splash=heroSlot('splash',hero),now=game.artwork?.[slot]??null,saved=!!game.artwork?.[splash]
      if(slot!==heroSlot('portrait',hero))return now!==id
      // The small picture of a painting that is not in this version.
      if(id)return now!==id&&!state.library.some(a=>a.id===id&&a.parent&&a.parent!==pictureOf(state,game,'splash',hero))
      // Back to the figure. Without a painting, the portrait in this version is another one.
      if(state.art[splash]===null)return !!now&&saved
      // A small picture that could not be made is still missing once its painting is saved, unless the creator chose one.
      return !!state.art[splash]||!now&&saved
    }))
    const cast=Object.fromEntries(Object.entries(settle(state)).flatMap(([hero,change])=>{
      const saved=arenaOf(game)?.cast?.[hero],splash=heroSlot('splash',hero)
      const left=Object.entries(change).filter(([part,v])=>{
        const other=told({[part]:v})!==told({[part]:saved?.[part as keyof HeroStory]})
        // The place of the face goes with its painting, and stays as long as that is not saved.
        return part==='face'&&v?!!art[splash]||other&&!!game.artwork?.[splash]:other
      })
      return left.length?[[hero,Object.fromEntries(left)]]:[]
    }))
    if(Object.keys(art).length!==Object.keys(state.art).length||JSON.stringify(cast)!==JSON.stringify(state.cast))set(()=>({art,cast}))
  }
  const spend=({coins=0}:{coins?:number})=>show({coins:state.coins+coins})
  const begin=(heroes:string[],phase:PaintState['phase'],coins=0)=>{
    halted=false
    show({phase,stopping:false,problem:'',heroes:heroes.length,ready:0,coins,
      work:{...state.work,...Object.fromEntries(heroes.map(hero=>[hero,{doing:'waiting'} as Work]))}})
  }
  const end=()=>show({phase:'',stopping:false,work:Object.fromEntries(Object.entries(state.work).filter(([,w])=>w.problem))})
  const resting=new Set<()=>void>()
  /** Waits, unless the work ends earlier. */
  const rest=(ms:number)=>new Promise<void>(go=>{
    const on=()=>{resting.delete(on);go()}
    resting.add(on)
    void tools.pause(ms).then(on)
  })
  const wake=()=>{for(const on of [...resting])on()}
  /** Nothing more is ordered. */
  const halt=(reason:unknown)=>{
    if(reason===stopped)return
    halted=true
    show({problem:said(reason)})
    wake()
  }
  let line:Promise<unknown>=Promise.resolve()
  /** One after another, so that only another tab can be in the way. */
  const hold=(work:(alone:boolean)=>Promise<void>)=>{
    const turn=line.then(()=>tools.hold(game.id,async alone=>{
      pull()
      mine=alone
      try{await work(alone)}
      finally{
        mine=false
        if(later){chosen||=!!later.look;show(later)}
        later=undefined
      }
    }))
    line=turn.catch(()=>{})
    return turn
  }

  /** A painting of another hero in the same look. New ones follow its brushwork. */
  const example=(not:string)=>{
    const style=lookName(state.look)
    for(const hero of spec().heroes){
      const id=hero!==not&&pictureOf(state,game,'splash',hero)
      if(id&&state.library.some(asset=>asset.id===id&&asset.style===style))return id
    }
  }

  /** What became of an order, as soon as that is known. The server gives up on one within three minutes. */
  async function find({id}:Sent,answered=false):Promise<Outcome|PaintError|undefined>{
    for(let tries=0;tries<20&&!state.stopping;tries++){
      if(tries)await rest(10_000)
      let now:Outcome|undefined
      // Nobody can ask for a creator who is signed out.
      try{now=await tools.outcome(id)}catch(reason){if((reason as PaintError).status===401)return reason as PaintError}
      // An order can still be on its way to the server when its page asks for the first time.
      if(now&&now.state!=='open'&&(now.state!=='unknown'||tries||answered))return now
    }
  }
  const forget=(id:string)=>{pull();open=open.filter(o=>o.id!==id);save()}
  /** The answer to an order, or why there is none. One that got lost on the way is looked for. */
  async function ask(body:PaintOrder|CastOrder,sent:Sent):Promise<Answer<PaintOrder>|Answer<CastOrder>|PaintError>{
    try{return await tools.order(body,sent.id)}
    catch(e){
      const reason=e as PaintError,{status=0}=reason
      // A browser can send a request again by itself when the line drops. The first one counts.
      const lost=!status||status===409&&/already been submitted/.test(reason.message)
      if(!lost&&status<500){forget(sent.id);return reason}
      const found=await find(sent,status>0)
      if(found instanceof Error||found?.asset||found?.cast)return found as PaintError|Answer<PaintOrder>|Answer<CastOrder>
      if(found)forget(sent.id)
      // The others can have arrived while the line was down.
      return !lost?reason:new PaintError(found&&!expected().length?'The connection was lost before this was finished. Nothing was charged. Try again.':
        'The connection was lost. What is finished by now appears here the next time you paint or open this page.',0)
    }
  }
  let under=0
  const waiting:(()=>void)[]=[]
  /** One order, until it has an answer. What cannot start yet is asked again. Whoever has put the answer away forgets `order`. */
  function send(body:CastOrder,more:{about:string[]}):Promise<Answer<CastOrder>&{order:string}>
  function send(body:PaintOrder,more:{wish?:string}):Promise<Answer<PaintOrder>&{order:string}>
  async function send(body:PaintOrder|CastOrder,more:Pick<Sent,'about'|'wish'>){
    const heroes=body.slot==='cast'?body.heroes.map(h=>h.id):[body.hero]
    for(let tries=0;;){
      // Much can happen in a pause.
      if(halted||state.stopping||!heroes.some(plays))throw stopped
      const sent:Sent={id:crypto.randomUUID(),slot:body.slot,heroes,...more}
      pull()
      open=[...open,sent]
      save()
      under++
      const got=await ask(body,sent),poor=got instanceof Error&&got.status===402
      under--
      // The page shows the coins that are left.
      show({orders:state.orders+1})
      // Each order holds more coins than it uses in the end. Once nobody is left to give some back, there are too few.
      halted||=poor&&!under
      if(!poor||!under)for(const go of waiting.splice(0))go()
      if(!(got instanceof Error))return {...got,order:sent.id}
      if(poor&&under)await new Promise<void>(go=>{waiting.push(go)})
      else if(tries<waits.length&&passes(got))await rest(waits[tries++])
      else throw got
    }
  }

  /** Cuts the face out for the tiles. Returns what went wrong, if anything did. */
  async function face(hero:string,painting:string,spot:Face):Promise<string|undefined>{
    const tile=heroSlot('portrait',hero),now=pictureOf(state,game,'portrait',hero),same=state.library.some(a=>a.id===now&&a.parent===painting)
    // The place is kept too. A narrow screen moves the painting until the face is in the middle.
    const place=()=>{
      const {face}=storyOf(state,game,hero)
      if(state.art[heroSlot('splash',hero)]||face?.[0]!==spot[0]||face[1]!==spot[1])story(hero,{face:[spot[0],spot[1]]})
    }
    if(!same)place()
    try{
      const cut=await tools.face(painting,spot)
      if(pictureOf(state,game,'splash',hero)!==painting)return
      if(same)place()
      set(()=>({art:{...state.art,[tile]:cut.id},library:[cut,...state.library]}))
    }catch(reason){
      if(pictureOf(state,game,'splash',hero)!==painting)return
      // A face from another painting would be somebody else.
      if(!same)set(()=>({art:{...state.art,[tile]:null}}))
      const {status=0}=reason as PaintError
      return status>=400&&status<500?said(reason):'The small picture could not be made. Tap the face in the painting to try again.'
    }
  }
  /** Puts a painting or a row of icons on a hero. Returns what went wrong, if anything did. */
  async function take(asset:HeroAsset,hero:string){
    const card=state.notes[hero]?.card
    // An older version of the game can lack the words of an earlier painting. What was taken away since they came stays away.
    if(card&&asset.slot==='splash'&&!spec().cast?.[hero]?.face){
      const now=storyOf(state,game,hero)
      story(hero,Object.fromEntries((['title','story'] as const).filter(part=>now[part]===undefined).map(part=>[part,card[part]])))
    }
    set(()=>({art:{...state.art,[heroSlot(asset.slot as Slot,hero)]:asset.id},...(state.library.some(a=>a.id===asset.id)?{}:{library:[asset,...state.library]})}))
    if(asset.slot!=='splash')return
    // A cut remembers the place that the creator chose for it.
    const cut=state.library.find(a=>a.slot==='portrait'&&a.parent===asset.id),spot=cut?.face??faceIn(asset)
    if(!cut)return face(hero,asset.id,spot)
    story(hero,{face:[spot[0],spot[1]]})
    set(()=>({art:{...state.art,[heroSlot('portrait',hero)]:cut.id}}))
  }
  /** The painting follows what the creator said about this hero. Whatever was written since then is for the next one. */
  const used=(hero:string,wish?:string)=>{if(wish&&wishOf(state,hero)===wish)set(()=>({wishes:{...state.wishes,[hero]:''}}))}
  /** Gives the heroes their texts. A hero who left finds his when he is back. */
  const tell=(cast:CastCard[],heroes:string[],about:string[])=>set(()=>{
    const notes={...state.notes},stories={...state.cast}
    for(const [i,hero] of heroes.entries()){
      const card=cast.find(c=>c.id===hero)
      if(!card||!about[i])continue
      stories[hero]={...stories[hero],...worded(hero,card,notes[hero]?.card)}
      notes[hero]={card,about:about[i]}
    }
    return {notes,cast:stories}
  })
  async function write(heroes:Hero[],wishes:Record<string,string>){
    for(let i=0;i<heroes.length;i+=paintLimits.heroes){
      const group=heroes.slice(i,i+paintLimits.heroes),wish=state.wish,about=group.map(hero=>aboutHero(wish,hero,wishes[hero.id]))
      // Everyone who has a look already. A new hero must not look like one of them.
      const others=arenaHeroes(spec()).filter(h=>!group.some(one=>one.id===h.id)).flatMap(h=>
        state.notes[h.id]?.card.brief??noteOn(state,game,'splash',h.id)??[])
      const world='kind' in game.config&&game.config.kind==='world'?game.config:undefined
      const {cast,order,...cost}=await send(castOrder(spec(),group,{look:state.look,title:world?.title??'',about:world?.description,
        language:language==='ro'?'Romanian':'English',wish,wishes,others}),{about})
      tell(cast,group.map(h=>h.id),about)
      forget(order)
      spend(cost)
    }
  }

  async function paintAll({tasks,texts}:Pick<Plan,'tasks'|'texts'>){
    const queue=[...tasks],busy:Task[]=[],problems=new Map<string,string>(),failed=new Set<string>()
    let missed=0,leading=false,leader:Promise<void>=Promise.resolve()
    /** What the card of a hero says now. */
    const card=({id}:Hero)=>{
      const mine=(t:Task)=>t.hero.id===id,now=busy.filter(mine),problem=problems.get(id)
      work(id,now.length?{doing:now.some(t=>t.slot==='splash')?'painting':'icons'}:queue.some(mine)&&!halted&&!state.stopping?{doing:'waiting'}:problem?{problem}:undefined)
    }
    async function one(task:Task){
      // The hero as of now. A build can have made another one of it since the press.
      const {slot,wish,base}=task,hero=today([task.hero])[0]??task.hero,old=state.notes[hero.id]?.card,about=noteOn(state,game,slot,hero.id)
      // A change starts from the picture, so older notes are good enough for it.
      const notes=notesFor(state,game,hero,base?'':wish)??(base?{brief:old?.brief||short(about??'',paintLimits.brief)||heroFacts(hero),icons:old?.icons??iconsOf(about)??castHero(hero).spells}:undefined)
      busy.push(task)
      card(hero)
      try{
        if(!notes)throw new PaintError(aboutHero('',hero)===aboutHero('',task.hero)?'The texts for this hero did not come. Try again.':'This hero changed in the meantime. Look at the price and paint again.',422)
        // A changed picture keeps its brushwork, whatever look is chosen by now.
        const like=base?undefined:example(hero.id),style=base&&state.library.find(a=>a.id===base)?.style,look=paintLooks.find(l=>l.name===style)?.id??state.look
        const common={look,hero:hero.id,game:game.id,colors:heroColors(hero),...(base?{wish,base}:{})}
        const {asset,order,...cost}=await send(slot==='splash'?{slot,...common,brief:notes.brief,...(like?{like}:{})}:{slot,...common,icons:notes.icons},slot==='splash'&&wish?{wish}:{})
        missed=0
        spend(cost)
        if(slot==='splash')used(hero.id,wish)
        const problem=await take(asset,hero.id)
        // A page that closes before the small picture is there goes on from here.
        forget(order)
        if(problem)problems.set(hero.id,problem)
      }catch(reason){
        failed.add(hero.id)
        if(reason!==stopped){
          const {status=0}=reason as PaintError
          // One hero can be refused or fail. Without coins, or when nothing works, the others need no try.
          if(status!==422&&(++missed>1||[401,402,403,409,429,503].includes(status)))halt(reason)
          else problems.set(hero.id,said(reason))
        }
      }
      busy.splice(busy.indexOf(task),1)
      if(!failed.has(hero.id)&&![...busy,...queue].some(t=>t.hero.id===hero.id))show({ready:state.ready+1})
      card(hero)
    }
    async function lane(){
      while(queue.length&&!halted&&!state.stopping){
        // The first painting sets the style, so the others wait for it. Icons do not.
        const at=queue.findIndex(t=>t.slot==='skills'||!leading)
        if(at<0){await leader;continue}
        const [task]=queue.splice(at,1)
        if(task.slot==='splash'&&!task.base&&!example(task.hero.id)){
          leading=true
          leader=one(task).finally(()=>{leading=false})
          await leader
        }else await one(task)
      }
    }
    await write(texts,Object.fromEntries(tasks.map(({hero,wish=''})=>[hero.id,wish])))
    show({phase:'paint'})
    await Promise.all([lane(),lane(),lane()])
  }

  /** Orders that nobody heard the end of. The ones for a hero who left wait until the hero is back. */
  const expected=()=>open.filter(o=>o.heroes.some(plays))
  /** Waits for them, and takes what they brought. */
  async function collect(){
    const sent=expected(),pictures=sent.filter(o=>o.slot!=='cast'),failed=new Set<string>()
    let gone:PaintError|undefined
    const doing=(hero:string):Work|undefined=>{
      const mine=pictures.filter(o=>o.heroes[0]===hero)
      return mine.length?{doing:mine.some(o=>o.slot==='splash')?'painting':'icons'}:undefined
    }
    begin([...new Set((pictures.length?pictures:sent).flatMap(o=>o.heroes.filter(plays)))],pictures.length?'paint':'texts')
    for(const {heroes:[hero]} of pictures)work(hero,doing(hero))
    await Promise.all(sent.map(async order=>{
      const answer=await find(order),found=answer instanceof Error?undefined:answer,[hero]=order.heroes
      if(answer instanceof Error)gone=answer
      if(found){show({orders:state.orders+1});spend(found)}
      if(order.slot==='cast'){
        if(found?.cast)tell(found.cast,order.heroes,order.about!)
      }else{
        if(found?.asset)used(hero,order.wish)
        const problem=found?.asset?await take(found.asset,hero):found&&found.state!=='done'?'An earlier order for this hero was not finished. Nothing was charged.':undefined
        if(!found?.asset)failed.add(hero)
        pictures.splice(pictures.indexOf(order),1)
        if(!doing(hero)&&!failed.has(hero))show({ready:state.ready+1})
        work(hero,doing(hero)??(problem?{problem}:undefined))
      }
      if(found)forget(order.id)
    }))
    if(sent.some(o=>open.includes(o))&&!state.stopping)throw gone??Error('The earlier paintings could not be checked. Nothing new was ordered. Check your connection and try again.')
  }
  /** Heroes whose small picture could not be made. */
  const faceless=()=>spec().heroes.filter(hero=>pictureOf(state,game,'splash',hero)&&state.art[heroSlot('portrait',hero)]===null)
  const unfinished=()=>!!(expected().length||faceless().length)
  /** Tries those once more. They are free. */
  async function mend(){
    for(const hero of faceless()){
      const painting=pictureOf(state,game,'splash',hero),[x,y,height]=faceIn(state.library.find(a=>a.id===painting))
      // The creator can have tapped the face already.
      const tapped=storyOf(state,game,hero).face??[x,y]
      if(painting)note(hero,await face(hero,painting,[tapped[0],tapped[1],height]))
    }
  }
  /** The creator pressed a button before this was over. The press has its turn afterwards. */
  let pressed=false
  /** Picks up what was on its way when the page closed. Another tab that paints this game takes it itself. */
  const resume=()=>hold(async alone=>{
    if(!alone||state.phase)return
    const waits=expected().length>0
    try{await newest(true)}catch(reason){halt(reason);return}
    if(waits)try{await collect()}catch(reason){halt(reason)}
    await mend()
    // Without orders, a new run can have begun in the meantime. It ends by itself, and so does the one that waits.
    if(waits&&!pressed)end()
  })

  /** Another tab, computer or build can have saved a version since. What is ordered here could be paid twice and could not be saved, and what arrives here would go over words that are saved by now. `patient`: a lost connection is no reason to stop. */
  async function newest(patient=false){
    const version=await tools.version(game.id).catch(reason=>{if(patient)return 0;throw reason})
    // This tab can be in the middle of saving.
    if(version>game.version)await rest(3_000)
    if(version>game.version)throw Error(outdated)
  }
  /** One press of a button. Nothing is ordered as long as an earlier order can still arrive, and then the plan is made once more. */
  async function run(plan:()=>Omit<Plan,'orders'|'usual'>){
    pull()
    if(state.phase)return
    let next:Omit<Plan,'orders'|'usual'>
    try{next=plan()}catch(reason){show({problem:said(reason)});return}
    const start=(coins?:number)=>begin([...new Set(next.tasks.map(t=>t.hero.id))],'texts',coins)
    if(!next.tasks.length)return
    start()
    pressed=true
    const stay=(e:Event)=>e.preventDefault()
    globalThis.addEventListener?.('beforeunload',stay)
    try{
      await hold(async alone=>{
        pressed=false
        if(!alone)throw Error('This game is being painted in another tab.')
        // Stop counts for a press that waited, too.
        if(state.stopping)return
        chosen=true
        save()
        if(expected().length){
          await newest()
          await collect()
        }
        if(!state.stopping)await newest()
        if(state.stopping)return
        const {coins}=next
        next=plan()
        if(!next.tasks.length)return
        // A build can have changed the heroes since the press.
        if(next.coins>coins)throw Error('The heroes just changed, so nothing was ordered. Look at the price and try again.')
        start(state.coins)
        await paintAll(next)
        if(!state.stopping)await mend()
      })
    }catch(reason){halt(reason)}
    finally{
      globalThis.removeEventListener?.('beforeunload',stay)
      end()
    }
  }
  /** The heroes as they are in the open version of the game. */
  const today=(heroes:Hero[])=>arenaHeroes(spec()).filter(hero=>heroes.some(one=>one.id===hero.id))
  /** A picture that arrives late can be what the creator asks for once more. They see it before it costs anything again. */
  function unseen(hero:string,slot:Slot){
    const before=pictureOf(state,game,slot,hero)
    return ()=>{if(pictureOf(state,game,slot,hero)!==before)throw Error('An earlier picture arrived first, so nothing new was ordered.')}
  }

  // The game can have been saved on another computer since the last visit.
  trim()
  return {
    id:first.id,
    get:()=>state,
    subscribe:(tell:()=>void)=>{listeners.add(tell);return ()=>{listeners.delete(tell)}},
    /** Tells the painter which version of the game is open. What it has already needs no change. */
    meet(next:PaintedGame){
      if(next===game||next.id!==game.id)return
      // The page has the newer version now.
      const current=!state.phase&&state.problem===outdated&&next.version>game.version
      if(current)show({problem:''})
      game=next
      pull()
      trim()
      // Saved with the game, so the last run needs no more words.
      if(!state.phase&&state.ready&&!isChanged(state,next))show({ready:0,coins:0,problem:''})
      // Something can have waited for this version, or for a hero who is back.
      if(!state.phase&&state.loaded&&(current?unfinished():expected().length))void resume()
    },
    /** Something can still arrive, or has to be finished. */
    expects:unfinished,
    /** Reads what was painted before, and picks up what arrived after the page was closed. */
    async load(){
      const used=Object.values(game.artwork??{}) as string[],found=await tools.library(game.id,used)
      const library=[...state.library,...found.filter(a=>!state.library.some(b=>b.id===a.id))].sort((a,b)=>b.created-a.created)
      // On another computer, the look comes from the paintings in the game.
      const style=chosen?undefined:library.find(a=>a.slot==='splash'&&used.includes(a.id))?.style,look=paintLooks.find(l=>l.name===style)?.id
      show({library,loaded:true,...(look?{look}:{})})
      if(unfinished()&&!state.phase)await resume()
    },
    /** Another tab with this game changed the list. */
    sync:pull,
    look:(look:PaintLook)=>set(()=>{chosen=true;return {look}}),
    /** What all heroes have in common, or what one of them should look like. */
    wish:(text:string,hero?:string)=>set(()=>hero?{wishes:{...state.wishes,[hero]:short(text,paintLimits.wish)}}:{wish:short(text,paintLimits.wish)}),
    paint(heroes:Hero[],wanted:Pick<Wanted,'all'>={}){
      const checks=heroes.filter(hero=>wishOf(state,hero.id)).map(hero=>unseen(hero.id,'splash'))
      return run(()=>{for(const check of checks)check();return planFor(state,game,today(heroes),wanted)})
    },
    /** One more picture of a hero. With words about it, the picture that the hero has is changed. */
    again(hero:Hero,slot:Slot,wish=''){
      const text=wish.trim(),base=text?pictureOf(state,game,slot,hero.id):undefined,check=unseen(hero.id,slot)
      return run(()=>{
        check()
        const now=today([hero])
        return base?{tasks:now.map((hero):Task=>({hero,slot,wish:text,base})),texts:[],coins:ceilings[slot]}:planFor(state,game,now,{slots:[slot]})
      })
    },
    stop(){show({stopping:true});wake()},
    /** The creator read what went wrong. */
    calm:()=>show({problem:''}),
    /** An earlier painting. A hero without icons gets the ones back that were made in the same look. */
    async choose(asset:HeroAsset,hero:string){
      const icons=pictureOf(state,game,'skills',hero)?undefined:state.library.find(a=>a.slot==='skills'&&a.hero===hero&&a.style===asset.style)
      if(icons)await take(icons,hero)
      note(hero,await take(asset,hero))
    },
    /** Cuts another part of the painting out for the tiles. */
    async face(hero:string,spot:Face){
      const painting=pictureOf(state,game,'splash',hero)
      if(painting)note(hero,await face(hero,painting,spot))
    },
    /** Back to the figure from the battlefield. A portrait from before the paintings comes back. */
    clear(hero:string){
      const before=game.artwork?.[heroSlot('portrait',hero)],cut=state.library.some(a=>a.id===before&&a.parent)
      story(hero,{face:null})
      set(()=>({art:{...state.art,[heroSlot('splash',hero)]:null,[heroSlot('skills',hero)]:null,[heroSlot('portrait',hero)]:cut?null:before??null}}))
      note(hero)
    },
    /** A text of only spaces counts as none. */
    text:(hero:string,next:Pick<HeroStory,'title'|'story'>)=>story(hero,Object.fromEntries(Object.entries(next).map(([part,text])=>[part,text?.trim()?text:'']))),
  }
}
export type Painter=ReturnType<typeof createPainter>

const painters=new Map<string,Painter>()
export function painterFor(game:PaintedGame):Painter{
  const known=painters.get(game.id)
  if(known){
    known.meet(game)
    return known
  }
  let store:Storage|undefined
  try{store=localStorage}catch{/* Lasts as long as the page. */}
  const painter=createPainter(game,{order,outcome,face:keepFace,library:paintingsOf,version:versionOf,hold,pause:ms=>new Promise(done=>{setTimeout(done,ms)}),store})
  painters.set(game.id,painter)
  addEventListener('storage',e=>{if(e.key===key(game.id))painter.sync()})
  return painter
}
