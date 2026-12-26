import type {CreativeProject} from './types'
import {createFree,packFree} from './free/game'
import {inputs} from './interactions'

export type Probe={actions:string;ticks:number;result:'changed'|'same'|'fault'|'budget';score:number;status:string}
export type Trial={project:CreativeProject;steps:NonNullable<ReturnType<typeof inputs>>}
export function route(project:CreativeProject,actions:unknown):Trial|undefined{
  if(!project.format||typeof actions!=='string'||!/^[a-z0-9+; ]{1,140}$/.test(actions))return
  const steps=inputs(actions)
  if(!steps||!steps.some(s=>s.bits!==packFree(0))||steps.reduce((t,s)=>t+s.duration,0)>160)return
  return {project,steps}
}

// Compare visible output at matching ticks against an independent idle run.
// A surviving game or a different random animation alone is not a pass.
export function probe(project:CreativeProject,actions:unknown,maxWork=1_600_000):Probe|undefined{
  const trial=route(project,actions)
  if(!trial)return
  const info:Probe={actions:String(actions),ticks:0,result:'same',score:0,status:'running'}
  let cost=0
  try{
    const sim=createFree(project),idle=createFree(project)
    let changed=false
    for(const {bits,duration} of trial.steps){
      for(let i=0;i<duration;i++){
        if(cost>=maxWork)return {...info,result:'budget'}
        cost+=sim.step(bits)
        info.ticks++
        info.score=sim.state.score
        info.status=sim.state.status
        if(!changed&&idle.state.status==='running')cost+=idle.step(packFree(0))
        {
          const frame=sim.frame()
          cost+=sim.drawCost()+frame.commands.length*12
          if(!changed){
            const other=idle.frame()
            cost+=idle.drawCost()+other.commands.length*12
            changed=frame.status!==other.status||frame.score!==other.score||JSON.stringify(frame.commands)!==JSON.stringify(other.commands)
          }
        }
        if(changed)info.result='changed'
        if(info.status!=='running')return info
      }
    }
    return info
  }catch{return {...info,result:'fault'}}
}
export function probeTap(project:CreativeProject){
  // Prefer a visible button (a labeled rectangle) over an arbitrary point.
  const commands=createFree(project).frame().commands
  const labels=commands.filter(c=>c.op==='text')
  for(const {op,args} of commands)if(op==='rect'){
    const [x,y,w,h]=args.map(Number)
    if(w<44||h<30||w>350||h>130||x<0||y<0||x+w>960||y+h>540)continue
    if(labels.some(({args:[,a,b]})=>Number(a)>x&&Number(a)<x+w&&Number(b)>y&&Number(b)<y+h))
      return 'tap '+Math.round(x+w/2)+' '+Math.round(y+h/2)
  }
  return 'tap 480 270'
}
export function probeSummary(p:Probe){
  const detail=p.result==='fault'?'runtime error':p.result==='budget'?'simulation budget reached':p.result==='same'?'no visible difference from idle':'different from idle'
  return p.actions+' · '+p.ticks+' ticks · '+p.status+' · '+p.score+' pts · '+detail
}
