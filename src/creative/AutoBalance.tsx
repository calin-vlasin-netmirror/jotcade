import {useEffect,useMemo,useRef,useState} from 'react'
import {ArrowRight,Bot,Check,Play,Square,TriangleAlert} from 'lucide-react'
import {aims,balance,baseOf,crowds,winners,type Aim,type Balancing,type Crowd,type Share} from '../bases/level'
import {Modal} from '../ui'
import {robots} from './robots'
import type {CreativeProject} from './types'
import './auto-balance.css'

const wishes:Record<Aim,[name:string,hint:string]>={easy:['Easy','Almost everybody wins'],normal:['Normal','Three of four win'],hard:['Hard','Half of them win']}
const names:Record<Crowd,string>={beginner:'Beginners',average:'Average players',good:'Good players'}
const clock=(seconds:number)=>Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0')
const total=(share:Share)=>crowds.reduce((sum,who)=>({won:sum.won+share[who].won,games:sum.games+share[who].games}),{won:0,games:0})

function Winners({share}:{share:Share}){
  return <div className="ab-winners">{crowds.map(who=>{
    const {won,games}=share[who]
    return <div key={who}><span>{names[who]}</span><i aria-hidden="true"><b style={{width:100*won/games+'%'}}/></i><small>{won} of {games} win</small></div>
  })}</div>
}
const wished=(project:CreativeProject):Aim=>{
  const level=/"level":"(easy|normal|hard)"/.exec(project.scripts[0].source.split('\n',1)[0])?.[1]
  return level as Aim|undefined??'normal'
}

/** Test players try the game many times, then settings are offered that make it as hard as wanted. */
export default function AutoBalance({project,close,preview}:{project:CreativeProject;close:()=>void;preview:(next:CreativeProject)=>void}){
  const base=baseOf(project)!,[aim,want]=useState<Aim>(()=>wished(project))
  const [found,show]=useState<Balancing>(),[played,count]=useState(0),[state,set]=useState<'ready'|'busy'|'done'|'stopped'|'failed'>('ready')
  const team=useRef<ReturnType<typeof robots>>(undefined)
  useEffect(()=>()=>team.current?.stop(),[])
  async function start(goal:Aim){
    team.current?.stop()
    let games=0
    const crew=team.current=robots(base,()=>{if(crew===team.current)count(++games)})
    want(goal);show(undefined);count(0);set('busy')
    try{
      const result=await balance(project,goal,crew,{tell:part=>{if(crew===team.current)show(part)}})
      if(crew!==team.current)return
      show(result);set('done')
    }catch(problem){
      if(crew===team.current)set(problem instanceof Error&&problem.message==='stopped'?'stopped':'failed')
    }finally{crew.stop()}
  }
  const verdict=useMemo(()=>{
    if(!found)return
    if(found.fits)return {good:true,text:'It is as hard as you want it.'}
    if(found.idle)return {good:false,text:'Somebody who does nothing wins too.'}
    return {good:false,text:winners(found.now)>aims[aim]?'It is easier than you want it.':'It is harder than you want it.'}
  },[found,aim])
  return <Modal title="Balance the game" close={close}>
    <div className="auto-balance">
      <p>Test players play your game many times: beginners, average and good ones. Then you get settings that make it as hard as you want. It uses no AI and no coins.</p>
      <h3 id="ab-wish">How hard should it be?</h3>
      <div className="ab-wishes" role="group" aria-labelledby="ab-wish">{(Object.keys(aims) as Aim[]).map(one=>
        <button key={one} aria-pressed={one===aim} disabled={state==='busy'} onClick={()=>{if(one!==aim){want(one);show(undefined);set('ready')}}}><b>{wishes[one][0]}</b><small>{wishes[one][1]}</small></button>)}</div>
      {state==='busy'?<div className="ab-busy"><p role="status"><Bot aria-hidden="true"/><span>{played} test games played</span></p><button onClick={()=>team.current?.stop()}><Square aria-hidden="true"/>Stop</button></div>:
        <button className="primary" onClick={()=>void start(aim)}><Play aria-hidden="true"/>{found?'Play again':'Start the test games'}</button>}
      {state==='failed'&&<p role="alert">The test games stopped. Close other heavy pages and try again.</p>}
      {state==='stopped'&&<p role="status">Stopped. What was found so far stays here.</p>}
      {found&&verdict&&<section aria-label="As it is now">
        <h3>As it is now</h3>
        <Winners share={found.now}/>
        <p className={verdict.good?'ab-good':'ab-bad'}>{verdict.good?<Check aria-hidden="true"/>:<TriangleAlert aria-hidden="true"/>}<span>{verdict.text}</span></p>
        <small>A game takes about {clock(found.now.seconds)}.</small>
        {base==='puzzle'&&<small>The test players know the answers of the puzzles. They show whether time and moves are enough, not how hard the puzzles are.</small>}
      </section>}
      {found&&!found.fits&&<section aria-label="Settings to try">
        <h3>Settings to try</h3>
        {found.proposals.map(one=>{
          const {won,games}=total(one.share)
          return <article key={one.way} className="ab-way">
            <h4>{one.label}</h4>
            <ul>{one.changes.map(({key,label,unit,from,to})=><li key={key}><span>{label}</span><b translate="no">{from+(unit??'')} → {to+(unit??'')}</b></li>)}</ul>
            <Winners share={one.share}/>
            <p>{won} of {games} win. A game takes about {clock(one.share.seconds)}.</p>
            {!one.close&&<small>These settings do not get any closer to what you want.</small>}
            <button className="primary" onClick={()=>preview(one.project)}>Preview changes<ArrowRight aria-hidden="true"/></button>
          </article>
        })}
        {!found.proposals.length&&(state==='busy'?<p role="status">Trying other settings…</p>:
          <p>No setting of this game changes enough. Ask in Chat for other enemies, rules or levels, or change the map by hand.</p>)}
      </section>}
      {found&&<small>Test players are not people. Let a friend play before you publish.</small>}
    </div>
  </Modal>
}
