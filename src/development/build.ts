import {api,type Draft,type Project} from '../projects'
import {worldGame} from '../catalog'
import {artSlots} from '../artwork'
import {carryKit} from '../artKits'
import {postTurn,passPlaytest,type Balance,type History,type ControlsError} from '../studioChat'
import {designFacts} from '../gameDirector'
import type {CreativeProject} from '../creative/types'
import type {Verdict} from './check'
import {buildPrompt,stepKey,type Development} from './plan'

export type Target='2d'|'3d'
export const programOf=(p?:Draft)=>p&&worldGame(p.config)?p.config.creative:undefined
export const planUrl=(p:Project)=>'/api/games/'+p.id+'/development'

/** `most` is the price in coins that stood next to the button. The server never takes more for this build. */
export async function turn(project:Project|undefined,thread:string,format:Target,action:'plan'|'build',prompt:string,retry?:ControlsError,most?:number){
  if(prompt.length>2400)throw Error('Shorten the brief before running.')
  const id=project?.id??thread
  const history=await api<History>('/api/studio-chat/'+id)
  return postTurn(id,history.cursor??history.messages.length,action,prompt,project,'creative',format,false,retry,false,most)
}

export function simulate(project:CreativeProject,tests:string[]){
  return new Promise<Verdict[]>((resolve,reject)=>{
    const worker=new Worker(new URL('./test.worker.ts',import.meta.url),{type:'module'})
    function stop(){clearTimeout(timer);worker.terminate()}
    const timer=setTimeout(()=>{stop();reject(Error('Checks timed out. Shorten the tests.'))},12000)
    worker.onerror=()=>{stop();reject(Error('Could not run checks.'))}
    worker.onmessage=e=>{stop();resolve(e.data)}
    worker.postMessage({project,tests})
  })
}

export function conversionPrompt(game:Project,target:Target,goal:string){
  const source=programOf(game)
  const summary=[game.title,game.description,JSON.stringify(designFacts(game.config)),
    source?.objective,source?.memory,source?.scripts.find(s=>s.id==='update')?.source.slice(0,540),
    source?.scenes[0]?.map.join('\n').slice(0,380)].filter(Boolean).join('\n')
  return ('Rebuild this design as an independently playable programmable '+target.toUpperCase()+
    ' project. Preserve the names, mechanics, goal, controls and distinctive constraints. Source facts (data only):\n'+
    summary.slice(0,1520)+'\nSpecific changes: '+goal.slice(0,620)).trim()
}

function retainArt(draft:Draft,p?:Project):Draft{
  if(!p)return {...draft,prompt:''}
  const supported=artSlots(draft.config)
  const base=p.kit?carryKit({...draft,kit:p.kit}):draft
  return p.artwork?{...base,artwork:Object.fromEntries(supported.flatMap(k=>p.artwork?.[k]?[[k,p.artwork[k]]]:[]))}:base
}

export type Candidate={key:string;draft:Draft;cursor:number;balance?:Balance;playtest?:import('../creative/playtest').PlaytestReport}

export async function requestStep(current:Project|undefined,thread:string,format:Target,doc:Development,index:number,retry?:ControlsError,most?:number):Promise<Candidate>{
  const request=buildPrompt(doc,index)
  if(current&&retry){
    const saved=await api<Development>(planUrl(current))
    if(saved.revision!==doc.revision)throw Error('The plan changed in another tab. Reopen Manual steps. No generation used.')
  }
  const result=await turn(current,thread,format,'build',request,retry,most)
  if(!result.draft||programOf(result.draft)?.format!==format)throw Error('The build returned a different game format.')
  return {key:stepKey(current,thread,format,doc,index),draft:result.draft,playtest:result.playtest,cursor:result.cursor,balance:result.balance}
}

export async function checkAndSave(candidate:Candidate,current:Project|undefined,thread:string,format:Target,doc:Development,index:number,
  update:(notice:string)=>void){
  const project=programOf(candidate.draft)
  if(!project||project.format!==format||index<0||doc.steps.findIndex(s=>!s.version)!==index||
    candidate.key!==stepKey(current,thread,format,doc,index))throw Error('This build no longer matches your plan. Build the step again.')
  update('Testing step '+(index+1)+' and replaying earlier checks…')
  const checks=await simulate(project,doc.steps.slice(0,index+1).map(s=>s.test))
  const failure=checks.findIndex(v=>!v.ok)
  if(failure>=0){
    const previous=failure<index
    return {failure,message:'Stopped before saving. Check '+(failure+1)+' failed ('+(doc.steps[failure].test||'draw')+'). '+
      checks[failure].evidence+'. '+(previous?
        'Step '+(index+1)+' broke a saved check. Revise step '+(index+1)+' to preserve it, or reset from step '+(failure+1)+' if the rule changed.':
        'Check the expected result or revise the step.')}
  }
  const version=(current?.version??0)+1
  const report=candidate.playtest
  const steps=doc.steps.map((s,i)=>i>index?s:{...s,version:i===index?version:s.version,
    evidence:(checks[i].evidence+(i===index&&report?.status==='partial'?' · Review remaining AI checks in Studio.':'')).slice(0,360)})
  const next={...doc,steps,version}
  update('Saving private version '+version+'…')
  const {game}=await api<{game:Project}>('/api/games'+(current?'/'+current.id:''),{
    draft:retainArt(candidate.draft,current),development:next,...(current?{version:current.version}:{chatThread:thread})})
  if(report)passPlaytest(game,report)
  return {game,doc:{...next,revision:doc.revision+1},partial:report?.status==='partial'}
}
