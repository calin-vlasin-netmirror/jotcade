import type {Outcome,Play,Tester} from '../bases/level'
import type {CreativeProject} from './types'

type Job={message:{project:CreativeProject;base:string;tester?:Tester};done:(answer:unknown)=>void;fail:(reason:Error)=>void}
const patience=90_000
/** Test players on several processor cores. `played` hears about every game that is over. */
export function robots(base:string,played:()=>void):Play&{stop:()=>void}{
  const cores=typeof navigator==='undefined'?2:navigator.hardwareConcurrency||2,most=Math.max(1,Math.min(4,cores-1))
  const waiting:Job[]=[],team:{worker:Worker;job?:Job;clock?:ReturnType<typeof setTimeout>}[]=[]
  let over=false
  function stop(reason=new Error('stopped')){
    over=true
    for(const {worker,job,clock} of team){clearTimeout(clock);worker.terminate();job?.fail(reason)}
    for(const job of waiting.splice(0))job.fail(reason)
    team.length=0
  }
  function next(){
    if(over)return
    while(waiting.length){
      let player=team.find(one=>!one.job)
      if(!player){
        if(team.length>=most)return
        const one:typeof team[number]={worker:new Worker(new URL('./level.worker.ts',import.meta.url),{type:'module'})}
        one.worker.onmessage=({data})=>{
          const {job}=one
          clearTimeout(one.clock);one.job=undefined
          if(data===null){stop(new Error('A test game stopped.'));job?.fail(new Error('A test game stopped.'));return}
          job?.done(data);next()
        }
        one.worker.onerror=one.worker.onmessageerror=()=>stop(new Error('A test game stopped.'))
        team.push(player=one)
      }
      const job=player.job=waiting.shift()!
      player.clock=setTimeout(()=>stop(new Error('A test game took too long.')),patience)
      player.worker.postMessage(job.message)
    }
  }
  const ask=<T>(message:Job['message'])=>new Promise<T>((done,fail)=>{
    if(over){fail(new Error('stopped'));return}
    waiting.push({message,done:done as Job['done'],fail})
  })
  return {
    stop:()=>stop(),
    async games(project,testers){
      const all=testers.map(tester=>ask<Outcome>({project,base,tester}).then(run=>{played();return run}))
      next()
      return Promise.all(all)
    },
    async idle(project){const one=ask<boolean>({project,base});next();return one},
  }
}
