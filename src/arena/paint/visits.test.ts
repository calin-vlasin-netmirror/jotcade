import {expect,test} from 'vitest'
import {heroSlot,retainedArtwork} from '../../artwork'
import {arenaHeroes} from '../catalog'
import {pruneSlots} from '../direction'
import {arenaWorld} from '../project'
import {defaultArena} from '../spec'
import type {ArenaSpec} from '../types'
import {PaintError,type Outcome} from './client'
import {lookName,type CastOrder,type Face,type HeroAsset,type PaintOrder} from './orders'
import {createPainter,pictureOf,storyOf,unpainted,withPaintings,type PaintedGame,type Painter,type Tools} from './run'

// Random presses, stops, closed pages, lost connections, saved versions, a second tab and a
// painter with bad days, against a small server. Whatever happens, every picture is paid
// once, typed words stay, and in the end every hero has everything. A failing seed plays
// the same way every time.

type Order=PaintOrder|CastOrder
type Row={id:string;body:Order;started:number;state:'open'|'done'|'failed';brought?:Partial<Outcome>}
type Page=ReturnType<ReturnType<typeof world>['page']>
const arenaIn=(game:PaintedGame)=>(game.config as {arena:ArenaSpec}).arena
/** What the painter writes about a hero. */
const written=(name:string)=>({title:'The '+name+' Keeper',story:name+' waits.'}),parts=['title','story'] as const
const takes={cast:25_000,splash:45_000,skills:11_000},hour=3600_000
const about=({body}:Row)=>body.slot+' '+(body.slot==='cast'?body.heroes.map(h=>h.id).join():body.hero)

/** One account on a server with its own clock, and pages that come and go. `blurred`: a small picture that cannot be made. */
function world(saved:PaintedGame,trouble:()=>PaintError|undefined,blurred=()=>false){
  let now=0,count=0
  const timers:{at:number;n:number;go:()=>void}[]=[],rows:Row[]=[],assets:HeroAsset[]=[],pages:{alive:boolean;home:number;painter:Painter;game:PaintedGame}[]=[]
  // Each computer has its own list, and its own way to tell which tab paints.
  const stores=[new Map<string,string>(),new Map<string,string>()],holders:unknown[]=[]
  const at=(ms:number,go:()=>void)=>{timers.push({at:now+ms,n:count++,go})}
  const calm=async()=>{for(let i=0;i<3;i++)await new Promise(done=>{setImmediate(done)})}
  /** Lets time pass, until `done` at the latest. */
  async function pass(ms:number,done=()=>false){
    const end=now+ms
    await calm()
    while(!done()){
      timers.sort((a,b)=>a.at-b.at||a.n-b.n)
      if(!timers.length||timers[0].at>end){now=end;return}
      const next=timers.shift()!
      now=next.at
      next.go()
      await calm()
    }
  }
  function start(id:string,body:Order):Row|PaintError{
    for(const row of rows)if(row.state==='open'&&now-row.started>165_000)row.state='failed'
    if(rows.some(r=>r.id===id))return new PaintError('This request has already been submitted.',409)
    if(rows.filter(r=>r.state==='open').length>=3)return new PaintError('Three paintings are already in progress. The next one can start when one of them is ready.',409)
    const row:Row={id,body,started:now,state:'open'}
    rows.push(row)
    return row
  }
  function finish(row:Row){
    const {body}=row,wrong=trouble()
    row.state=wrong?'failed':'done'
    if(wrong)return wrong
    if(body.slot==='cast')row.brought={cast:body.heroes.map(({id,name,wish})=>({id,...written(name),brief:'A hero called '+name+(wish?', '+wish:''),icons:['a','b','c','d']}))}
    else{
      const asset:HeroAsset={id:body.slot+'-'+body.hero+'-'+ ++count,slot:body.slot,prompt:(body.brief??body.icons!.join(' · '))+(body.wish?' '+body.wish:''),style:lookName(body.look),created:now,hero:body.hero,game:saved.id,...(body.slot==='splash'?{face:[33,30,34] as Face}:{})}
      assets.push(asset)
      row.brought={asset}
    }
  }
  function page(name:string,home=0){
    const calls=new Set<()=>void>(),never=new Promise<never>(()=>{}),store=stores[home]
    const me={name,home,alive:true,online:true,painter:undefined as unknown as Painter,game:saved,
      /** Saves what was painted, or an older version once more. Only the page with the newest version can. */
      async apply(older?:PaintedGame){
        const {artwork,arena}=withPaintings(me.painter.get(),me.game),from=me.game.version
        const next=older??{...me.game,artwork,config:{...me.game.config,arena} as PaintedGame['config']}
        await net(200,()=>{
          if(saved.version!==from)return new PaintError('This draft changed.',409)
          saved={id:next.id,version:from+1,artwork:next.artwork,config:next.config}
        })
        await net(150,()=>{me.game=saved;me.painter.meet(saved)})
      },
      /** What is under way is not heard of again. */
      drop(){me.online=false;for(const cut of [...calls])cut()},
      close(){me.alive=false;if(holders[home]===me)holders[home]=undefined}}
    const lost=()=>new PaintError('The connection was lost. Try again.',0)
    const net=<T>(ms:number,answer:()=>T|PaintError)=>new Promise<T>((yes,no)=>{
      if(!me.online){at(50,()=>{if(me.alive)no(lost())});return}
      const cut=()=>{calls.delete(cut);if(me.alive)no(lost())}
      calls.add(cut)
      at(ms,()=>{
        if(!calls.delete(cut)||!me.alive)return
        const value=answer()
        if(value instanceof Error)no(value)
        else yes(value)
      })
    })
    const tools={
      async order(body:Order,id:string){
        if(!me.alive)return never
        if(!me.online)return net(0,()=>lost())
        let row:Row|PaintError|undefined,wrong:PaintError|undefined
        // An order needs a moment to arrive. From then on the server works, whoever still listens.
        at(300,()=>{
          const mine=row=start(id,body)
          if(!(mine instanceof Error))at(takes[body.slot],()=>{if(mine.state==='open')wrong=finish(mine)})
        })
        await net(400,()=>row instanceof Error?row:undefined)
        return net(takes[body.slot],()=>wrong??{...(row as Row).brought,coins:10})
      },
      outcome:(id:string)=>net(150,()=>{
        const row=rows.find(r=>r.id===id)
        return row?{state:row.state,...row.brought}:{state:'unknown'}
      }),
      face:(from:string,face:Face)=>net(1200,()=>{
        if(blurred())return new PaintError('The small picture did not arrive.',500)
        const painting=assets.find(a=>a.id===from)!,cut:HeroAsset={...painting,id:'portrait-'+painting.hero+'-'+ ++count,slot:'portrait',created:now,face,parent:from}
        assets.push(cut)
        return cut
      }),
      library:()=>net(300,()=>[...assets]),
      version:()=>net(100,()=>saved.version),
      async hold(_:string,work:(alone:boolean)=>Promise<void>){
        await new Promise<void>(done=>{at(2,done)})
        if(!me.alive)return never
        if(holders[home])return work(false)
        holders[home]=me
        try{await work(true)}finally{if(holders[home]===me)holders[home]=undefined}
      },
      pause:(ms:number)=>new Promise<void>(done=>{at(ms,()=>{if(me.alive)done()})}),
      store:{getItem:(key:string)=>store.get(key)??null,setItem(key:string,value:string){
        if(!me.alive||store.get(key)===value)return
        store.set(key,value)
        for(const other of pages)if(other!==me&&other.home===home)at(3,()=>{if(other.alive)other.painter.sync()})
      }},
    } as unknown as Tools
    me.painter=createPainter(saved,tools)
    pages.push(me)
    if(me.painter.expects())void me.painter.load().catch(()=>{})
    return me
  }
  /** A build saves a version. Its page opens that a moment later. */
  function build(change:(game:PaintedGame)=>PaintedGame,later:number){
    const next=saved={...change(saved),version:saved.version+1}
    for(const p of pages)at(later,()=>{if(p.alive&&next.version>p.game.version){p.game=next;p.painter.meet(next)}})
  }
  return {page,pass,rows,assets,build,now:()=>now,seconds:()=>Math.round(now/1000),version:()=>saved.version,saved:()=>saved,open:()=>(JSON.parse(stores[0].get('jotcade-paint-'+saved.id)??'{}') as {open?:unknown[]}).open??[]}
}

test.each([['one tab',1,0],['two tabs',2,0],['a painter with bad days',1,.2]] as const)('every picture is paid once: %s',async(_,tabs,bad)=>{
  for(let seed=1;seed<=200;seed++){
    let n=Math.imul(seed,2654435761)>>>0,rough=true
    const random=()=>{n^=n<<13;n^=n>>>17;n^=n<<5;n>>>=0;return n/2**32}
    const ids=['flint','sable','lumen','vireo','dawn','umbra'].slice(0,random()<.5?4:6)
    const first:PaintedGame={id:'game-1',version:1,config:arenaWorld({...defaultArena(),heroes:ids},'Painted Test')},heroes=arenaHeroes({...defaultArena(),heroes:ids})
    const server=world(first,()=>{
      const r=rough?random():1
      return r<bad/2?new PaintError('The painter could not finish. Try again.',502):r<bad*.8?new PaintError('The painter did not want to paint this.',422):r<bad?new PaintError('The painter is busy. Try again in a minute.',429):undefined
    })
    const log:string[]=[],typed=new Map<string,string>(),note=(p:Page|undefined,what:string)=>{log.push(server.seconds()+'s '+(p?.name??'')+' '+what)}
    let pages:Page[]=[],visits=0
    const visit=()=>{const p=server.page('P'+ ++visits);pages.push(p);if(random()<.6)void p.painter.load().catch(()=>{});return p}
    visit()
    for(let i=0;i<10+random()*12;i++){
      await server.pass(random()<.2?random()*400:500+random()*random()*60_000)
      const p=pages[Math.floor(random()*pages.length)],state=p?.painter.get(),r=random()
      if(!p||r<.06&&pages.length<tabs){note(undefined,'open');visit()}
      else if(r<.45){
        if(!state.loaded)void p.painter.load().catch(()=>{})
        else if(!state.phase){note(p,'press');void p.painter.paint(unpainted(state,p.game))}
      }else if(r<.57){if(state.phase){note(p,'stop');p.painter.stop()}}
      else if(r<.72){note(p,'close');p.close();pages=pages.filter(x=>x!==p)}
      else if(r<.86){
        note(p,p.online?'offline':'online')
        if(p.online)p.drop()
        else p.online=true
      }else if(r<.93){
        // Also on a page that is older than the saved game.
        const {id}=heroes[i%heroes.length],part=parts[Math.floor(random()*2)],text='Own '+part+' '+i
        note(p,text+' for '+id)
        typed.set(part+' of '+id,text)
        p.painter.text(id,{[part]:text})
      }else if(p.online){
        note(p,'save')
        // An old page cannot save, so its creator loads the new version.
        void p.apply().catch(()=>{if(p.alive){p.close();pages=pages.filter(x=>x!==p)}})
      }
    }
    // Everything calms down. The creator opens the window once more and presses until nothing is missing.
    rough=false
    for(const p of pages)p.online=true
    // A version that is being saved comes first.
    await server.pass(1_000)
    await server.pass(hour,()=>pages.every(p=>!p.painter.get().phase))
    while(pages.length>1||pages[0]&&pages[0].game.version!==server.version())pages.pop()!.close()
    const last=pages[0]??visit(),{painter,game}=last
    void painter.load()
    await server.pass(hour,()=>painter.get().loaded&&!painter.get().phase&&!server.open().length)
    for(let i=0;i<4&&unpainted(painter.get(),game).length;i++){
      let over=false
      void painter.paint(unpainted(painter.get(),game)).then(()=>{over=true})
      await server.pass(hour,()=>over)
    }
    await server.pass(5_000)
    const state=painter.get(),told='seed '+seed+': '+log.join(', ')
    const paid=server.rows.filter(r=>r.state==='done').map(about)
    expect(state.phase,told).toBe('')
    expect(unpainted(state,game).map(h=>h.id),told).toEqual([])
    expect(paid.sort(),told).toEqual([...new Set(paid)])
    expect(paid.filter(what=>!what.startsWith('cast')),told).toHaveLength(ids.length*2)
    expect(server.open(),told).toEqual([])
    for(const {id,name} of heroes){
      const painting=pictureOf(state,game,'splash',id),face=server.assets.find(a=>a.id===pictureOf(state,game,'portrait',id)),story=storyOf(state,game,id)
      expect(server.assets.find(a=>a.id===painting)?.hero,told).toBe(id)
      expect(face?.parent,told).toBe(painting)
      for(const part of parts)expect(story[part],told).toBe(typed.get(part+' of '+id)??written(name)[part])
      expect(story.face,told).toEqual(face?.face?.slice(0,2))
    }
  }
})

test('a visit changes nothing that the creator did not ask for: two computers',async()=>{
  for(let seed=1;seed<=150;seed++){
    let n=Math.imul(seed,2654435761)>>>0
    const random=()=>{n^=n<<13;n^=n>>>17;n^=n<<5;n>>>=0;return n/2**32}
    const ids=['flint','sable','lumen'],first:PaintedGame={id:'game-1',version:1,config:arenaWorld({...defaultArena(),heroes:ids},'Painted Test')},heroes=arenaHeroes({...defaultArena(),heroes:ids})
    const server=world(first,()=>undefined,()=>random()<.5),log:string[]=[],told=()=>'seed '+seed+': '+log.join(', ')
    /** What the creator wrote or took away. The painter writes the others. */
    const typed=new Map<string,string>(),either=new Set<string>()
    for(let visit=1;visit<=7;visit++){
      const home=Math.floor(random()*2),page=server.page('V'+visit,home),{painter}=page,now=()=>painter.get(),game=server.saved()
      log.push('computer '+(home+1)+' opens v'+game.version)
      void painter.load()
      await server.pass(hour,()=>now().loaded&&!painter.expects())
      await server.pass(3_000)
      // Nothing was pressed yet. Only a small picture that was missing can have come.
      for(const id of ids){
        expect(withPaintings(now(),game).arena.cast?.[id],told()).toEqual(arenaIn(game).cast?.[id])
        for(const shelf of ['splash','skills','portrait'] as const)if(game.artwork?.[heroSlot(shelf,id)]||shelf!=='portrait')
          expect(pictureOf(now(),game,shelf,id),told()).toBe(game.artwork?.[heroSlot(shelf,id)])
      }
      for(let i=0;i<1+random()*3;i++){
        const hero=heroes[Math.floor(random()*heroes.length)],{id}=hero,painting=pictureOf(now(),game,'splash',id),r=random()
        const earlier=now().library.filter(a=>a.slot==='splash'&&a.hero===id)
        if(r<.3){log.push('paint '+id);void painter.again(hero,'splash')}
        else if(r<.5){if(painting){const at:Face=[10+Math.floor(random()*80),20+Math.floor(random()*50),34];log.push('tap '+id+' '+at.slice(0,2));void painter.face(id,at)}}
        else if(r<.7){if(earlier.length){log.push('earlier '+id);void painter.choose(earlier[Math.floor(random()*earlier.length)],id)}}
        else if(r<.85){const part=parts[Math.floor(random()*2)],text='Own '+part+' '+visit+i;log.push(text+' for '+id);typed.set(part+' of '+id,text);painter.text(id,{[part]:text})}
        else if(!painting)continue
        else if(r<.94){const part=parts[Math.floor(random()*2)];log.push('no '+part+' for '+id);typed.set(part+' of '+id,'');painter.text(id,{[part]:''})
          // Another computer cannot tell somebody without any words from a hero who never had some.
          if(parts.every(one=>typed.get(one+' of '+id)===''))for(const one of parts)either.add(one+' of '+id)}
        // Without a painting, an empty text waits for the painter. An earlier painting brings its words only on the computer where they were written.
        else{log.push('figure for '+id);for(const part of parts)if(typed.get(part+' of '+id)==='')either.add(part+' of '+id);painter.clear(id)}
        await server.pass(hour,()=>!now().phase)
        await server.pass(3_000)
      }
      for(const {id,name} of heroes)for(const part of parts){
        const own=typed.get(part+' of '+id)
        if(own||!either.has(part+' of '+id)&&pictureOf(now(),game,'splash',id))expect(storyOf(now(),game,id)[part]??'',told()).toBe(own??written(name)[part])
      }
      log.push('save')
      void page.apply()
      await server.pass(1_000)
      page.close()
    }
  }
})

test('saved words, wishes and the face of a painting stay, whatever version is opened and whoever leaves',async()=>{
  for(let seed=1;seed<=250;seed++){
    let n=Math.imul(seed,2654435761)>>>0
    const random=()=>{n^=n<<13;n^=n>>>17;n^=n<<5;n>>>=0;return n/2**32},pick=<T>(list:T[])=>list[Math.floor(random()*list.length)]
    const ids=['flint','sable','lumen'],first:PaintedGame={id:'game-1',version:1,config:arenaWorld({...defaultArena(),heroes:ids},'Painted Test'),...(random()<.3?{artwork:{[heroSlot('portrait','flint')]:'mine'}}:{})}
    const server=world(first,()=>undefined),versions=[first],log:string[]=[],note=(what:string)=>{log.push(server.seconds()+'s '+what)},told=()=>'seed '+seed+': '+log.join(', ')
    /** Titles that the creator typed and did not save yet. */
    const typed=new Map<string,string>()
    /** What was said about a hero and no painting followed yet, and the orders of the last press that have to follow it. */
    const wishes=new Map<string,string>()
    let page=server.page('P0'),tapped=-hour,due=new Map<string,string>(),from=0
    void page.painter.load()
    const look=()=>{
      const {painter,game}=page,state=painter.get(),next=withPaintings(state,game)
      for(const id of arenaIn(game).heroes){
        const title=next.arena.cast?.[id]?.title,saved=arenaIn(game).cast?.[id]?.title
        if(typed.has(id))expect(title,told()).toBe(typed.get(id))
        else if(saved?.startsWith('Own'))expect(title,told()).toBe(saved)
        const wish=wishes.get(id),followed=!!wish&&server.assets.some(a=>a.slot==='splash'&&a.hero===id&&a.prompt.includes(wish))
        // A painting that was made with it uses it up, and nothing else does.
        if(wish&&state.wishes[id]!==wish){
          expect([state.wishes[id],followed],told()).toEqual(['',true])
          wishes.delete(id)
        }
        // A small picture needs a moment after its painting was chosen.
        if(!state.loaded||state.phase||state.work[id]?.doing||painter.expects()||server.now()-tapped<1_600)continue
        if(wish&&wishes.has(id))expect(followed,told()).toBe(false)
        const cut=server.assets.find(a=>a.id===next.artwork[heroSlot('portrait',id)]),painting=next.artwork[heroSlot('splash',id)]
        // This version can have been saved in the second before the small picture was there.
        if(!cut&&painting&&painting===game.artwork?.[heroSlot('splash',id)])continue
        expect(cut?.parent,told()).toBe(painting)
        expect(next.arena.cast?.[id]?.face,told()).toEqual(cut?.face?.slice(0,2))
      }
      if(!state.phase)for(const {body} of server.rows.slice(from))if(body.slot==='splash'&&!body.base&&due.has(body.hero))expect(body.brief,told()).toContain(due.get(body.hero))
    }
    for(let i=0;i<14;i++){
      await server.pass(random()<.3?random()*3_000:random()*70_000)
      look()
      const {painter,game}=page,state=painter.get(),hero=pick(arenaHeroes(arenaIn(game))),{id}=hero,r=random(),idle=state.loaded&&!state.phase,painting=pictureOf(state,game,'splash',id)
      if(r<.2){if(idle){
        const all=random()<.2,list=all?arenaHeroes(arenaIn(game)):unpainted(state,game)
        note(all?'press for all':'press')
        due=new Map(list.flatMap(h=>state.wishes[h.id]?[[h.id,state.wishes[h.id]]]:[]))
        from=server.rows.length
        void painter.paint(list,{all})
      }}
      else if(r<.28){if(idle){const change=state.wishes[id]||(random()<.4?'a red cloak':'');note('again '+id+' '+change);due=new Map();void (painting?painter.again(hero,'splash',change):painter.paint([hero]))}}
      else if(r<.35){if(idle){const text='wish '+i+'.';note(text+' for '+id);wishes.set(id,text);painter.wish(text,id)}}
      else if(r<.47){const own='Own title '+i;note(own+' for '+id);typed.set(id,own);painter.text(id,{title:own})}
      else if(r<.53){if(state.loaded&&painting&&!state.work[id]?.doing){const at:Face=[10+Math.floor(random()*80),20+Math.floor(random()*50),34];note('tap '+id+' '+at.slice(0,2));tapped=server.now();void painter.face(id,at)}}
      else if(r<.58){if(state.loaded&&painting&&!state.work[id]?.doing){note('figure for '+id);painter.clear(id)}}
      else if(r<.63){const earlier=state.library.filter(a=>a.slot==='splash'&&a.hero===id);if(earlier.length&&!state.work[id]?.doing){note('earlier '+id);tapped=server.now();void painter.choose(pick(earlier),id)}}
      else if(r<.71){
        const out=random()<.5?id:'',saved=server.saved(),heroes=arenaIn(saved).heroes.filter(h=>h!==out)
        note(out?'a build without '+out:'a build')
        if(heroes.length)server.build(game=>{const config={...game.config,arena:pruneSlots({...arenaIn(game),heroes})} as PaintedGame['config'];return {...game,config,artwork:retainedArtwork(config,game.artwork??{})}},300+random()*2_400)
        versions.push(server.saved())
      }else if(r<.8){const older=pick(versions);note('back to v'+older.version);await Promise.race([page.apply(older).catch(()=>{}),server.pass(1_000)])}
      else if(r<.92){
        const before=new Map(typed),there=arenaIn(page.game).heroes,from=server.version()
        note('save')
        await Promise.race([page.apply().catch(()=>{}),server.pass(1_000)])
        if(server.version()>from)for(const [id,own] of before)if(there.includes(id)&&typed.get(id)===own)typed.delete(id)
      }else{note('reload');page.close();page=server.page('P'+i);void page.painter.load().catch(()=>{})}
      if(server.saved()!==versions.at(-1))versions.push(server.saved())
    }
    // A page that just opened needs a moment until it picks up what was on its way.
    await server.pass(10_000)
    await server.pass(hour,()=>!page.painter.get().phase)
    await server.pass(10_000)
    look()
    expect(page.painter.get().phase,told()).toBe('')
  }
})
