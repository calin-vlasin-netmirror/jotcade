import {createFree} from '../../src/creative/free/game'
import type {CreativeProject} from '../../src/creative/types'
import {route} from '../../src/creative/probes'

// A successful logical transition can leave its visual subject behind. Measure
// unique actors at every tick of short winning paths. Never infer identity when
// instances are duplicated, appear partway through, or change their kind.
export function motionTrace(project:CreativeProject,actions:string){
  const trial=route(project,actions)
  if(!trial)return []
  const sim=createFree(project)
  const subjects=new Map<string,{origin:number[];travel:number}>()
  let work=0
  function collect(){
    const frame=sim.frame()
    work+=sim.drawCost()+frame.commands.length*12
    const seen=new Map<string,number[]|null>()
    for(const {op,args} of frame.commands){
      if(op!=='model'&&op!=='sprite')continue
      const name=String(args[0])
      if(!/^[A-Za-z0-9_-]{1,32}$/.test(name))continue
      const pos=args.slice(1,op==='model'?4:3).map(Number)
      seen.set(name,seen.has(name)?null:pos)
      if(!frame.tick)subjects.set(name,{origin:pos,travel:0})
    }
    for(const [name,subject] of subjects){
      const coords=seen.get(name)
      if(!coords||coords.length!==subject.origin.length)subjects.delete(name)
      else subject.travel=Math.max(subject.travel,Math.hypot(...coords.map((x,i)=>x-subject.origin[i])))
    }
  }
  collect()
  for(const {bits,duration} of trial.steps){
    for(let i=0;i<duration&&sim.state.status==='running';i++){
      if(!subjects.size||work>=1_200_000)return []
      work+=sim.step(bits)
      collect()
    }
  }
  if(sim.state.status!=='won'||work>=1_200_000)return []
  return [...subjects].slice(0,12).map(([name,{travel}])=>({name,stationary:travel===0}))
}
