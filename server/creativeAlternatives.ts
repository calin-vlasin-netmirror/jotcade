import {inputs,parseInteraction,runInteractions,type Interaction,type InteractionResult} from '../src/creative/interactions'
import {createFree} from '../src/creative/free/game'
import {HZ} from '../src/creative/tape'
import type {CreativeProject} from '../src/creative/types'
import type {CreativeProbe} from './creativeProbe'
import type {Trial} from './creativeScenarios'

// A builder sometimes treats stage as a timer, even though only stage(n)
// changes it. A deadline, a creator check or an existing game is binding.
export function fixedStageTiming(brief:string){
  const text=brief.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase()
  return /\b(?:ticks?|frames?|cadre|seconds?|secs?|secund\w*|minut\w*|time\w*|exact\w*|within|deadline|after|dupa|cel mult|at most|wait|idle|fara (?:input|comenzi)|asteapta|automat\w*)\b|\d\s*(?:ms|s|m|ticks?|sec\w*)\b|\d:\d/.test(text)
}

export function stageDiagnosis(project:CreativeProject,brief:string,tests:Interaction[],results:InteractionResult[],
  frames:{status:string;ticks:number}[]){
  const missed=results.flatMap((r,i)=>r.passed?[]:[i])
  if(missed.length!==1)return
  const index=missed[0],test=tests[index],run=results[index],frame=frames[index]
  if(!test||test.field!=='stage'||!/^wait(?: \d+)?$/i.test(test.actions)||test.actions!==run.actions||
    !['eq','gte'].includes(test.op)||!Number.isInteger(test.value)||test.value<2||test.value>256||
    !run.outcome.startsWith('Observed 1 ')||frame?.status!=='running'||frame.ticks!==run.ticks)return

  // Ignore the assertion itself, which is stored in the dispatch header.
  const usesStage=project.scripts.some(({source},i)=>/\bstage\b/.test(i===1?source.slice(source.indexOf('\n')+1):source))
  if(!usesStage){
    const text=brief.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase()
    if(/\b(?:stage\w*|stagii\w*|stagiu\w*|nivel\w*|level\w*|etap\w*|lumi\w*|lume\w*|worlds?|rounds?|runde\w*|runda|phases?|faze\w*|faza|tranzit\w*|transition\w*)\b/.test(text))return
    return {index,absent:true}
  }
  // Locate an actual crossing, not an arbitrary longer timeout. The result
  // is only evidence. Accepting it still requires review and a drawn replay.
  try{
    const sim=createFree(project)
    let cost=0
    for(let tick=1;tick<=600&&sim.state.status==='running'&&cost<1_000_000;tick++){
      cost+=sim.step()
      if(sim.currentStage()===test.value)return {index,absent:false,actions:'wait '+tick}
    }
  }catch{/* A failed probe can never authorize a change. */}
}

// A guessed, nonexistent transition may only be replaced by a stronger
// end-to-end player proof. An automatic win is not a player proof.
export function playerVictory(project:CreativeProject,test:Interaction,run:InteractionResult,probe:{ticks:number;runs:number}){
  if(!run.passed||test.field!=='won'||test.op!=='eq'||test.value!==1||!run.ticks||
    !inputs(test.actions)?.some(step=>step.bits&255))return false
  const [idle]=runInteractions(project,[{actions:'wait '+run.ticks,field:'won',op:'eq',value:0}])
  probe.ticks+=idle.ticks
  if(idle.ticks)probe.runs++
  return idle.passed
}

// Keep a creator's prescribed route, timing or hands-off challenge binding.
// Story text such as "wolves run after the rabbit" is not a deadline.
export function fixedVictoryRoute(brief:string){
  const text=brief.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase()
  return /\b(?:ticks?|frames?|cadre|seconds?|secs?|secund\w*|minut\w*|deadline|wait|idle|asteapta|exact\w*|hands.off|fara (?:input|comenzi)|without (?:input|controls))\b|\d\s*(?:ms|s|m|ticks?|sec\w*)\b|\d:\d/.test(text)||
    /\b(?:only|just|doar|numai|exclusiv|solely|hold|tine|press|apasa)\s+(?:(?:move|go|the|key|tasta|sageata|arrow|pe|spre|la|apasat|apasata)\s+)*(?:[abcdeqsw]|space(?:bar)?|spatiu|up|down|left|right|sus|jos|stanga|dreapta)\b/.test(text)||
    /\b(?:up|down|left|right|sus|jos|stanga|dreapta|[abc]|space)\s*(?:\d+\b|(?:,?\s*(?:then|apoi)|;)\s*(?:up|down|left|right|sus|jos|stanga|dreapta|[abc]|space)\b)/.test(text)
}

// Preserve the entire active opening and the total input duration. Replace
// part of the final wait with a command demonstrated in another passed run.
function evasions(goal:Interaction,loss:number,others:Interaction[]){
  const steps=inputs(goal.actions)
  if(!steps||steps.length<2||steps.length>6||!/;\s*wait(?: \d+)?$/i.test(goal.actions))return []
  const prefix=steps.slice(0,-1),elapsed=prefix.reduce((sum,s)=>sum+s.duration,0)
  const end=elapsed+steps.at(-1)!.duration
  if(elapsed>24||loss<=elapsed+2||loss>end||!prefix.some(s=>s.bits&255))return []
  const start=goal.actions.slice(0,goal.actions.lastIndexOf(';'))
  const commands=new Set(others.flatMap(t=>t.actions.split(';')).map(c=>c.trim()).filter(c=>
    /^(?:up|down|left|right|[abc])(?:\+(?:up|down|left|right|[abc]))*(?: \d+)?$/i.test(c)))
  const paths:string[]=[]
  for(const lead of [Math.min(12,Math.floor((loss-elapsed)/2)),1]){
    for(const action of [...commands].slice(0,2)){
      const before=loss-lead-elapsed-1,after=end-loss+lead+1-inputs(action)![0].duration
      if(before<1||after<0)continue
      paths.push([start,'wait '+before,action,...(after?['wait '+after]:[])].join(';'))
    }
  }
  return paths
}

// A generated route may stop just because the builder guessed a finish
// time. Preserve all actions and try a release or a continued movement
// within the existing 20-second input window. Never generate new controls.
function continuations(actions:string){
  const steps=inputs(actions)
  if(!steps?.some(s=>s.bits&255))return []
  const extra=20*HZ-steps.reduce((total,s)=>total+s.duration,0)
  if(extra<1)return []
  const commands=actions.split(';').map(s=>s.trim().toLowerCase())
  const last=commands.pop()!
  const variants:string[]=[]
  if(commands.length<15&&!last.startsWith('wait'))variants.push(actions+';wait '+extra)
  const key=last.split(' ')[0]
  if(/^(wait|up|down|left|right)$/.test(key))
    variants.push([...commands,key+' '+(steps.at(-1)!.duration+extra)].join(';'))
  return variants
}

// The general probe's "up" driver starts after a short idle comparison.
// Never infer a replay from its mixed gestures or a global won flag.
export function winningWitness(project:CreativeProject,index:number,tests:Interaction[],results:InteractionResult[],
  frames:{status:string;ticks:number}[],drives:Trial[],probe:CreativeProbe){
  const goal=tests[index],miss=results[index]
  if(!project.format||!goal||goal.field!=='won'||goal.op!=='eq'||goal.value!==1||
    !miss||miss.passed||miss.actions!==goal.actions||!miss.outcome.startsWith('Observed 0 ')||
    tests.length!==results.length||results.some((r,i)=>i!==index&&!r.passed))return
  const paths=results.flatMap((r,i)=>r.passed&&frames[i]?.status==='won'&&frames[i].ticks===r.ticks?[r.actions]:[])
  for(const drive of drives){
    if(drive.won&&drive.result==='observed'&&drive.ticks<=600&&/^up(?:\+a)? \d+$/.test(drive.test.actions))
      paths.push(drive.test.actions.split(' ')[0]+' '+drive.ticks)
  }
  const idle=probe.versusIdle?.tick
  const forward=probe.samples.find(s=>s.input==='up'&&s.status==='won')
  if(idle&&forward&&forward.tick>idle)paths.push('wait '+idle+';up '+(forward.tick-idle))
  if(!paths.length&&frames[index]?.status==='lost'&&frames[index].ticks===miss.ticks)
    paths.push(...evasions(goal,miss.ticks,tests.filter((_,i)=>i!==index)))
  if(frames[index]?.status==='running'&&frames[index].ticks===miss.ticks)
    paths.push(...continuations(goal.actions))
  for(const [i,test] of tests.entries()){
    if(i!==index&&frames[i]?.status==='running'&&frames[i].ticks===results[i].ticks)
      paths.push(...continuations(test.actions))
  }
  // At most one ordinary interaction batch plus an idle comparison. A
  // diagnostic route still needs reviewer approval and a second replay.
  const candidates=[...new Set(paths)].filter(a=>a!==goal.actions&&a.split(';').length<=16)
    .flatMap(actions=>parseInteraction({...goal,actions})??[]).slice(0,4)
  if(!candidates.length)return
  const runs=runInteractions(project,candidates)
  for(const run of runs){
    if(run.ticks)probe.runs++
    probe.ticks+=run.ticks
    if(!run.outcome.startsWith('Observed '))return
  }
  const k=runs.findIndex(r=>r.passed)
  if(k>=0&&playerVictory(project,candidates[k],runs[k],probe))return {index,test:candidates[k],ticks:runs[k].ticks}
}

// Small positive-only diagnostic for a disputed builder guess. A short
// successful witness is useful to the independent reviewer. It is not
// authorization to discard an assertion or to change a creator's controls.
function candidates(original:Interaction){
  const parts=original.actions.split(';')
  if(parts.length<3||parts.length>12||parts.some(v=>/^wait|[+]/.test(v)))return []
  const steps=inputs(original.actions)
  if(!steps||steps.reduce((n,t)=>n+t.duration,0)>48)return []
  const paths=new Set<string>()
  // Keep a final timed hold untouched. Try adjacent transpositions within
  // the discrete prefix only. Never stretch, truncate or move a hold.
  const end=steps.at(-1)!.duration>1?parts.length-1:parts.length
  if(steps.slice(0,-1).some(t=>t.duration!==1))return []
  for(let i=1;i<end;i++){
    const copy=parts.slice()
    copy[i-1]=parts[i]
    copy[i]=parts[i-1]
    paths.add(copy.join(';'))
  }
  if(end===parts.length){
  // A repeated gather/craft command can be one press short. Only extend
  // a demonstrated run of identical discrete presses. No new binding or hold.
  for(let i=1;i<parts.length;i++){
    if(parts[i]===parts[i-1]&&/^[abc]$/.test(parts[i])){
      paths.add([...parts.slice(0,i),parts[i],...parts.slice(i)].join(';'))
    }
  }
  // A generated path sometimes combines a blocked attempt and a valid one.
  // Try distinct items in last-seen and first-seen order, then omit one move.
  paths.add([...new Set(parts)].join(';'))
  paths.add([...new Set(parts.slice().reverse())].reverse().join(';'))
  for(let i=0;i<parts.length;i++)paths.add(parts.filter((_,n)=>n!==i).join(';'))
  // Preserve a final action such as delivery. Try the middle run without
  // redundant edge moves. Never introduce a button or coordinate.
  if(parts.length>=5)paths.add([...parts.slice(1,-2),parts.at(-1)!].join(';'))
  if(parts.length>3)paths.add(parts.slice(2).join(';'))
  }
  paths.delete(original.actions)
  return [...paths].flatMap(actions=>{
    const test=parseInteraction({...original,actions})
    return test?[test]:[]
  }).slice(0,16)
}

export function proposedRoute(project:CreativeProject,tests:Interaction[],results:InteractionResult[]){
  if(!project.format||tests.length!==results.length)return
  // One disputed positive target. Never repair a missed negative test with
  // another route or infer hidden state from a missing field.
  const disputed=results.flatMap((r,i)=>r.passed?[]:[i])
  if(disputed.length!==1)return
  const index=disputed[0],goal=tests[index],observed=results[index]
  if(!observed.outcome.startsWith('Observed ')||goal.actions!==observed.actions||
    goal.op!=='eq'||(goal.field!=='won'&&goal.field!=='score')||goal.value<=0)return
  const choices=candidates(goal)
  for(let i=0;i<choices.length;i+=4){
    const batch=choices.slice(i,i+4)
    const states:string[]=[]
    const runs=runInteractions(project,batch,undefined,undefined,(frame,k)=>{states[k]=frame.status})
    for(const [k,r] of runs.entries()){
      if(!r.outcome.startsWith('Observed '))return
      if(!r.passed||states[k]!=='won')continue
      return {index,test:batch[k],ticks:r.ticks}
    }
  }
}
