import {lazy,Suspense,useEffect,useMemo,useRef,useState,useSyncExternalStore,type KeyboardEvent,type PointerEvent} from 'react'
import {ArrowRight,CircleAlert,LoaderCircle,Paintbrush,PencilLine,RotateCcw,Square} from 'lucide-react'
import {artUrl,type Artwork} from '../../artwork'
import {ceilings,coins as amount,heldNote} from '../../coins'
import {Modal} from '../../ui'
import {arenaHeroes} from '../catalog'
import {castLimits} from '../spec'
import type {ArenaSpec,Hero} from '../types'
import {faceSquare} from './client'
import {faceIn,paintLimits,paintLooks,type Face} from './orders'
import {arenaOf,isChanged,pictureOf,planFor,storyOf,unpainted,usually,withPaintings,type PaintedGame,type Painter,type Plan} from './run'
import './paint-studio.css'

// Heroes without a painting show the figure from the battlefield.
const HeroPortrait=lazy(()=>import('../frostveil/HeroPortrait').then(m=>({default:m.HeroPortrait})))
const keys=['Q','W','E','R']
/** Texts take about half a minute, icons ten seconds and a painting 45 seconds, three at once after the first painting. */
function minutes({tasks,texts}:Plan){
  const paintings=tasks.filter(t=>t.slot==='splash').length
  return Math.ceil(((texts.length&&30)+(paintings&&45+Math.ceil((paintings-1)/3)*50)+(tasks.length-paintings)*4)/60)
}

/** The big painting. Pointing at it shows which part the small pictures use, a tap chooses another. */
function Painting({id,face,choose}:{id:string;face:Face;choose?:(face:Face)=>void}){
  const [aim,setAim]=useState<[number,number]>()
  const [x,y]=aim??face,{side,left,top}=faceSquare([x,y,face[2]])
  const spot=(e:{clientX:number;clientY:number;currentTarget:HTMLElement}):[number,number]=>{
    const box=e.currentTarget.getBoundingClientRect(),part=(at:number,size:number)=>Math.round(Math.max(0,Math.min(1,at/size))*100)
    return [part(e.clientX-box.left,box.width),part(e.clientY-box.top,box.height)]
  }
  const move=(e:KeyboardEvent)=>{
    const step={ArrowLeft:[-3,0],ArrowRight:[3,0],ArrowUp:[0,-3],ArrowDown:[0,3]}[e.key]
    if(!step)return
    e.preventDefault()
    const within=(n:number)=>Math.max(0,Math.min(100,n))
    setAim([within(x+step[0]),within(y+step[1])])
  }
  return <button type="button" className="paint-picture" disabled={!choose} aria-label="Choose the face for the small picture"
    onPointerMove={(e:PointerEvent<HTMLButtonElement>)=>{if(e.pointerType==='mouse')setAim(spot(e))}} onPointerLeave={()=>setAim(undefined)} onBlur={()=>setAim(undefined)}
    onKeyDown={move} onClick={e=>{const [left,top]=e.detail?spot(e):[x,y];setAim(undefined);choose?.([left,top,face[2]])}}>
    <img key={id} src={artUrl(id)} alt="" draggable={false}/>
    <i aria-hidden="true" style={{left:left/20.48+'%',top:top/11.52+'%',width:side/20.48+'%'}}/>
  </button>
}

type Props={
  game:PaintedGame;painter:Painter;focus?:string
  /** Undefined for accounts that create without coins. */
  wallet?:number;held?:number;unavailable?:string;getCoins:()=>void
  close:()=>void
  preview:(next:{artwork:Artwork;arena:ArenaSpec})=>void
}
/** Paints the heroes of a lane battle: a wide painting, the face for the tiles, four icons, a title and a story for each. */
export default function PaintStudio({game,painter,focus,wallet,held,unavailable,getCoins,close,preview}:Props){
  const state=useSyncExternalStore(painter.subscribe,painter.get),arena=arenaOf(game)!
  const heroes=useMemo(()=>arenaHeroes(arena),[arena]),running=!!state.phase
  const [open,setOpen]=useState(()=>heroes.find(h=>h.id===focus)?.id??heroes.find(h=>pictureOf(state,game,'splash',h.id))?.id??heroes[0].id)
  const [wanted,setSetup]=useState(false),[error,setError]=useState(''),chosen=useRef(!!focus),newest=useRef(state.library[0]?.id)
  const hero=heroes.find(h=>h.id===open)??heroes[0]
  useEffect(()=>{painter.load().catch(()=>setError('The earlier paintings could not be loaded. Close this window and open it again.'))},[painter])
  // Until the creator chooses a hero, the window shows what was painted last.
  const last=state.library[0]
  useEffect(()=>{
    if(!last||last.id===newest.current)return
    newest.current=last.id
    if(running&&!chosen.current&&last.slot!=='skills'&&last.hero&&heroes.some(h=>h.id===last.hero))setOpen(last.hero)
  },[last,running,heroes])
  const todo=unpainted(state,game),again=!todo.length,afford=wallet??Infinity
  // The button orders what the coins are enough for. It names one hero even when they are not.
  const enough=todo.filter((_,i)=>planFor(state,game,todo.slice(0,i+1)).coins<=afford).length
  const list=again?heroes:todo.slice(0,Math.max(1,enough)),plan=planFor(state,game,list,{all:again}),time=minutes(plan)
  // Once everyone has a painting, the looks make room for the paintings.
  const setup=!again||wanted,orders=useRef<HTMLElement>(null)
  // The pressed button gives its place to another one. The keyboard goes on from there.
  useEffect(()=>{if(document.activeElement===document.body)orders.current?.querySelector<HTMLElement>('button:enabled')?.focus({preventScroll:true})},[running,setup])
  const cost=({coins,usual,orders}:Pick<Plan,'coins'|'usual'|'orders'>)=>wallet===undefined?'Up to '+orders+' AI '+(orders===1?'request.':'requests.'):'About '+amount(Math.round(usual/5)*5)+', at most '+coins+'.'
  const off=running||!!unavailable||!state.loaded
  const painting=pictureOf(state,game,'splash',hero.id),icons=pictureOf(state,game,'skills',hero.id),{title='',story='',face}=storyOf(state,game,hero.id),change=state.wishes[hero.id]??''
  const work=state.work[hero.id],found=faceIn(state.library.find(a=>a.id===painting)),spot:Face=[face?.[0]??found[0],face?.[1]??found[1],found[2]]
  const earlier=state.library.filter(a=>a.slot==='splash'&&a.hero===hero.id)
  // A change starts from the painting. Everything else can need new texts too.
  const single=!painting?planFor(state,game,[hero]):change.trim()?{coins:ceilings.splash,usual:usually.splash,orders:1}:planFor(state,game,[hero],{slots:['splash']})
  const row=planFor(state,game,[hero],{slots:['skills']})
  // Too few coins turn buttons off. One line says so, next to the first of them.
  const short=setup&&!running&&(again?plan.coins>afford:enough<todo.length),most=Math.max(single.coins,row.coins)
  const have=(price:number,more='')=><p className="paint-coins">You have {amount(afford)}.{more} {heldNote(price,wallet,held)??<button type="button" onClick={getCoins}>Get coins</button>}</p>
  const painted=heroes.filter(h=>pictureOf(state,game,'splash',h.id)).length,changed=isChanged(state,game)
  const outcome=state.ready&&!state.problem?[state.ready===1?'One hero is ready.':state.ready+' heroes are ready.',state.coins>0&&' This used '+amount(state.coins)+'.']:undefined
  const only=(text:string)=>text.replace(/[\s\u0000-\u001f<>]+/g,' ')
  /** Work on one hero keeps that hero open. The whole roster shows who comes next. */
  const stay=()=>{chosen.current=true}
  const make=(go:()=>Promise<void>,one=true)=>{chosen.current=one;setError('');void go()}
  return <Modal title="Paint heroes" close={close}>
    <div className="paint-studio" data-running={running||undefined}>
      <section className="paint-order" aria-label="All heroes" ref={orders}>
        {running?<div className="paint-progress" role="status">
          <progress max={state.heroes} value={state.ready} aria-label="Heroes that are ready"/>
          <p>{state.phase==='texts'?'Writing titles and stories…':state.ready+' of '+state.heroes+(state.heroes===1?' hero ready.':' heroes ready.')} You can close this window and keep working, but keep the page open.</p>
          <button type="button" className="outline" disabled={state.stopping} onClick={painter.stop}><Square aria-hidden="true"/>{state.stopping?'Stopping…':'Stop'}</button>
        </div>:setup?<>
          <div className="paint-looks" role="group" aria-label="Look">
            {paintLooks.map(({id,name})=><button type="button" key={id} aria-pressed={id===state.look} onClick={()=>painter.look(id)}><i data-look={id}/>{name}</button>)}
          </div>
          <label htmlFor="paint-wish">What do all heroes have in common? (optional)</label>
          <div className="paint-ask"><input id="paint-wish" value={state.wish} maxLength={paintLimits.wish} dir="auto" placeholder="Forest spirits with antlers and glowing green stones" onChange={e=>painter.wish(only(e.target.value))}/>
            <button type="button" className={again?'outline':'primary'} disabled={off||plan.coins>afford} onClick={()=>{setSetup(false);make(()=>painter.paint(list,{all:again}),false)}}>
              <Paintbrush aria-hidden="true"/>{again?'Paint all heroes again':plan.tasks.every(t=>t.slot==='skills')?'Paint icons for '+list.length+(list.length===1?' hero':' heroes'):'Paint '+list.length+(list.length===1?' hero':' heroes')}</button></div>
          <small>{cost(plan)}{time===1?' It takes about a minute.':' It takes about '+time+' minutes.'}</small>
          {short&&have(enough?planFor(state,game,todo).coins:plan.coins,enough?' That is enough for '+enough+' of '+todo.length+' heroes.':'')}
        </>:<div className="paint-done"><p role="status">{outcome??(painted===heroes.length&&'All heroes have a painting.')}</p>
          <button type="button" className="outline" onClick={()=>setSetup(true)}><Paintbrush aria-hidden="true"/>Paint all heroes again</button></div>}
        {setup&&!running&&outcome&&<p role="status">{outcome}</p>}
        {unavailable&&<p role="status">{unavailable}</p>}
        {(state.problem||error)&&<p role="alert">{state.problem||error}</p>}
      </section>
      <div className="paint-roster" role="group" aria-label="Heroes">{heroes.map(h=><Tile key={h.id} hero={h} face={pictureOf(state,game,'portrait',h.id)} chosen={h.id===hero.id}
        doing={state.work[h.id]?.doing} problem={state.work[h.id]?.problem&&(pictureOf(state,game,'splash',h.id)?'Something went wrong':'Not painted')} choose={()=>{stay();setOpen(h.id)}}/>)}</div>
      <section className="paint-stage" aria-label="Chosen hero">
        <div className="paint-view">
          {painting?<Painting id={painting} face={spot} choose={work?.doing==='painting'?undefined:next=>{stay();void painter.face(hero.id,next)}}/>:
            <div className="paint-empty" style={{'--color':hero.color} as object}><Suspense fallback={null}><HeroPortrait hero={hero} large/></Suspense></div>}
          {work?.doing&&<p className="paint-busy" role="status"><LoaderCircle className="paint-wait" aria-hidden="true"/>{work.doing==='painting'?'Painting…':work.doing==='icons'?'Painting the icons…':'Waiting for its turn…'}</p>}
          {painting&&<small>If the small picture shows the wrong part, tap the face in the painting.</small>}
          {(earlier.length>1||!!earlier.length&&!painting)&&<div className="paint-earlier" role="group" aria-label="Earlier paintings">{earlier.slice(0,12).map((asset,i)=>
            <button type="button" key={asset.id} aria-pressed={asset.id===painting} aria-label={'Painting '+(earlier.length-i)} disabled={work?.doing==='painting'} onClick={()=>{stay();void painter.choose(asset,hero.id)}}><img src={artUrl(asset.id)} alt="" loading="lazy" draggable={false}/></button>)}</div>}
        </div>
        {/* Typing ends when another hero takes this place, so no word lands on the wrong one. */}
        <div className="paint-card" key={hero.id}>
          <h3><bdi translate="no">{hero.name}</bdi></h3>
          {work?.problem&&<p role="alert">{work.problem}</p>}
          <label>Title<input value={title} maxLength={castLimits.title} dir="auto" placeholder={painting?'No title':'The AI writes it with the painting'} onFocus={stay} onChange={e=>painter.text(hero.id,{title:only(e.target.value)})}/></label>
          <label>Story<textarea value={story} maxLength={castLimits.story} rows={3} dir="auto" placeholder="Two sentences that players read when they choose this hero" onFocus={stay} onChange={e=>painter.text(hero.id,{story:only(e.target.value)})}/></label>
          {(icons||painting)&&<div className="paint-icons">{icons&&hero.abilities.slice(0,4).map((spell,i)=><span key={i} title={spell.name} translate="no"><img src={artUrl(icons)} alt="" draggable={false} style={{left:-100*i+'%'}}/><b>{keys[i]}</b></span>)}
            <button type="button" disabled={off||row.coins>afford} onClick={()=>make(()=>painter.again(hero,'skills'))}>{icons?<RotateCcw aria-hidden="true"/>:<Paintbrush aria-hidden="true"/>}{icons?'New icons':'Paint the icons'}</button>{wallet!==undefined&&<small>{cost(row)}</small>}</div>}
          <form onSubmit={e=>{e.preventDefault();if(!off)make(()=>painting?painter.again(hero,'splash',change):painter.paint([hero]))}}>
            <label>{painting?'Change this painting':'What should this hero look like? (optional)'}<input value={change} maxLength={paintLimits.wish} dir="auto" disabled={running} placeholder={painting?'A red cloak and a longer beard':'An old blind man with a crow on his shoulder'} onChange={e=>painter.wish(only(e.target.value),hero.id)}/></label>
            <button type="submit" disabled={off||single.coins>afford}>{painting&&change.trim()?<PencilLine aria-hidden="true"/>:<Paintbrush aria-hidden="true"/>}{!painting?'Paint only this hero':change.trim()?'Make the change':'Paint a new version'}</button>
            <small>{cost(single)}</small>
          </form>
          {!short&&!running&&most>afford&&have(most)}
          {painting&&<button type="button" className="paint-back" disabled={!!work?.doing||!state.loaded} onClick={()=>painter.clear(hero.id)}><RotateCcw aria-hidden="true"/>Use the 3D figure instead</button>}
        </div>
      </section>
      <footer>
        <small>{painted?painted+' of '+heroes.length+(heroes.length===1?' hero painted.':' heroes painted.'):'The game shows the 3D figures until you paint the heroes.'}</small>
        <button type="button" className={changed&&!running&&(again||plan.coins>afford)?'primary':'outline'} disabled={!changed} onClick={()=>preview(withPaintings(state,game))}>Preview changes<ArrowRight aria-hidden="true"/></button>
      </footer>
    </div>
  </Modal>
}
function Tile({hero,face,chosen,doing,problem,choose}:{hero:Hero;face?:string;chosen:boolean;doing?:string;problem?:string;choose:()=>void}){
  return <button type="button" aria-pressed={chosen} data-hero={hero.id} data-doing={doing} onClick={choose}>
    <span>{face?<img src={artUrl(face)} alt="" draggable={false}/>:<Suspense fallback={null}><HeroPortrait hero={hero}/></Suspense>}
      {doing?<i role="img" aria-label={doing==='waiting'?'Waiting':'Painting'}><LoaderCircle className={doing==='waiting'?undefined:'paint-wait'} aria-hidden="true"/></i>:problem?<i className="paint-problem" role="img" aria-label={problem}><CircleAlert aria-hidden="true"/></i>:null}</span>
    <bdi translate="no">{hero.name}</bdi>
  </button>
}
