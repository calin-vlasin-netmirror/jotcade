import {expect,test} from 'vitest'
import {heroSlot,type Artwork} from '../../artwork'
import {parseCastOrder,parsePaintOrder} from '../../../server/staging/heroOrders'
import {arenaHeroes,heroes as builtIn} from '../catalog'
import {pruneSlots} from '../direction'
import {arenaWorld} from '../project'
import {defaultArena,validArena} from '../spec'
import type {ArenaSpec,Hero} from '../types'
import {castOrder,heroColors,heroFacts,worldFacts} from './brief'
import {faceSquare,PaintError,type Outcome} from './client'
import {paintingFor,paintingStyle} from './painting'
import {createPainter,isChanged,pictureOf,planFor,storyOf,unpainted,withPaintings,type PaintedGame,type Tools} from './run'
import {faceIn,lookName,type CastCard,type CastOrder,type Face,type FaceCut,type HeroAsset,type PaintOrder} from './orders'

const roster=['flint','sable','lumen','vireo']
const game=(arena:Partial<ArenaSpec>={},artwork?:Artwork):PaintedGame=>({id:'game-1',version:1,config:arenaWorld({...defaultArena(),heroes:roster,...arena},'Painted Test'),...(artwork?{artwork}:{})})
const heroesOf=(g:PaintedGame)=>arenaHeroes((g.config as {arena:ArenaSpec}).arena)

type Order=PaintOrder|CastOrder|FaceCut
const real='5f0c2b1e-7a44-4a35-9a51-2f1f4f6a7d10'
let painted=0
const cardFor=(h:{id:string;name:string}):CastCard=>({id:h.id,title:'The '+h.name+' Keeper',story:h.name+' once held a gate alone. Strike from the side.',
  brief:'A grown hero called '+h.name+' in heavy clothes, looking calm.',icons:['a','b','c','d'].map(c=>'Icon '+c+' of '+h.name)})
/** A painter that answers in turn, so a test can look at what runs at the same time. */
function studio(first=game(),{answer,outcome,kept,library=[],alone=true,pause,face,version=()=>1}:{answer?:(order:Order,n:number)=>Error|undefined
  outcome?:(order:Order|undefined,tries:number)=>Outcome|Error;kept?:string;library?:HeroAsset[];alone?:boolean;pause?:()=>void|Promise<void>;face?:()=>Error|undefined;version?:()=>number|Error}={}){
  const orders:Order[]=[],running:Order[]=[],store=new Map<string,string>(kept?[['jotcade-paint-'+first.id,kept]]:[]),made=[...library],pauses:number[]=[],sent=new Map<string,Order>(),tries=new Map<string,number>()
  let most=0,n=0,held=!alone
  /** What an order brings. */
  function finish(order:Order){
    if(order.slot==='cast'){
      expect(parseCastOrder(order)).toEqual(order)
      return {coins:20,cast:order.heroes.map(cardFor)}
    }
    if(order.slot==='portrait')throw Error('Faces have their own way.')
    // The names of these pictures are readable. Real ones are not.
    expect(parsePaintOrder({...order,game:undefined,...(order.like?{like:real}:{}),...(order.base?{base:real}:{})})).toBeTruthy()
    const asset:HeroAsset={id:order.slot+'-of-'+order.hero+'-'+ ++painted,slot:order.slot,prompt:order.brief??order.icons!.join(' · '),style:lookName(order.look),created:painted,hero:order.hero,game:'game-1',
      ...(order.slot==='splash'?{face:[33,30,34] as [number,number,number]}:{})}
    made.unshift(asset)
    return {asset,coins:order.slot==='splash'?30:10}
  }
  const tools={
    async order(order:Order,id:string){
      orders.push(order);sent.set(id,order);running.push(order)
      most=Math.max(most,running.length)
      await new Promise(done=>setTimeout(done,order.slot==='splash'?6:2))
      running.splice(running.indexOf(order),1)
      const trouble=answer?.(order,++n)
      if(trouble)throw trouble
      return finish(order)
    },
    async outcome(id:string){
      tries.set(id,(tries.get(id)??0)+1)
      const now=outcome?.(sent.get(id),tries.get(id)!)??{state:'failed'}
      if(now instanceof Error)throw now
      return now
    },
    async face(from:string,spot:Face){
      const trouble=face?.()
      if(trouble)throw trouble
      return {id:'face-of-'+from,slot:'portrait',prompt:'',style:'Painted fantasy',created:99,hero:'x',game:'game-1',parent:from,face:spot}
    },
    library:async(id:string,used:string[])=>made.filter(a=>a.game===id||used.includes(a.id)),
    async version(){
      const now=version()
      if(now instanceof Error)throw now
      return now
    },
    async hold(_:string,work:(alone:boolean)=>Promise<void>){
      const mine=!held
      held=true
      try{await work(mine)}finally{if(mine)held=false}
    },
    pause:async(ms:number)=>{pauses.push(ms);await pause?.()},
    store:{getItem:(k:string)=>store.get(k)??null,setItem:(k:string,v:string)=>{store.set(k,v)}},
  } as unknown as Tools
  const stored=()=>JSON.parse(store.get('jotcade-paint-'+first.id)??'{}')
  return {painter:createPainter(first,tools),orders,store,stored,made,pauses,finish,most:()=>most,free:()=>{held=false}}
}
const slots=(orders:Order[],slot:string)=>orders.filter(o=>o.slot===slot) as PaintOrder[]
/** The game once the creator has saved it. */
function saved(start:PaintedGame,painter:{get():Parameters<typeof withPaintings>[0]}):PaintedGame{
  const {artwork,arena}=withPaintings(painter.get(),start)
  return {...start,artwork,config:{...start.config,arena} as PaintedGame['config']}
}
/** The next version of a game, in which something about its heroes is different. */
const changed=(start:PaintedGame,arena:Partial<ArenaSpec>,artwork=start.artwork):PaintedGame=>
  ({...start,version:start.version+1,artwork,config:{...start.config,arena:{...(start.config as {arena:ArenaSpec}).arena,...arena}} as PaintedGame['config']})

test('a roster gets texts first, then one painting that the others follow, and never more than three orders at once',async()=>{
  const start=game(),{painter,orders,most}=studio(start)
  await painter.load()
  expect(unpainted(painter.get(),start).map(h=>h.id)).toEqual(roster)
  // One order for the texts, a painting and icons for each. Texts for a few heroes cost less.
  expect(planFor(painter.get(),start,heroesOf(start))).toMatchObject({coins:28+4*(35+20),usual:12+4*(30+10),orders:9})
  expect(planFor(painter.get(),start,heroesOf(start).slice(0,1))).toMatchObject({coins:19+35+20,usual:9+30+10,orders:3})
  const seen:string[]=[]
  painter.subscribe(()=>{const {phase}=painter.get();if(seen.at(-1)!==phase)seen.push(phase)})
  await painter.paint(heroesOf(start))
  const state=painter.get(),paintings=slots(orders,'splash')
  expect(seen).toEqual(['texts','paint',''])
  expect(orders[0]).toMatchObject({slot:'cast',language:'English',title:'Painted Test'})
  expect(orders.filter(o=>o.slot==='cast')).toHaveLength(1)
  expect(paintings.map(o=>o.hero)).toEqual(roster)
  expect(paintings[0].like).toBeUndefined()
  const style=pictureOf(state,start,'splash','flint')
  expect(paintings.slice(1).map(o=>o.like)).toEqual([style,style,style])
  expect(slots(orders,'skills').map(o=>o.hero).sort()).toEqual([...roster].sort())
  expect(most()).toBe(3)
  expect(state).toMatchObject({phase:'',problem:'',heroes:4,ready:4,coins:20+4*40,orders:9,work:{}})
  expect(unpainted(state,start)).toEqual([])
  // The game gets the pictures, the texts and the place of the face.
  const next=withPaintings(state,start)
  expect(Object.keys(next.artwork)).toHaveLength(12)
  expect(next.artwork[heroSlot('portrait','sable')]).toBe('face-of-'+next.artwork[heroSlot('splash','sable')])
  expect(next.arena.cast!.sable).toEqual({title:'The Sable Keeper',story:'Sable once held a gate alone. Strike from the side.',face:[33,30]})
  expect(validArena(next.arena)).toBe(true)
  // Once the game has them, there is nothing left to take over.
  expect(isChanged(state,start)).toBe(true)
  const after=saved(start,painter)
  painter.meet(after)
  expect(painter.get()).toMatchObject({art:{},ready:0,coins:0})
  expect(isChanged(painter.get(),after)).toBe(false)
  // Another look means everyone again.
  painter.look('anime')
  expect(unpainted(painter.get(),after).map(h=>h.id)).toEqual(roster)
})

test('a painting follows the brushwork of another one only in the same look',async()=>{
  const start=game(),{painter,orders}=studio(start)
  await painter.load()
  await painter.paint(heroesOf(start).slice(0,2))
  painter.look('neon')
  orders.length=0
  await painter.paint(heroesOf(start).slice(2))
  const [first,second]=slots(orders,'splash')
  expect([first.look,first.hero,first.like]).toEqual(['neon','lumen',undefined])
  expect(second.like).toBe(pictureOf(painter.get(),start,'splash','lumen'))
})

test('one refused picture does not stop the others, says why, and can be ordered alone',async()=>{
  const refuse=new Set(['splash flint','skills sable'])
  const start=game(),{painter,orders}=studio(start,{answer:order=>'hero' in order&&refuse.has(order.slot+' '+order.hero)?new PaintError('Describe it in other words.',422):undefined})
  await painter.paint(heroesOf(start))
  const state=painter.get(),problem='Describe it in other words.'
  expect(state).toMatchObject({phase:'',problem:'',ready:2,work:{flint:{problem},sable:{problem}}})
  expect(pictureOf(state,start,'splash','flint')).toBeUndefined()
  expect(pictureOf(state,start,'skills','flint')).toBeTruthy()
  // The next one sets the style instead.
  expect(pictureOf(state,start,'splash','vireo')).toBeTruthy()
  // Only what is missing is offered again, and only that costs something.
  expect(unpainted(state,start).map(h=>h.id)).toEqual(['flint','sable'])
  expect(planFor(state,start,unpainted(state,start))).toMatchObject({coins:35+20,usual:30+10,orders:2,texts:[]})
  refuse.clear()
  orders.length=0
  await painter.paint(unpainted(state,start))
  expect(orders.map(o=>o.slot+' '+(o as PaintOrder).hero).sort()).toEqual(['skills sable','splash flint'])
  expect(unpainted(painter.get(),start)).toEqual([])
  expect(painter.get()).toMatchObject({ready:2,work:{}})
  // Everyone again is a choice of its own.
  expect(planFor(painter.get(),start,heroesOf(start),{all:true})).toMatchObject({coins:4*55,orders:8})
})

test('without coins everything stops, what is finished stays and is not paid for again',async()=>{
  const start=game()
  let paintings=0,rich=false
  const {painter,orders}=studio(start,{answer:order=>order.slot==='splash'&&!rich&&++paintings>1?new PaintError('This needs up to 35 coins and you have 3 coins.',402):undefined})
  await painter.load()
  await painter.paint(heroesOf(start))
  const state=painter.get()
  expect(state).toMatchObject({phase:'',problem:'This needs up to 35 coins and you have 3 coins.',work:{}})
  expect(pictureOf(state,start,'splash','flint')).toBeTruthy()
  // Three were under way when the coins ran out. The icons did not wait for the style.
  expect(orders.length).toBeLessThanOrEqual(10)
  expect(unpainted(state,start).map(h=>h.id)).toEqual(['sable','lumen','vireo'])
  // The texts are there, and so are icons.
  const plan=planFor(state,start,unpainted(state,start))
  expect(plan.texts).toEqual([])
  expect(plan.tasks.every(t=>!pictureOf(state,start,t.slot,t.hero.id))).toBe(true)
  rich=true
  await painter.paint(unpainted(state,start))
  expect(unpainted(painter.get(),start)).toEqual([])
  expect(slots(orders,'skills')).toHaveLength(4)
  expect(orders.filter(o=>o.slot==='cast')).toHaveLength(1)
})

test('coins that the other orders give back can be enough',async()=>{
  const start=game()
  let refused=0
  const {painter,pauses}=studio(start,{answer:order=>order.slot==='splash'&&order.hero!=='flint'&&!refused++?new PaintError('This needs up to 35 coins and you have 30 coins.',402):undefined})
  await painter.paint(heroesOf(start))
  expect(refused).toBeGreaterThan(1)
  expect(painter.get()).toMatchObject({problem:'',ready:4})
  expect(pauses).toEqual([])
})

test('two failures in a row end the run, a busy painter is asked again',async()=>{
  const start=game()
  const broken=studio(start,{answer:order=>order.slot==='cast'?undefined:new PaintError('The painter could not finish. Try again.',502)})
  await broken.painter.paint(heroesOf(start))
  expect(broken.painter.get().problem).toBe('The painter could not finish. Try again.')
  expect(broken.orders.length).toBeLessThanOrEqual(5)
  expect(broken.stored().open).toEqual([])
  let busy=0
  const full=studio(start,{answer:order=>order.slot==='splash'&&busy++<2?new PaintError('Three paintings are already in progress. The next one can start when one of them is ready.',409):undefined})
  await full.painter.paint(heroesOf(start).slice(0,1))
  expect(full.pauses).toEqual([5_000,15_000])
  expect(full.painter.get()).toMatchObject({problem:'',ready:1})
  // A limit for the day does not pass in a minute.
  const over=studio(start,{answer:order=>order.slot==='splash'?new PaintError('Studio reached its AI limit for now. Your coins are safe. Try again later.',429):undefined})
  await over.painter.paint(heroesOf(start))
  expect(over.pauses).toEqual([])
  expect(over.painter.get().problem).toContain('AI limit')
  over.painter.calm()
  expect(over.painter.get().problem).toBe('')
})

test('nothing more is ordered after Stop, or for a hero who left',async()=>{
  const busy=new PaintError('Three paintings are already in progress. The next one can start when one of them is ready.',409)
  const start=game(),one=heroesOf(start).slice(0,1)
  const quiet=studio(start,{answer:order=>order.slot==='splash'?busy:undefined,pause:()=>quiet.painter.stop()})
  await quiet.painter.paint(one)
  expect(slots(quiet.orders,'splash')).toHaveLength(1)
  // That was a choice, so there is nothing to explain.
  expect(quiet.painter.get()).toMatchObject({phase:'',stopping:false,problem:'',work:{}})
  const gone=studio(start,{answer:order=>order.slot==='splash'&&order.hero==='flint'?busy:undefined,pause:()=>gone.painter.meet(game({heroes:['sable','lumen','vireo']}))})
  await gone.painter.paint(heroesOf(start).slice(0,2))
  expect(slots(gone.orders,'splash').map(o=>o.hero)).toEqual(['flint','sable'])
  expect(gone.painter.get()).toMatchObject({problem:'',work:{}})
})

test('an answer that got lost is found again and nothing is paid twice',async()=>{
  const start=game(),lost=new PaintError('The connection was lost. Try again.',0)
  // First the order is still under way, then it is done.
  const box=studio(start,{answer:()=>lost,outcome:(order,tries)=>tries<3?{state:'open'}:{state:'done',...box.finish(order!)}})
  await box.painter.load()
  await box.painter.paint(heroesOf(start).slice(0,2))
  expect(box.orders.map(o=>o.slot).sort()).toEqual(['cast','skills','skills','splash','splash'])
  expect(box.painter.get()).toMatchObject({problem:'',ready:2,coins:20+2*40,work:{}})
  expect(storyOf(box.painter.get(),start,'sable').title).toBe('The Sable Keeper')
  expect(new Set(box.pauses)).toEqual(new Set([10_000]))
  expect(box.stored().open).toEqual([])
  // An error of the network in front of the server says nothing about the order.
  const edge=studio(start,{answer:order=>order.slot==='splash'?new PaintError('Painting is not available at the moment.',524):undefined,outcome:order=>({state:'done',...edge.finish(order!)})})
  await edge.painter.paint(heroesOf(start).slice(0,1))
  expect(edge.painter.get()).toMatchObject({problem:'',ready:1})
  // A browser sent the order twice by itself. The first one counts.
  const twice=studio(start,{answer:order=>order.slot==='splash'?new PaintError('This request has already been submitted.',409):undefined,outcome:order=>({state:'done',...twice.finish(order!)})})
  await twice.painter.paint(heroesOf(start).slice(0,1))
  expect(twice.painter.get()).toMatchObject({problem:'',ready:1,work:{}})
  expect(slots(twice.orders,'splash')).toHaveLength(1)
  // The page can ask before its order is there.
  const early=studio(start,{answer:order=>order.slot==='splash'?lost:undefined,outcome:(order,tries)=>tries<2?{state:'unknown'}:{state:'done',...early.finish(order!)}})
  await early.painter.paint(heroesOf(start).slice(0,1))
  expect(early.painter.get()).toMatchObject({problem:'',ready:1,work:{}})
  // It did not work out, or it never arrived.
  for(const state of ['failed','unknown'] as const){
    const {painter}=studio(start,{answer:order=>order.slot==='splash'?lost:undefined,outcome:()=>({state})})
    await painter.paint(heroesOf(start).slice(0,1))
    expect(painter.get().work.flint.problem).toContain('Nothing was charged')
  }
  // The icons never arrived, but the painting can still be finished and paid.
  const half=studio(start,{answer:order=>order.slot==='cast'?undefined:lost,outcome:order=>order?.slot==='skills'?{state:'unknown'}:lost}),said=new Set<string>()
  half.painter.subscribe(()=>{const {problem,work}=half.painter.get();for(const text of [problem,work.flint?.problem])if(text)said.add(text)})
  await half.painter.paint(heroesOf(start).slice(0,1))
  expect([...said]).toEqual(['The connection was lost. What is finished by now appears here the next time you paint or open this page.'])
  // Nobody can tell. The order is remembered for the next visit.
  const dark=studio(start,{answer:order=>order.slot==='splash'?lost:undefined,outcome:()=>lost})
  await dark.painter.paint(heroesOf(start).slice(0,1))
  expect(dark.painter.get().work.flint.problem).toContain('the next time you paint or open this page')
  expect(dark.stored().open).toMatchObject([{slot:'splash',heroes:['flint']}])
})

test('a closed page goes on with what was on its way',async()=>{
  const start=game(),before=studio(start)
  await before.painter.paint(heroesOf(start).slice(0,2))
  const kept=before.stored(),{[heroSlot('splash','sable')]:painting,[heroSlot('portrait','sable')]:_,...art}=kept.art
  expect(kept.open).toEqual([])
  const open=[{id:'one',slot:'splash',heroes:['sable']},{id:'two',slot:'skills',heroes:['lumen']},{id:'three',slot:'splash',heroes:['gone']}]
  const asset=before.made.find(a=>a.id===painting)!
  const late={kept:JSON.stringify({...kept,art,open}),library:before.made,outcome:(_:unknown,tries:number):Outcome=>after.painter.get().work.sable?.doing&&tries>1?{state:'done',asset,coins:30}:{state:after.painter.get().work.sable?.doing?'open':'failed'}}
  const after=studio(start,late)
  expect(after.painter.expects()).toBe(true)
  expect(storyOf(after.painter.get(),start,'sable').title).toBe('The Sable Keeper')
  const seen:string[]=[]
  after.painter.subscribe(()=>{const {phase,heroes}=after.painter.get();if(seen.at(-1)!==phase+heroes)seen.push(phase+heroes)})
  await after.painter.load()
  expect(seen).toEqual(['0','paint2','2'])
  expect(pictureOf(after.painter.get(),start,'splash','sable')).toBe(painting)
  expect(after.painter.get().art[heroSlot('portrait','sable')]).toBeTruthy()
  expect(after.orders).toEqual([])
  // Only the order for somebody who is not in the game stays.
  expect(after.stored().open).toMatchObject([{id:'three'}])
  expect(after.painter.expects()).toBe(false)
  // Another tab that paints this game takes them itself, and its list stays as it is.
  const second=studio(start,{...late,alone:false}),list=second.store.get('jotcade-paint-game-1')
  await second.painter.load()
  expect(pictureOf(second.painter.get(),start,'splash','sable')).toBeUndefined()
  expect(second.store.get('jotcade-paint-game-1')).toBe(list)
  // What that tab finishes shows here too.
  second.store.set('jotcade-paint-game-1',JSON.stringify({...kept,open:[]}))
  second.painter.sync()
  expect(pictureOf(second.painter.get(),start,'splash','sable')).toBe(painting)
  // As long as another tab paints, this one orders nothing and leaves the list alone.
  const third=studio(start,{kept:list,alone:false})
  await third.painter.paint(heroesOf(start).slice(3))
  expect(third.orders).toEqual([])
  expect(third.painter.get()).toMatchObject({phase:'',problem:'This game is being painted in another tab.',work:{}})
  expect(third.store.get('jotcade-paint-game-1')).toBe(list)
  // Nonsense in the browser storage is ignored.
  for(const odd of ['{','[]','{"look":"x","art":{"a":1},"cast":[],"notes":{"flint":{"about":1}},"open":3}','{"open":[1,{"id":"x","slot":"cast","heroes":["flint"]},{"id":"y","slot":"other","heroes":[]}]}']){
    const {painter}=studio(start,{kept:odd})
    expect(painter.get()).toMatchObject({look:'painted',wish:'',art:{},cast:{},notes:{}})
    expect(painter.expects()).toBe(false)
  }
})

test('texts that were on their way when the page closed are used, and what failed says so',async()=>{
  const start=game(),first=studio(start,{answer:()=>new PaintError('The connection was lost. Try again.',0),outcome:()=>new PaintError('Signed out.',401)})
  await first.painter.paint(heroesOf(start).slice(0,2))
  expect(first.stored().open).toMatchObject([{slot:'cast',heroes:['flint','sable']}])
  const cast=heroesOf(start).slice(0,2).map(cardFor)
  const next=studio(start,{kept:first.store.get('jotcade-paint-game-1'),outcome:()=>({state:'done',cast,coins:20})})
  await next.painter.load()
  expect(storyOf(next.painter.get(),start,'sable').title).toBe('The Sable Keeper')
  expect(next.painter.get()).toMatchObject({phase:'',coins:20,work:{}})
  // They are paid, so painting goes on without new ones.
  expect(planFor(next.painter.get(),start,heroesOf(start).slice(0,2)).texts).toEqual([])
  const failed=studio(start,{kept:JSON.stringify({open:[{id:'one',slot:'splash',heroes:['sable']}]})})
  await failed.painter.load()
  expect(failed.painter.get()).toMatchObject({phase:'',ready:0,work:{sable:{problem:'An earlier order for this hero was not finished. Nothing was charged.'}}})
})

test('a press after Stop first looks for the orders that nobody heard the end of',async()=>{
  const start=game(),[flint]=heroesOf(start),lost=new PaintError('The connection was lost. Try again.',0)
  // The connection drops, and the creator presses Stop while the page still looks for the answer.
  let online=false
  const answers:{now:(order:Order|undefined)=>Outcome|Error}={now:()=>lost}
  const box=studio(start,{answer:order=>order.slot==='splash'&&!online?lost:undefined,outcome:order=>answers.now(order),pause:()=>{if(!online)box.painter.stop()}})
  await box.painter.load()
  await box.painter.paint([flint])
  expect(box.stored().open).toMatchObject([{slot:'splash',heroes:['flint']}])
  // As long as nobody can tell, a new order could be paid twice.
  online=true
  box.orders.length=0
  await box.painter.paint([flint])
  expect(box.orders).toEqual([])
  expect(box.painter.get()).toMatchObject({phase:'',work:{},problem:'The earlier paintings could not be checked. Nothing new was ordered. Check your connection and try again.'})
  answers.now=()=>new PaintError('Sign in again.',401)
  await box.painter.paint([flint])
  expect(box.orders).toEqual([])
  expect(box.painter.get().problem).toBe('Sign in again.')
  expect(box.stored().open).toHaveLength(1)
  // It was finished after all. Nothing is left to order, and the next press orders what is missing only.
  answers.now=order=>({state:'done',...box.finish(order!)})
  await box.painter.paint(heroesOf(start).slice(0,2))
  expect(box.orders.map(o=>o.slot+' '+('hero' in o?o.hero:''))).toEqual(expect.arrayContaining(['splash sable','skills sable']))
  expect(slots(box.orders,'splash').map(o=>o.hero)).toEqual(['sable'])
  expect(box.painter.get()).toMatchObject({problem:'',work:{}})
  expect(unpainted(box.painter.get(),start).map(h=>h.id)).toEqual(['lumen','vireo'])
  expect(box.stored().open).toEqual([])
})

test('a picture that comes late is looked at before the same hero costs anything again',async()=>{
  const start=game(),[flint]=heroesOf(start),first=studio(start)
  await first.painter.load()
  await first.painter.paint([flint])
  const open=[{id:'late',slot:'splash',heroes:['flint']}],old=pictureOf(first.painter.get(),start,'splash','flint')!
  const late:HeroAsset={...first.made.find(a=>a.id===old)!,id:'splash-late'},kept=()=>JSON.stringify({...first.stored(),open})
  for(const press of ['again','change','own'] as const){
    let here=false
    const box=studio(start,{kept:kept(),library:first.made,outcome:()=>here?{state:'done',asset:late,coins:30}:new PaintError('The connection was lost. Try again.',0)})
    await box.painter.load()
    expect(box.painter.get().problem).toContain('could not be checked')
    here=true
    if(press==='own')box.painter.wish('an old blind man','flint')
    await (press==='own'?box.painter.paint([flint]):box.painter.again(flint,'splash',press==='change'?'a red cloak':''))
    expect(box.orders).toEqual([])
    expect(pictureOf(box.painter.get(),start,'splash','flint')).toBe('splash-late')
    expect(box.painter.get()).toMatchObject({phase:'',problem:'An earlier picture arrived first, so nothing new was ordered.',work:{}})
    // Now they have seen it.
    await box.painter.again(flint,'splash','a red cloak')
    expect(box.orders).toMatchObject([{slot:'splash',base:'splash-late'}])
  }
})

test('a second tab leaves the orders of the first one alone and takes them over once it is gone',async()=>{
  const start=game(),asset:HeroAsset={id:'splash-x',slot:'splash',prompt:'A hero.',style:'Painted fantasy',created:5,hero:'flint',game:'game-1',face:[40,30,30]}
  const tab=studio(start,{kept:JSON.stringify({open:[{id:'one',slot:'splash',heroes:['flint']}]}),alone:false,outcome:()=>({state:'done',asset,coins:30})})
  await tab.painter.load()
  tab.painter.text('sable',{title:'Mine'})
  expect(tab.stored().open).toHaveLength(1)
  expect(pictureOf(tab.painter.get(),start,'splash','flint')).toBeUndefined()
  tab.free()
  await tab.painter.load()
  expect(pictureOf(tab.painter.get(),start,'splash','flint')).toBe('splash-x')
  expect(storyOf(tab.painter.get(),start,'flint').face).toEqual([40,30])
  expect(tab.stored()).toMatchObject({open:[],cast:{sable:{title:'Mine'}}})
})

test('words, pictures and a look from another tab stay while this one paints',async()=>{
  const start=game(),list='jotcade-paint-game-1',old:HeroAsset={id:'splash-old',slot:'splash',prompt:'A hero.',style:'Painted fantasy',created:5,hero:'vireo',game:'game-1',face:[40,30,30]}
  const other=(change:object)=>box.store.set(list,JSON.stringify({...box.stored(),...change}))
  const box=studio(start,{library:[old],answer:(order,n)=>{
    // The creator writes a title before the texts arrive, and chooses an earlier painting and another look later.
    if(n===1)other({cast:{sable:{title:'My own title'}}})
    if(n===3)other({art:{...box.stored().art,[heroSlot('splash','vireo')]:old.id},cast:{...box.stored().cast,flint:{...box.stored().cast.flint,story:'My own story.'}},look:'anime',wish:'robots',wishes:{...box.stored().wishes,vireo:'a girl with a fox mask'}})
    return undefined
  }})
  await box.painter.load()
  box.painter.wish('an old blind man','flint')
  await box.painter.paint(heroesOf(start).slice(0,3))
  const state=box.painter.get()
  // What was said about Flint is used up. What the other tab said meanwhile is not.
  expect(state.wishes).toEqual({flint:'',vireo:'a girl with a fox mask'})
  expect(box.stored().wishes).toEqual(state.wishes)
  expect(storyOf(state,start,'sable')).toMatchObject({title:'My own title',story:'Sable once held a gate alone. Strike from the side.'})
  expect(storyOf(state,start,'flint')).toMatchObject({title:'The Flint Keeper',story:'My own story.',face:[33,30]})
  expect(pictureOf(state,start,'splash','vireo')).toBe(old.id)
  // What is being painted stays one set. The other look counts from now on.
  expect(new Set(slots(box.orders,'splash').map(o=>o.look))).toEqual(new Set(['painted']))
  expect(state).toMatchObject({problem:'',ready:3,look:'anime',wish:'robots'})
  expect(box.stored()).toMatchObject({look:'anime',wish:'robots',open:[],cast:{sable:{title:'My own title'}}})
  for(const hero of ['flint','sable','lumen'])expect(box.stored().art[heroSlot('splash',hero)]).toBe(pictureOf(state,start,'splash',hero))
  // A browser without room for a new list still has the old one. Nothing of this visit is lost.
  const before=JSON.stringify({wish:'',art:{},cast:{},notes:{},open:[]}),full=studio(start,{kept:before})
  full.store.set=()=>{throw Error('QuotaExceededError')}
  await full.painter.paint(heroesOf(start).slice(0,2))
  full.painter.text('flint',{title:'Mine'})
  expect(full.store.get(list)).toBe(before)
  expect(unpainted(full.painter.get(),start).map(h=>h.id)).toEqual(['lumen','vireo'])
  expect(storyOf(full.painter.get(),start,'flint').title).toBe('Mine')
})

test('an old page of a game that was saved somewhere else orders nothing',async()=>{
  const start=game(),one=heroesOf(start).slice(0,1),old=studio(start,{version:()=>2})
  await old.painter.load()
  await old.painter.paint(one)
  expect(old.orders).toEqual([])
  expect(old.pauses).toEqual([3_000])
  expect(old.painter.get()).toMatchObject({phase:'',work:{},problem:'A newer version of this game was saved. Reload the page to go on.'})
  // Once the page has it, the words are gone and the same press works. Another old version would not help.
  old.painter.meet({...start})
  expect(old.painter.get().problem).not.toBe('')
  old.painter.meet({...start,version:2})
  expect(old.painter.get().problem).toBe('')
  await old.painter.paint(one)
  expect(old.painter.get()).toMatchObject({problem:'',ready:1})
  // This page is the one that saves. Then it has the new version in a moment.
  const saving=studio(start,{version:()=>2,pause:()=>saving.painter.meet({...start,version:2})})
  await saving.painter.paint(one)
  expect(saving.painter.get()).toMatchObject({problem:'',ready:1})
  // Nobody can tell, so nothing is ordered.
  const dark=studio(start,{version:()=>Error('Connection lost. Check your connection and try again.')})
  await dark.painter.paint(one)
  expect(dark.orders).toEqual([])
  expect(dark.painter.get()).toMatchObject({phase:'',problem:'Connection lost. Check your connection and try again.'})
  // Another tab saved the pictures that are ordered here. They are in the new version, so nothing is left to do.
  const first=studio(start)
  await first.painter.paint(one)
  const next={...saved(start,first.painter),version:2},both=studio(start,{version:()=>2,library:first.made,pause:()=>both.painter.meet(next)})
  await both.painter.load()
  await both.painter.paint(one)
  expect(both.orders).toEqual([])
  expect(both.painter.get()).toMatchObject({phase:'',problem:'',work:{}})
})

test('an old page leaves what arrives to the newer version, and takes it over once it has that',async()=>{
  const start=game(),two=heroesOf(start).slice(0,2),list='jotcade-paint-game-1',{arena}=start.config as {arena:ArenaSpec}
  // Another tab saved a title, ordered texts and was closed.
  const newer={...start,version:2,config:{...start.config,arena:{...arena,cast:{flint:{title:'My own title',face:[62,40]}}}} as PaintedGame['config']}
  const other=studio(newer,{answer:()=>new PaintError('The connection was lost. Try again.',0),outcome:()=>new PaintError('Signed out.',401)})
  await other.painter.paint(two)
  const late={kept:other.store.get(list),outcome:():Outcome=>({state:'done',cast:two.map(cardFor),coins:20})}
  const old=studio(start,{...late,version:()=>2})
  for(const look of [()=>old.painter.load(),()=>old.painter.paint(two)]){
    await look()
    expect(old.painter.get()).toMatchObject({phase:'',cast:{},notes:{},work:{},problem:'A newer version of this game was saved. Reload the page to go on.'})
    expect(old.stored().open).toHaveLength(1)
  }
  old.painter.meet(newer)
  await new Promise(done=>setTimeout(done,20))
  expect(storyOf(old.painter.get(),newer,'flint')).toEqual({title:'My own title',story:'Flint once held a gate alone. Strike from the side.',face:[62,40]})
  expect(old.painter.get()).toMatchObject({phase:'',problem:''})
  expect(old.stored().open).toEqual([])
  expect(old.orders).toEqual([])
  // A lost connection says nothing about the version. What was paid for still arrives.
  const dark=studio(newer,{...late,version:()=>Error('Connection lost. Check your connection and try again.')})
  await dark.painter.load()
  expect(dark.painter.get()).toMatchObject({phase:'',problem:''})
  expect(storyOf(dark.painter.get(),newer,'sable').title).toBe('The Sable Keeper')
  // Words that are typed on an old page change only their own part of the story.
  const typing=studio(game({cast:{flint:{title:'An older title',face:[33,30]}}}))
  typing.painter.text('flint',{story:'My own story.'})
  expect(storyOf(studio(newer,{kept:typing.store.get(list)}).painter.get(),newer,'flint')).toEqual({title:'My own title',story:'My own story.',face:[62,40]})
})

test('a press while this page still collects waits for it, and is not taken for another tab',async()=>{
  const start=game(),[flint,sable,lumen]=heroesOf(start),asset:HeroAsset={id:'splash-x',slot:'splash',prompt:'A hero.',style:'Painted fantasy',created:5,hero:'flint',game:'game-1',face:[40,30,30]}
  const box=studio(start,{kept:JSON.stringify({open:[{id:'one',slot:'splash',heroes:['flint']}]}),outcome:(_,tries)=>tries<2?{state:'open'}:{state:'done',asset,coins:30}})
  const visit=box.painter.load()
  await box.painter.paint([flint,sable])
  await visit
  expect(box.painter.get()).toMatchObject({problem:'',work:{}})
  expect(slots(box.orders,'splash').map(o=>o.hero)).toEqual(['sable'])
  // The same while a small picture is made that was missing.
  let press:Promise<void>|undefined
  const mending=studio(start,{kept:JSON.stringify({art:{'splash-flint':'splash-x','portrait-flint':null}}),library:[asset],face:()=>{press??=mending.painter.paint([lumen]);return undefined}})
  await mending.painter.load()
  await press
  expect(mending.painter.get()).toMatchObject({phase:'',problem:'',ready:1,work:{}})
  expect(pictureOf(mending.painter.get(),start,'portrait','flint')).toBe('face-of-splash-x')
  expect(slots(mending.orders,'splash').map(o=>o.hero)).toEqual(['lumen'])
  // Between the two, nobody can press once more. Stop ends both.
  for(const stop of [false,true]){
    let press:Promise<void>|undefined
    const phases:string[]=[],early=studio(start,{kept:JSON.stringify({open:[{id:'one',slot:'splash',heroes:['flint']}]}),version:()=>{press??=early.painter.paint([sable]);return 1},
      outcome:()=>{if(stop)early.painter.stop();return {state:'done',asset,coins:30}}})
    early.painter.subscribe(()=>{const {phase}=early.painter.get();if(phases.at(-1)!==phase)phases.push(phase)})
    await early.painter.load()
    await press
    expect(phases.slice(1,-1)).not.toContain('')
    expect(phases.at(-1)).toBe('')
    expect(pictureOf(early.painter.get(),start,'splash','flint')).toBe('splash-x')
    expect(slots(early.orders,'splash').map(o=>o.hero)).toEqual(stop?[]:['sable'])
    expect(early.painter.get()).toMatchObject({stopping:false,problem:'',work:{}})
  }
})

test('a hero who left keeps what was ordered, for the day that he is back',async()=>{
  const start=game(),without=game({heroes:['sable','lumen','vireo']}),asset:HeroAsset={id:'splash-x',slot:'splash',prompt:'A hero.',style:'Painted fantasy',created:5,hero:'flint',game:'game-1',face:[40,30,30]}
  const box=studio(without,{kept:JSON.stringify({open:[{id:'one',slot:'splash',heroes:['flint']}]}),outcome:()=>({state:'done',asset,coins:30})})
  expect(box.painter.expects()).toBe(false)
  await box.painter.load()
  await box.painter.paint(heroesOf(without).slice(0,1))
  expect(box.stored().open).toHaveLength(1)
  box.painter.meet(start)
  expect(box.painter.expects()).toBe(true)
  await box.painter.load()
  expect(pictureOf(box.painter.get(),start,'splash','flint')).toBe('splash-x')
  expect(box.stored().open).toEqual([])
  // He leaves while his title and story are being written. They are paid, and wait for him.
  const early=studio(start,{answer:order=>{if(order.slot==='cast')early.painter.meet(without);return undefined}})
  await early.painter.paint(heroesOf(start).slice(0,2))
  expect(slots(early.orders,'splash').map(o=>o.hero)).toEqual(['sable'])
  expect(withPaintings(early.painter.get(),without).arena.cast).not.toHaveProperty('flint')
  early.painter.meet(start)
  expect(storyOf(early.painter.get(),start,'flint').title).toBe('The Flint Keeper')
  expect(planFor(early.painter.get(),start,heroesOf(start).slice(0,1)).texts).toEqual([])
})

test('a hero who is back has the words that the creator saved for him',async()=>{
  const without=game({heroes:['sable','lumen','vireo']}),own={title:'My own title',story:'My own story.'}
  for(const [cast,typed,after] of [
    // The painter wrote a title and a story while he was away.
    [{flint:own},undefined,own],
    [{flint:{title:own.title}},undefined,{title:own.title,story:'Flint once held a gate alone. Strike from the side.'}],
    // What was typed and never saved is newer.
    [{flint:own},{title:'Typed since'},{title:'Typed since',story:own.story}],
  ] as const){
    const start=game({cast}),box=studio(start,{answer:order=>{
      if(order.slot!=='cast')return
      if(typed)box.painter.text('flint',typed)
      box.painter.meet({...without,version:2})
      return undefined
    }})
    await box.painter.paint(heroesOf(start).slice(0,2))
    const back={...start,version:3}
    box.painter.meet(back)
    expect(withPaintings(box.painter.get(),back).arena.cast!.flint).toEqual(after)
  }
  // Someone who was only taken out and put back changes nothing.
  const start=game(),box=studio(start)
  await box.painter.paint(heroesOf(start).slice(0,1))
  const painted={...saved(start,box.painter),version:2},arena=(painted.config as {arena:ArenaSpec}).arena
  box.painter.meet(painted)
  box.painter.meet({...without,version:3})
  box.painter.meet({...painted,version:4,config:{...painted.config,arena:{...arena,cast:undefined}} as PaintedGame['config']})
  expect(box.painter.get().cast).toEqual({})
})

test('Stop ends a long pause at once',async()=>{
  const start=game(),box=studio(start,{answer:order=>order.slot==='splash'?new PaintError('The painter is busy. Try again in a minute.',429):undefined,
    pause:()=>{setTimeout(box.painter.stop);return new Promise<void>(()=>{})}})
  await box.painter.paint(heroesOf(start).slice(0,1))
  expect(box.painter.get()).toMatchObject({phase:'',stopping:false,problem:'',work:{}})
  expect(slots(box.orders,'splash')).toHaveLength(1)
})

test('a changed picture keeps its look, whatever is chosen for the others by now',async()=>{
  const start=game(),[flint]=heroesOf(start),{painter,orders}=studio(start)
  await painter.load()
  await painter.paint([flint])
  painter.look('anime')
  orders.length=0
  await painter.again(flint,'splash','a red cloak')
  expect(orders).toMatchObject([{slot:'splash',look:'painted',wish:'a red cloak'}])
  // The main button still offers the hero in the new look.
  expect(planFor(painter.get(),start,[flint]).tasks.map(t=>t.slot)).toEqual(['splash','skills'])
  orders.length=0
  await painter.paint([flint])
  expect(slots(orders,'splash')).toMatchObject([{look:'anime'}])
})

test('a small picture that is missing is made at the next visit',async()=>{
  const start=game(),[flint]=heroesOf(start),tile=heroSlot('portrait','flint')
  // The page closes while the face is being cut out.
  let closed=''
  const first=studio(start,{face:()=>{closed=first.store.get('jotcade-paint-game-1')!;return undefined}})
  await first.painter.load()
  await first.painter.paint([flint])
  const splash=first.made.find(a=>a.slot==='splash')!
  expect(JSON.parse(closed).art[tile]).toBeUndefined()
  const next=studio(start,{kept:closed,library:first.made,outcome:()=>({state:'done',asset:splash,coins:30})})
  expect(next.painter.expects()).toBe(true)
  await next.painter.load()
  expect(next.painter.get().art[tile]).toBe('face-of-'+splash.id)
  expect(next.orders).toEqual([])
  // It did not work the first time.
  const broken=studio(start,{face:()=>Error('decode')})
  await broken.painter.load()
  await broken.painter.paint([flint])
  expect(broken.painter.get().art[tile]).toBeNull()
  const healed=studio(start,{kept:broken.store.get('jotcade-paint-game-1'),library:broken.made})
  expect(healed.painter.expects()).toBe(true)
  await healed.painter.load()
  expect(healed.painter.get().art[tile]).toContain('face-of-')
  expect(healed.painter.get().work).toEqual({})
  expect(healed.painter.expects()).toBe(false)
  // Who went back to the figure has no painting to cut from.
  healed.painter.clear('flint')
  expect(healed.painter.expects()).toBe(false)
  // The creator saved the painting without it. The next visit still makes it.
  const without=saved(start,broken.painter)
  expect(without.artwork![tile]).toBeUndefined()
  broken.painter.meet(without)
  expect(isChanged(broken.painter.get(),without)).toBe(false)
  const later=studio(without,{kept:broken.store.get('jotcade-paint-game-1'),library:broken.made})
  expect(later.painter.expects()).toBe(true)
  await later.painter.load()
  expect(withPaintings(later.painter.get(),without).artwork[tile]).toContain('face-of-')
  // A small picture that the creator chose meanwhile stays.
  const own={...without,version:3,artwork:{...without.artwork,[tile]:'mine'}}
  broken.painter.meet(own)
  expect(broken.painter.expects()).toBe(false)
  expect(isChanged(broken.painter.get(),own)).toBe(false)
  // One that cannot be made for a new painting does not leave the face of the old one behind.
  await broken.painter.again(flint,'splash')
  const other=withPaintings(broken.painter.get(),own)
  expect(other.artwork[tile]).toBeUndefined()
  broken.painter.meet({...own,version:4})
  expect(withPaintings(broken.painter.get(),own)).toEqual(other)
})

test('what was saved on another computer stays as it is',async()=>{
  const start=game(),[flint]=heroesOf(start),tile=heroSlot('portrait','flint'),list='jotcade-paint-game-1'
  // The small picture does not work in this browser, and the painting is saved without it.
  const here=studio(start,{face:()=>Error('decode')})
  await here.painter.load()
  await here.painter.paint([flint])
  const second={...saved(start,here.painter),version:2}
  here.painter.meet(second)
  expect(here.stored().art).toEqual({[tile]:null})
  // On the other computer the creator taps the face, or takes a picture of their own.
  const arena=(second.config as {arena:ArenaSpec}).arena
  const third={...second,version:3,artwork:{...second.artwork,[tile]:'mine'},config:{...second.config,arena:{...arena,cast:{flint:{...arena.cast!.flint,face:[62,40]}}}} as PaintedGame['config']}
  const again=studio(third,{kept:here.store.get(list),library:here.made})
  expect(again.painter.expects()).toBe(false)
  await again.painter.load()
  expect(isChanged(again.painter.get(),third)).toBe(false)
  expect(again.stored()).toMatchObject({art:{},cast:{}})
  // What this browser has and the game does not still counts.
  again.painter.text('flint',{title:'Mine'})
  const fourth=studio({...third,version:4},{kept:again.store.get(list),library:here.made})
  expect(storyOf(fourth.painter.get(),third,'flint')).toMatchObject({title:'Mine',face:[62,40]})
})

test('the place that the creator tapped counts for the next try too',async()=>{
  const start=game(),[flint]=heroesOf(start),tile=heroSlot('portrait','flint')
  let broken=true
  const box=studio(start,{face:()=>broken?Error('decode'):undefined})
  await box.painter.load()
  await box.painter.paint([flint])
  await box.painter.face('flint',[62,40,34])
  const without={...saved(start,box.painter),version:2}
  expect(without.artwork![tile]).toBeUndefined()
  box.painter.meet(without)
  broken=false
  const next=studio(without,{kept:box.store.get('jotcade-paint-game-1'),library:box.made})
  for(const {painter} of [box,next]){
    await painter.load()
    expect(storyOf(painter.get(),without,'flint').face).toEqual([62,40])
    expect(painter.get().library.find(a=>a.id===painter.get().art[tile])?.face).toEqual([62,40,34])
  }
})

test('a tap on the place that is in the game already changes only the small picture',async()=>{
  const start=game(),{painter,made}=studio(start)
  await painter.load()
  await painter.paint([heroesOf(start)[0]])
  const first=saved(start,painter),story=(first.config as {arena:ArenaSpec}).arena.cast!.flint
  painter.meet(first)
  expect(painter.get().cast).toEqual({})
  const [x,y,height]=made.find(a=>a.slot==='splash')!.face!
  await painter.face('flint',[x,y,height])
  expect(painter.get().cast).toEqual({})
  // Another computer chose another place meanwhile, and that one counts.
  const next=changed(first,{cast:{flint:{...story,face:[60,20]}}})
  painter.meet(next)
  expect(storyOf(painter.get(),next,'flint').face).toEqual([60,20])
})

test('a press in the moment when another tab changes the picture says so and orders nothing',async()=>{
  const start=game(),[flint]=heroesOf(start),box=studio(start)
  await box.painter.load()
  box.store.set('jotcade-paint-game-1',JSON.stringify({art:{'splash-flint':'from-another-tab'}}))
  await box.painter.again(flint,'splash')
  expect(box.orders).toEqual([])
  expect(box.painter.get()).toMatchObject({phase:'',work:{},problem:'An earlier picture arrived first, so nothing new was ordered.'})
  expect(pictureOf(box.painter.get(),start,'splash','flint')).toBe('from-another-tab')
})

test('an earlier painting comes back with the place of its face and with its icons',async()=>{
  const start=game(),[flint]=heroesOf(start),{painter,orders}=studio(start)
  await painter.load()
  await painter.paint([flint])
  const first=pictureOf(painter.get(),start,'splash','flint'),icons=pictureOf(painter.get(),start,'skills','flint')
  await painter.face('flint',[70,45,34])
  await painter.again(flint,'splash')
  expect(storyOf(painter.get(),start,'flint').face).toEqual([33,30])
  const asset=()=>painter.get().library.find(a=>a.id===first)!
  await painter.choose(asset(),'flint')
  expect(storyOf(painter.get(),start,'flint').face).toEqual([70,45])
  // The same after a look at the figure.
  painter.clear('flint')
  expect(pictureOf(painter.get(),start,'skills','flint')).toBeUndefined()
  orders.length=0
  await painter.choose(asset(),'flint')
  expect(pictureOf(painter.get(),start,'skills','flint')).toBe(icons)
  expect(storyOf(painter.get(),start,'flint').face).toEqual([70,45])
  expect(unpainted(painter.get(),start).map(h=>h.id)).not.toContain('flint')
  expect(orders).toEqual([])
})

test('the look of the paintings in the game is the look for more of them, until the creator chooses',async()=>{
  const art=(hero:string,style:string,created:number):HeroAsset[]=>(['splash','skills'] as const).map(slot=>({id:slot+hero+style,slot,prompt:slot==='splash'?'A hero.':'a · b · c · d',style,created,hero,game:'game-1'}))
  const library=[...art('sable','Anime',9),...art('flint','Comic book',5)]
  const start=game({heroes:['flint']},{[heroSlot('splash','flint')]:'splashflintComic book',[heroSlot('skills','flint')]:'skillsflintComic book'})
  const box=studio(start,{library})
  await box.painter.load()
  expect(box.painter.get().look).toBe('comic')
  expect(unpainted(box.painter.get(),start)).toEqual([])
  // Looking changes nothing in the list that another tab may be using.
  expect(box.store.size).toBe(0)
  box.painter.text('flint',{title:'Mine'})
  expect(box.stored().look).toBeUndefined()
  box.painter.look('dark')
  const again=studio(start,{library,kept:box.store.get('jotcade-paint-game-1')})
  await again.painter.load()
  expect(again.painter.get().look).toBe('dark')
})

test('a face that cannot be cut out leaves the old one and says so',async()=>{
  const start=game(),one=heroesOf(start).slice(0,1),tile=heroSlot('portrait','flint')
  let broken=true
  const {painter}=studio(start,{face:()=>broken?Error('decode'):undefined})
  await painter.load()
  await painter.paint(one)
  // The painting is there and paid. Only the small picture is missing.
  expect(painter.get()).toMatchObject({ready:1,work:{flint:{problem:'The small picture could not be made. Tap the face in the painting to try again.'}}})
  expect(pictureOf(painter.get(),start,'splash','flint')).toBeTruthy()
  expect(painter.get().art[tile]).toBeNull()
  broken=false
  await painter.face('flint',[40,30,34])
  const cut=painter.get().art[tile]
  expect(cut).toBeTruthy()
  expect(painter.get().work).toEqual({})
  broken=true
  await painter.face('flint',[70,60,34])
  expect(painter.get().art[tile]).toBe(cut)
  expect(storyOf(painter.get(),start,'flint').face).toEqual([40,30])
  expect(painter.get().work.flint.problem).toContain('small picture')
  // Choosing a painting settles it.
  await painter.choose(painter.get().library.find(a=>a.slot==='splash')!,'flint')
  expect(painter.get().work).toEqual({})
})

test('a change starts from the painting and needs no new texts, own words stay',async()=>{
  const start=game(),{painter,orders}=studio(start)
  await painter.paint(heroesOf(start).slice(0,2))
  painter.text('flint',{story:'My own story.'})
  const old=pictureOf(painter.get(),start,'splash','flint')
  orders.length=0
  await painter.again(heroesOf(start)[0],'splash','a red cloak')
  expect(orders).toHaveLength(1)
  expect(orders[0]).toMatchObject({slot:'splash',base:old,wish:'a red cloak'})
  expect((orders[0] as PaintOrder).like).toBeUndefined()
  expect(pictureOf(painter.get(),start,'splash','flint')).not.toBe(old)
  // A new version follows a painting of somebody else.
  orders.length=0
  await painter.again(heroesOf(start)[0],'splash')
  expect((orders[0] as PaintOrder).like).toBe(pictureOf(painter.get(),start,'splash','sable'))
  // A hero that changed gets new notes. The words of the creator are not touched.
  const flint={...heroesOf(start)[0],design:{armor:'robes',weapon:'staff',accent:'#ffffff',cape:true,scale:1}} as Hero,next=changed(start,{customHeroes:[flint]})
  painter.meet(next)
  expect(planFor(painter.get(),next,[flint],{slots:['splash']})).toMatchObject({coins:19+35,orders:2})
  orders.length=0
  await painter.again(flint,'splash')
  expect(orders.map(o=>o.slot)).toEqual(['cast','splash'])
  expect(storyOf(painter.get(),next,'flint')).toMatchObject({title:'The Flint Keeper',story:'My own story.'})
  // The others are described, so the new one can look different.
  expect((orders[0] as CastOrder).others).toEqual(['A grown hero called Sable in heavy clothes, looking calm.'])
})

test('what was said about each hero goes to the writer with one press, next to the wish for all',async()=>{
  const start=game(),{painter,orders}=studio(start),[flint,sable,lumen]=heroesOf(start)
  await painter.load()
  painter.wish('all wear antlers')
  await painter.paint([flint])
  expect(orders[0]).toMatchObject({slot:'cast',wish:'all wear antlers'})
  expect((orders[0] as CastOrder).heroes[0]).not.toHaveProperty('wish')
  painter.clear('flint')
  orders.length=0
  // The notes would fit, but they know nothing about what is said about him now.
  expect(planFor(painter.get(),start,[flint])).toMatchObject({coins:55,texts:[]})
  painter.wish('an old blind man','flint')
  painter.wish(' a girl with a fox mask ','sable')
  painter.wish('  ','lumen')
  expect(planFor(painter.get(),start,[flint])).toMatchObject({coins:19+55,orders:3})
  await painter.paint([flint,sable,lumen])
  expect(orders.filter(o=>o.slot==='cast')).toMatchObject([{wish:'all wear antlers',heroes:[{id:'flint',wish:'an old blind man'},{id:'sable',wish:'a girl with a fox mask'},{id:'lumen'}]}])
  expect((orders[0] as CastOrder).heroes[2]).not.toHaveProperty('wish')
  // The painter reads it in the notes.
  expect(slots(orders,'splash').map(o=>[o.hero,o.wish])).toEqual([['flint',undefined],['sable',undefined],['lumen',undefined]])
  expect(painter.get().wishes).toMatchObject({flint:'',sable:''})
  expect(planFor(painter.get(),start,[flint],{slots:['splash']})).toMatchObject({coins:35,texts:[]})
  // A change that is written for a painted hero waits, while the button paints the others.
  painter.wish('a red cloak','flint')
  orders.length=0
  await painter.paint(unpainted(painter.get(),start))
  expect(orders.filter(o=>o.slot==='cast')).toMatchObject([{heroes:[{id:'vireo'}]}])
  expect(painter.get().wishes.flint).toBe('a red cloak')
  expect(planFor(painter.get(),start,[flint],{slots:['skills']})).toMatchObject({coins:20,texts:[]})
  await painter.again(flint,'splash','a red cloak')
  expect(orders.at(-1)).toMatchObject({slot:'splash',wish:'a red cloak',base:expect.any(String)})
  expect(painter.get().wishes.flint).toBe('')
  // Painting everyone once more follows it too. Another wish for all means new texts for all.
  expect(planFor(painter.get(),start,[flint,sable],{all:true})).toMatchObject({coins:2*55,texts:[]})
  painter.wish('with a lantern','sable')
  expect(planFor(painter.get(),start,[flint,sable],{all:true}).texts.map(h=>h.id)).toEqual(['sable'])
  painter.wish('robots')
  expect(planFor(painter.get(),start,[flint],{all:true}).coins).toBe(19+55)
  expect(planFor(painter.get(),start,[flint]).tasks).toEqual([])
})

test('what was said about a hero stays until his painting is there, and its texts are paid once',async()=>{
  const start=game(),[flint,sable]=heroesOf(start),list='jotcade-paint-game-1',said='an old blind man'
  let refuse=true,texts='',picture=''
  const box=studio(start,{answer:order=>{
    if(order.slot==='cast')texts=box.store.get(list)!
    if(order.slot!=='splash')return undefined
    if(refuse){
      picture=box.store.get(list)!
      return new PaintError('The painter did not want to paint this.',422)
    }
    // What is said while he is painted is for the next painting.
    box.painter.wish(said+' with a crow','flint')
    return undefined
  }})
  await box.painter.load()
  box.painter.wish(said,'flint')
  await box.painter.paint([flint])
  expect(box.painter.get()).toMatchObject({wishes:{flint:said},work:{flint:{problem:'The painter did not want to paint this.'}}})
  // The notes follow it already, and the icons are there.
  expect(planFor(box.painter.get(),start,[flint])).toMatchObject({coins:35,orders:1,texts:[]})
  refuse=false
  box.orders.length=0
  await box.painter.paint([flint])
  expect(box.orders.map(o=>o.slot)).toEqual(['splash'])
  expect(box.painter.get().wishes.flint).toBe(said+' with a crow')
  // The page closes while the texts are on their way, or while he is painted.
  const cast=[cardFor(flint)],late:HeroAsset={id:'splash-late',slot:'splash',prompt:'A hero.',style:'Painted fantasy',created:5,hero:'flint',game:'game-1',face:[40,30,30]}
  const told=studio(start,{kept:texts,outcome:()=>({state:'done',cast,coins:20})})
  await told.painter.load()
  expect(told.painter.get().wishes.flint).toBe(said)
  expect(planFor(told.painter.get(),start,[flint,sable])).toMatchObject({coins:55+19+55,texts:[{id:'sable'}]})
  const open=JSON.parse(picture).open as {slot:string}[]
  expect(open).toMatchObject([{slot:'splash',heroes:['flint'],wish:said}])
  for(const [written,left] of [[said,''],[said+' with a crow',said+' with a crow']]){
    const next=studio(start,{kept:JSON.stringify({open,wishes:{flint:written,sable:'a girl'}}),outcome:()=>({state:'done',asset:late,coins:30})})
    await next.painter.load()
    expect(pictureOf(next.painter.get(),start,'splash','flint')).toBe('splash-late')
    expect(next.painter.get().wishes).toEqual({flint:left,sable:'a girl'})
  }
  // Nobody is painted with notes that do not know it.
  const silent=studio(start,{answer:order=>order.slot==='cast'&&order.heroes[0].wish?new PaintError('The texts could not be written. Try again.',502):undefined})
  await silent.painter.paint([flint])
  silent.painter.clear('flint')
  silent.painter.wish(said,'flint')
  silent.orders.length=0
  await silent.painter.paint([flint])
  expect(silent.orders.map(o=>o.slot)).toEqual(['cast'])
  expect(silent.painter.get().wishes.flint).toBe(said)
})

test('blank words are no words, and an older version of the game gets its words back',async()=>{
  const start=game(),{painter,orders}=studio(start)
  painter.text('flint',{title:'   '})
  expect(isChanged(painter.get(),start)).toBe(false)
  painter.text('sable',{title:' Keeper ',story:' '})
  expect(withPaintings(painter.get(),start).arena.cast).toEqual({sable:{title:'Keeper'}})
  expect(validArena(withPaintings(painter.get(),start).arena)).toBe(true)
  await painter.paint(heroesOf(start).slice(0,1))
  painter.meet(saved(start,painter))
  // The creator goes back to the version from before the paintings.
  const older={...start}
  painter.meet(older)
  orders.length=0
  await painter.paint(heroesOf(start).slice(0,1))
  expect(orders.map(o=>o.slot).sort()).toEqual(['skills','splash'])
  expect(withPaintings(painter.get(),older).arena.cast!.flint).toMatchObject({title:'The Flint Keeper'})
  // The same for an earlier painting that is chosen again, but not for words that were taken away.
  const painting=()=>painter.get().library.find(a=>a.slot==='splash')!
  painter.meet(saved(older,painter))
  painter.meet({...start})
  expect(storyOf(painter.get(),start,'flint').title).toBeUndefined()
  await painter.choose(painting(),'flint')
  expect(storyOf(painter.get(),start,'flint')).toMatchObject({title:'The Flint Keeper',story:'Flint once held a gate alone. Strike from the side.'})
  painter.text('flint',{title:'',story:''})
  await painter.choose(painting(),'flint')
  expect(withPaintings(painter.get(),start).arena.cast!.flint).toEqual({face:[33,30]})
  // They stay away once the game is saved without them, whatever brings the next painting.
  const silent={...saved(start,painter),version:2},[flint]=heroesOf(start)
  painter.meet(silent)
  await painter.choose(painting(),'flint')
  await painter.again(flint,'splash')
  expect(withPaintings(painter.get(),silent).arena.cast!.flint).toEqual({face:[33,30]})
  const late=studio(silent,{kept:JSON.stringify({notes:painter.get().notes,open:[{id:'one',slot:'splash',heroes:['flint']}]}),
    outcome:()=>({state:'done',coins:30,asset:{...painting(),id:'splash-late'}})})
  await late.painter.load()
  expect(pictureOf(late.painter.get(),silent,'splash','flint')).toBe('splash-late')
  expect(withPaintings(late.painter.get(),silent).arena.cast!.flint).toEqual({face:[33,30]})
})

test('words that the creator takes away while the painting is on its way stay away',async()=>{
  const start=game(),[flint,sable]=heroesOf(start)
  const box=studio(start,{answer:order=>{
    // The texts are there by now, and the creator reads them.
    if(order.slot==='splash'&&order.hero==='flint'){
      expect(storyOf(box.painter.get(),start,'flint').title).toBe('The Flint Keeper')
      box.painter.text('flint',{title:''})
      box.painter.text('sable',{story:' '})
    }
    return undefined
  }})
  await box.painter.paint([flint,sable])
  const {cast}=withPaintings(box.painter.get(),start).arena
  expect(cast).toEqual({flint:{story:'Flint once held a gate alone. Strike from the side.',face:[33,30]},sable:{title:'The Sable Keeper',face:[33,30]}})
  // The same once that is saved, and the figure stands in for a moment.
  const next={...saved(start,box.painter),version:2}
  box.painter.meet(next)
  box.painter.clear('flint')
  await box.painter.choose(box.painter.get().library.find(a=>a.slot==='splash'&&a.hero==='flint')!,'flint')
  expect(withPaintings(box.painter.get(),next).arena.cast).toEqual(cast)
})

test('words that were saved on another computer go before the ones of the painter, and not before typed ones',async()=>{
  const start=game(),[flint]=heroesOf(start),list='jotcade-paint-game-1',first=studio(start)
  await first.painter.paint([flint])
  const own={title:'My own title',story:'My own story.'},phone=changed(start,{cast:{flint:own}}),made=first.made,written=first.store.get(list)!
  const again=studio(phone,{kept:written,library:made})
  expect(storyOf(again.painter.get(),phone,'flint')).toEqual({...own,face:[33,30]})
  expect(pictureOf(again.painter.get(),phone,'splash','flint')).toBeTruthy()
  // What was typed here stays.
  first.painter.text('flint',{title:'Typed here'})
  expect(storyOf(studio(phone,{kept:first.store.get(list),library:made}).painter.get(),phone,'flint')).toEqual({...own,title:'Typed here',face:[33,30]})
  // New texts of the painter stay too when a version comes that leaves the words alone.
  const box=studio(changed(start,{cast:{flint:{title:'An older title of the painter'}}}),{library:made})
  box.painter.wish('robots')
  await box.painter.paint([flint])
  box.painter.text('flint',{title:'The Flint Keeper'})
  const third=changed(changed(start,{cast:{flint:{title:'An older title of the painter'}}}),{heroes:['flint','sable']})
  box.painter.meet(third)
  expect(storyOf(box.painter.get(),third,'flint').title).toBe('The Flint Keeper')
  // An old page of the same browser can write the list again. It keeps the version that its changes belong to.
  const old=studio(start,{kept:box.store.get(list)})
  old.painter.text('sable',{title:'Typed on the old page'})
  const reload=studio(third,{kept:old.store.get(list),library:made})
  expect(storyOf(reload.painter.get(),third,'flint').title).toBe('The Flint Keeper')
  expect(storyOf(reload.painter.get(),third,'sable').title).toBe('Typed on the old page')
  // The same words, but in a list that was written before the other computer saved.
  const open=studio(phone,{library:made})
  open.store.set(list,written)
  open.painter.sync()
  expect(storyOf(open.painter.get(),phone,'flint')).toEqual({...own,face:[33,30]})
})

test('a press counts for the heroes of the version that is open by then',async()=>{
  const start=game(),[flint,sable]=heroesOf(start)
  const mage={...flint,name:'Frostjaw',role:'mage',color:'#88ccff',appearance:'sorcerer',design:{armor:'robes',weapon:'staff',accent:'#ffffff',cape:true,scale:1}} as Hero
  const next=changed(start,{customHeroes:[mage],heroes:['flint','lumen','vireo']})
  // A build saved it in the moment of the press.
  const box=studio(start,{version:()=>2,pause:()=>box.painter.meet(next)})
  await box.painter.paint([flint,sable])
  expect(box.orders[0]).toMatchObject({slot:'cast',heroes:[{id:'flint',name:'Frostjaw',facts:heroFacts(mage)}]})
  expect(slots(box.orders,'splash')).toMatchObject([{hero:'flint',colors:heroColors(mage)}])
  expect(box.painter.get()).toMatchObject({problem:'',ready:1})
  // His notes do not fit any more, so a new version would cost more than the button said.
  let version=1
  const later=studio(start,{version:()=>version,pause:()=>later.painter.meet(next)})
  await later.painter.paint([flint])
  version=2
  later.orders.length=0
  await later.painter.again(flint,'splash')
  expect(later.orders).toEqual([])
  expect(later.painter.get()).toMatchObject({phase:'',work:{},problem:'The heroes just changed, so nothing was ordered. Look at the price and try again.'})
  await later.painter.again(flint,'splash')
  expect(later.orders.map(o=>o.slot)).toEqual(['cast','splash'])
  // A change names the painting that the hero has, so it costs the same.
  version=3
  const newest=changed(next,{customHeroes:[{...mage,name:'Frostclaw'}]})
  later.orders.length=0
  const again=later.painter.again(flint,'splash','a red cloak')
  later.painter.meet(newest)
  await again
  expect(later.orders).toMatchObject([{slot:'splash',wish:'a red cloak'}])
})

test('a hero that a build changes while the others are painted waits for new texts',async()=>{
  const start=game(),lumen=heroesOf(start)[2]
  const other={...lumen,name:'Frostjaw',role:'warden',color:'#88ccff',appearance:'knight',design:{armor:'plate',weapon:'hammer',accent:'#ffffff',cape:true,scale:1}} as Hero
  const next=changed(start,{customHeroes:[other]})
  const box=studio(start,{answer:order=>{if(order.slot==='splash'&&order.hero==='flint')box.painter.meet(next);return undefined}})
  await box.painter.paint(heroesOf(start))
  expect(slots(box.orders,'splash').map(o=>o.hero)).toEqual(['flint','sable','vireo'])
  expect(box.painter.get()).toMatchObject({phase:'',problem:'',ready:3,work:{lumen:{problem:'This hero changed in the meantime. Look at the price and paint again.'}}})
  expect(unpainted(box.painter.get(),next).map(h=>h.id)).toEqual(['lumen'])
  box.orders.length=0
  await box.painter.paint(unpainted(box.painter.get(),next))
  expect(box.orders.map(o=>o.slot).sort()).toEqual(['cast','skills','splash'])
  expect(box.orders[0]).toMatchObject({heroes:[{id:'lumen',name:'Frostjaw',facts:heroFacts(other)}]})
  expect(slots(box.orders,'splash')).toMatchObject([{colors:heroColors(other)}])
  expect(box.painter.get()).toMatchObject({problem:'',work:{}})
})

test('a hero who never had words gets them with new texts',async()=>{
  // His painting was chosen on another computer, which knows nothing about its words.
  const start=game(),[flint]=heroesOf(start),first=studio(start)
  await first.painter.paint([flint])
  const phone=studio(start,{library:first.made})
  await phone.painter.load()
  await phone.painter.choose(phone.painter.get().library.find(a=>a.slot==='splash')!,'flint')
  const next={...saved(start,phone.painter),version:2},words={title:'The Flint Keeper',story:'Flint once held a gate alone. Strike from the side.'}
  expect((next.config as {arena:ArenaSpec}).arena.cast).toEqual({flint:{face:[33,30]}})
  phone.painter.meet(next)
  phone.painter.wish('robots')
  await phone.painter.paint([flint],{all:true})
  expect(storyOf(phone.painter.get(),next,'flint')).toEqual({...words,face:[33,30]})
  // With one of them left, the other one was taken away.
  const half=changed(start,{cast:{flint:{title:'Mine',face:[33,30]}}},next.artwork),other=studio(half,{library:first.made})
  await other.painter.load()
  other.painter.wish('robots')
  await other.painter.paint([flint],{all:true})
  expect(storyOf(other.painter.get(),half,'flint')).toEqual({title:'Mine',face:[33,30]})
})

test('an older version of the game takes nothing over that belongs to its later paintings',async()=>{
  const tile=heroSlot('portrait','flint'),start=game({},{[tile]:'mine'}),[flint]=heroesOf(start),box=studio(start),{painter}=box
  await painter.load()
  await painter.paint([flint])
  const second={...saved(start,painter),version:2}
  painter.meet(second)
  // Back to the figure, and then back to the version with the portrait of the creator.
  painter.clear('flint')
  expect(isChanged(painter.get(),second)).toBe(true)
  const third={...start,version:3}
  painter.meet(third)
  expect(painter.get()).toMatchObject({art:{},cast:{}})
  expect(withPaintings(painter.get(),third).artwork).toEqual({[tile]:'mine'})
  // Another part of the face, and then the same.
  const fourth={...second,version:4},fifth={...start,version:5}
  painter.meet(fourth)
  await painter.face('flint',[62,40,30])
  expect(isChanged(painter.get(),fourth)).toBe(true)
  painter.meet(fifth)
  expect(painter.get()).toMatchObject({art:{},cast:{}})
  // A painting that is not saved yet keeps its place, also after a version that has the same one.
  const sixth={...second,version:6},seventh={...start,version:7}
  painter.meet(sixth)
  await painter.again(flint,'splash')
  painter.meet({...sixth})
  painter.meet(seventh)
  const painting=pictureOf(painter.get(),seventh,'splash','flint')
  expect(painting).not.toBe(second.artwork![heroSlot('splash','flint')])
  expect(storyOf(painter.get(),seventh,'flint').face).toEqual([33,30])
  expect(pictureOf(painter.get(),seventh,'portrait','flint')).toBe('face-of-'+painting)
})

test('a copy of a game can change and take away the paintings that came with it',async()=>{
  const start=game(),first=studio(start)
  await first.painter.paint(heroesOf(start).slice(0,1))
  // Its icons were described in a way that no longer fits an order.
  const copy={...saved(start,first.painter),id:'game-2'},library=first.made.map(a=>a.slot==='skills'?{...a,prompt:'Only one line'}:a)
  const cut:HeroAsset={id:copy.artwork![heroSlot('portrait','flint')]!,slot:'portrait',prompt:'',style:'Painted fantasy',created:3,hero:'flint',game:'game-1',parent:'x'}
  const {painter,orders}=studio(copy,{library:[...library,cut]}),[flint]=heroesOf(copy)
  await painter.load()
  expect(painter.get().library).toHaveLength(3)
  await painter.again(flint,'splash','a red cloak')
  await painter.again(flint,'skills','brighter')
  expect(orders).toMatchObject([{slot:'splash',game:'game-2',wish:'a red cloak',brief:expect.stringContaining('Flint')},{slot:'skills',wish:'brighter'}])
  expect(painter.get().work).toEqual({})
  painter.clear('flint')
  expect(withPaintings(painter.get(),copy).artwork).toEqual({})
})

test('back to the figure brings an older portrait back',async()=>{
  const start=game({},{[heroSlot('portrait','flint')]:'mine'}),{painter}=studio(start)
  await painter.paint(heroesOf(start).slice(0,1))
  expect(pictureOf(painter.get(),start,'portrait','flint')).toContain('face-of-')
  painter.clear('flint')
  expect(withPaintings(painter.get(),start).artwork).toEqual({[heroSlot('portrait','flint')]:'mine'})
  expect(storyOf(painter.get(),start,'flint').face).toBeUndefined()
  // That was a choice, so the main button does not ask for this hero until the game is saved.
  expect(unpainted(painter.get(),start).map(h=>h.id)).toEqual(['sable','lumen','vireo'])
  painter.meet({...start,artwork:{...start.artwork}})
  expect(unpainted(painter.get(),start).map(h=>h.id)).toEqual(roster)
  // The place of the face in a saved game goes with the painting, and stays away after a reload.
  const box=studio(game())
  await box.painter.paint(heroesOf(start).slice(0,1))
  const painted={...saved(game(),box.painter),version:2}
  box.painter.meet(painted)
  box.painter.clear('flint')
  for(const one of [box.painter,studio(painted,{kept:box.store.get('jotcade-paint-game-1')}).painter]){
    const {artwork,arena}=withPaintings(one.get(),painted)
    expect([artwork,arena.cast!.flint]).toEqual([{},{title:'The Flint Keeper',story:'Flint once held a gate alone. Strike from the side.'}])
  }
})

test('the painter hears what the figure on the battlefield wears and holds',()=>{
  const facts=Object.fromEntries(builtIn.map(h=>[h.id,heroFacts(h)]))
  expect(facts.flint).toBe('Tank who stands in front and protects the team. Body: wild berserker. Wears plate armor and a cape. Weapon: double-faced hammer and round shield.')
  expect(facts.umbra).toContain('Wears clothes with crystals')
  expect(new Set(builtIn.map(h=>heroColors(h)[1])).size).toBeGreaterThan(10)
  // Whatever a creator typed, the server takes the order.
  const odd={...builtIn[0],id:'odd',name:'A\u0007  "B" <c>',abilities:builtIn[0].abilities.map((a,i)=>({...a,name:i?'N'+i:'Flame',description:i?'x\n'.repeat(400):'\u{1F525}'.repeat(60)}))}
  const spec={...defaultArena(),heroes:[...builtIn.slice(0,9).map(h=>h.id),'odd'],customHeroes:[odd]}
  const order=castOrder(spec,arenaHeroes(spec),{look:'dark',title:' ',about:'Line\nLine '.repeat(200),language:'English',wish:'  all\twith antlers ',others:['',' x ']})
  expect(parseCastOrder(order)).toEqual(order)
  // A flame counts twice, and the cut would go through the middle of the last one.
  expect(order.heroes[9].spells[0]).toBe('Flame: '+'\u{1F525}'.repeat(36))
  expect(order).toMatchObject({title:'Lane battle',wish:'all with antlers',others:['x']})
  expect(worldFacts(spec).length).toBeLessThanOrEqual(600)
})

test('the face stays inside the painting wherever it is',()=>{
  for(const face of [[31,28,36],[0,0,8],[100,100,100],[2,95,30],[99,3,60]] as const){
    const {side,left,top}=faceSquare([...face])
    expect(left).toBeGreaterThanOrEqual(0);expect(top).toBeGreaterThanOrEqual(0)
    expect(left+side).toBeLessThanOrEqual(2048);expect(top+side).toBeLessThanOrEqual(1152)
    expect(side).toBeGreaterThanOrEqual(345)
  }
  // The usual composition: the whole head with a bit of shoulder.
  expect(faceSquare([31,28,36])).toEqual({side:643,left:313,top:27})
  // A beard down to the belt does not pull the tile to the chest.
  const painting=(face?:HeroAsset['face'])=>({id:'p',slot:'splash',face}) as HeroAsset
  expect(faceIn(painting([28,17,28]))).toEqual([28,17,28])
  expect(faceIn(painting([28,26,46]))).toEqual([28,20,34])
  expect(faceIn(painting())).toEqual([31,28,36])
})

test('the hero screen shows the chosen hero or the first painted one, and turns a hero on the right around',()=>{
  const spec={...defaultArena(),heroes:roster,cast:{sable:{face:[70,30] as [number,number]}}},art:Artwork={[heroSlot('splash','sable')]:'s',[heroSlot('splash','gone')]:'g'}
  expect(paintingFor(spec,art,'sable')).toEqual({hero:'sable',id:'s'})
  expect(paintingFor(spec,art,'flint')).toEqual({hero:'sable',id:'s'})
  expect(paintingFor(spec,{[heroSlot('splash','gone')]:'g'},'gone')).toBeUndefined()
  expect(paintingFor(spec)).toBeUndefined()
  expect(paintingStyle(spec,'sable')).toMatchObject({'--face':.3,transform:'scaleX(-1)'})
  expect(paintingStyle(spec,'flint')).toMatchObject({'--face':.31,'--drop':0,objectPosition:'31% 12%'})
  // A head that touches the upper edge moves down, but never so far that the painting ends in sight.
  const at=(y:number)=>paintingStyle({...spec,cast:{sable:{face:[30,y]}}},'sable') as Record<string,unknown>
  expect(at(20)).toMatchObject({'--drop':.08,objectPosition:'30% 0%'})
  expect(at(3)).toMatchObject({'--drop':.1,objectPosition:'30% 0%'})
  expect(at(70)).toMatchObject({'--drop':0,objectPosition:'30% 100%'})
  // The text of a hero that left the roster goes with it.
  expect(pruneSlots({...spec,heroes:['flint']}).cast).toBeUndefined()
})
