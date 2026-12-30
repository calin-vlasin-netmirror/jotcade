import {useEffect,useRef,useState} from 'react'
import {ArrowRight,Bot,Check,Square,TriangleAlert} from 'lucide-react'
import {getHero} from '../catalog'
import type {ArenaSpec} from '../types'
import {pool} from '../../creative/pool'
import type {Result} from './balanceReport'
import {tune,type Offer,type Rate,type Tuning} from './tune'

const ways:Record<Offer['way'],string>={towers:'Change towers and cores',time:'Change the match limit',heroes:'Change the heroes'}
const clock=(seconds:number)=>Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0')
const percent=(share:number)=>Math.round(share*100)

/** The strongest and the weakest hero, as wins of their team. */
function Edges({spec,heroes}:{spec:ArenaSpec;heroes:Rate[]}){
  return <ul className="rs-edges">{[...heroes.slice(0,2),...heroes.slice(-2)].filter((h,k,all)=>all.indexOf(h)===k).map(({id,rate})=>
    <li key={id}><bdi translate="no">{getHero(spec,id)!.name}</bdi><i aria-hidden="true"><b style={{width:percent(rate)+'%'}}/></i><small>{percent(rate)}%</small></li>)}</ul>
}
/** Bots play many matches, then settings are offered that end matches in time and bring the heroes closer together. */
export function Suggest({spec,use}:{spec:ArenaSpec;use:(next:ArenaSpec)=>void}){
  const [found,show]=useState<Tuning>(),[played,count]=useState(0),[state,set]=useState<'ready'|'busy'|'done'|'stopped'|'failed'>('ready')
  const team=useRef<ReturnType<typeof pool>>(undefined)
  useEffect(()=>{show(undefined);set('ready');return ()=>{team.current?.stop();team.current=undefined}},[spec])
  async function start(){
    team.current?.stop()
    let matches=0
    const crew=team.current=pool(()=>new Worker(new URL('./draft.worker.ts',import.meta.url),{type:'module'}))
    show(undefined);count(0);set('busy')
    try{
      const result=await tune(spec,async (next,seeds)=>(await Promise.all(seeds.map(async seed=>{
        const both=await crew.ask<Result[]>({spec:next,seed})
        if(crew===team.current)count(matches+=2)
        return both
      }))).flat(),{tell:part=>{if(crew===team.current)show(part)}})
      if(crew!==team.current)return
      show(result);set('done')
    }catch(problem){
      if(crew===team.current)set(problem instanceof Error&&problem.message==='stopped'?'stopped':'failed')
    }finally{crew.stop()}
  }
  const good=found&&found.length==='fine'&&!found.uneven
  return <div className="rs-box">
    <h3>Find better settings</h3>
    <p>Bots play hundreds of matches on this device. Then you get settings with which matches end in time and no hero is far too strong or too weak. It uses no AI and no coins.</p>
    {state==='busy'?<div className="rs-busy"><p role="status"><Bot aria-hidden="true"/><span>{played} bot matches played</span></p><button onClick={()=>team.current?.stop()}><Square aria-hidden="true"/>Stop</button></div>:
      <div className="rd-tools"><button data-testid="balance-suggest" onClick={()=>void start()}><Bot aria-hidden="true"/>{found?'Look again':'Find settings'}</button></div>}
    {state==='failed'&&<p role="alert">The bot matches stopped. Close other heavy pages and try again.</p>}
    {state==='stopped'&&<p role="status">Stopped. What was found so far stays here.</p>}
    {found&&<div className="rs-now">
      <p className={found.length==='fine'?'rs-good':'rs-bad'}>{found.length==='fine'?<Check aria-hidden="true"/>:<TriangleAlert aria-hidden="true"/>}
        <span>{found.length==='long'?'Only '+percent(found.now.ends)+'% of the matches end before the time limit.':found.length==='short'?'Matches are over very soon.':percent(found.now.ends)+'% of the matches end before the time limit.'} A match takes about {clock(found.now.seconds)}.</span></p>
      {found.heroes.length>1&&<><p className={found.uneven?'rs-bad':'rs-good'}>{found.uneven?<TriangleAlert aria-hidden="true"/>:<Check aria-hidden="true"/>}
        <span>{found.uneven?'Some heroes are much stronger than others. This is how often a team wins with them:':'The heroes are about equally strong. This is how often a team wins with them:'}</span></p>
        <Edges spec={spec} heroes={found.before??found.heroes}/></>}
    </div>}
    {found?.offers.map(one=><article key={one.way} data-testid={'offer-'+one.way}>
      <h4>{ways[one.way]}</h4>
      <ul>{one.changes.map(({who,label,from,to,unit})=><li key={(who??'')+label}><span>{who?<><bdi translate="no">{who}</bdi><small>{label}</small></>:label}</span><b translate="no">{from+(unit??'')} → {to+(unit??'')}</b></li>)}</ul>
      {one.heroes?<><p>Then a team wins this often with them:</p><Edges spec={one.spec} heroes={one.heroes}/></>:
        <p>{percent(one.length.ends)}% of the matches end before the time limit. A match takes about {clock(one.length.seconds)}.</p>}
      <button onClick={()=>use(one.spec)}>Use these settings<ArrowRight aria-hidden="true"/></button>
    </article>)}
    {state==='done'&&found&&(good?<p>Nothing needs to change.</p>:!found.offers.length&&<p>No setting made it clearly better. Change a rule or a hero by hand, or ask in Chat, and look again.</p>)}
    {found&&<small>Bots are not people. Let friends play a match before you publish.</small>}
  </div>
}
