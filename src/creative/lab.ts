import type {CreativeProject} from './types'
import {inputs,parseInteraction,runInteractions,type InteractionResult} from './interactions'
import {localCheck,playRecording,type LocalCheck as Interaction} from './recording'
import type {FreeFrame} from './free/api'
import {framingNotes} from './framing'
import {HZ} from './tape'

export type Sample={frame:FreeFrame;keys:number;point?:{x:number;y:number}}
export type Row=InteractionResult & {check:Interaction;status?:FreeFrame['status'];score?:number;frames:Sample[]}
export type Report={rows:Row[];notes:string[];source:'saved'|'warmup'|'custom'|'pinned'}
export type Job={project:CreativeProject;custom?:Interaction;summary?:boolean;pins?:Interaction[]}

const prefix='// @jotcade-composition-v1 '
// Only read declarative checks. Neither labels nor test results in a project
// are evidence. Every test uses the actual program in a new, isolated VM.
export function storedChecks(project:CreativeProject){
  const line=project.scripts[1]?.source.split('\n',1)[0]
  if(!line?.startsWith(prefix))return
  try{
    const raw:unknown=JSON.parse(line.slice(prefix.length))
    if(raw&&typeof raw==='object'&&'tests' in raw&&Array.isArray(raw.tests)&&raw.tests.length>0&&raw.tests.length<=4){
      const tests=raw.tests.map(parseInteraction)
      if(tests.every((x):x is Interaction=>!!x))return tests
    }
  }catch{/* A hand-edited header may have stopped being valid JSON. */}
}
const warmup:Interaction={actions:'wait '+HZ,field:'running',op:'eq',value:1}
export function runLab({project,custom,summary,pins}:Job):Report{
  if(!project.format)throw Error('Unsupported format')
  const saved=custom?undefined:storedChecks(project)
  const selected=custom?localCheck(custom):undefined
  if(custom&&!selected)throw Error('Invalid test')
  const pinned=pins?.map(localCheck)
  if(pinned&&(!pinned.length||pinned.length>4||!pinned.every(x=>!!x)||custom))throw Error('Invalid local checks')
  const tests=(pinned as Interaction[]|undefined)??(selected?[selected]:saved??[warmup])
  const notes=new Set<string>()
  const batches=tests.map(()=>({frames:[] as Sample[],size:0,last:undefined as Sample|undefined}))
  const observe=(frame:FreeFrame,index:number,keys:number,bits?:number)=>{
    const batch=batches[index]
    if(!frame.tick&&!index)for(const note of framingNotes(frame.commands))notes.add(note)
    const point=(keys&128)&&bits!==undefined?{x:Math.round(((bits>>8)&255)*960/255),y:Math.round(((bits>>16)&255)*540/255)}:undefined
    batch.last={frame,keys,...(point?{point}:{})}
    if(summary)return
    // Sample the same ticks as the server. Preserve the start and the last
    // observation even with large scenes, keeping history bounded per check.
    if(batch.frames.length>=40||batch.size>360000)return
    batch.size+=JSON.stringify(frame).length
    batch.frames.push(batch.last)
  }
  // Local clips stay separate from AI checks, which use the server's shared
  // work budget and command parser, including when rerun before publishing.
  const indices=tests.flatMap((test,i)=>test.clip?[]:[i])
  const simulated=runInteractions(project,indices.map(i=>tests[i]),undefined,undefined,
    (frame,index,mask,bits)=>observe(frame,indices[index],mask,bits))
  const results=tests.map((test,i)=>test.clip?
    playRecording(project,test.clip,(frame,mask,bits)=>observe(frame,i,mask,bits)):simulated.shift()!)
  const rows=results.map((r,i)=>{
    const {frames,last}=batches[i]
    if(!summary&&last&&frames.at(-1)!==last)frames.push(last)
    const final=last?.frame.tick===r.ticks?last.frame:undefined
    return {...r,check:tests[i],frames,score:final?.score,status:final?.status}
  })
  return {source:pinned?'pinned':selected?'custom':saved?'saved':'warmup',rows,notes:[...notes]}
}

const labels=['←','→','↑','↓','Space','E','Q','Tap']
export function showKeys(mask:number){return labels.filter((_,i)=>mask&(1<<i)).join(' + ')||'Wait'}
export function moveList(actions:string){
  if(!inputs(actions))return actions
  return actions.split(';').map(move=>{
    const [name,n,m]=move.trim().toLowerCase().split(/ +/)
    if(name==='tap')return 'Tap ('+n+', '+m+')'
    const step=inputs(move)![0]
    return showKeys(step.bits&255)+(step.duration>1?' '+(step.duration/HZ).toFixed(2)+'s':'')
  }).join(' · ')
}
export function friendlyField(raw:string){
  const name=raw.replace(/^s\./,'').replace(/\[(\d+)\]/g,(_,n)=>' #'+(Number(n)+1))
    .replaceAll('.',' · ').replace(/_/g,' ').replace(/([a-z])([A-Z])/g,(_,a,b)=>a+' '+b.toLowerCase()).trim()
  return name.charAt(0).toUpperCase()+name.slice(1)
}

export function goal(test:Interaction){
  if(test.clip)return 'Replay · '+test.clip.status+' · '+test.clip.score+' pts'
  if(['running','won','lost'].includes(test.field)&&test.op==='eq'&&test.value===1)
    return test.field==='won'?'Reach victory':test.field==='lost'?'Reach defeat':'Stay in play'
  const names=new Map([['score','Score'],['stage','Stage']])
  return (names.get(test.field)??friendlyField(test.field))+' '+({eq:'=',gt:'>',gte:'≥',lt:'<',lte:'≤'})[test.op]+' '+test.value
}
export function labSummary(report:Report){
  const passed=report.rows.filter(r=>r.passed).length
  if(report.source==='warmup')return passed?'Opening runs for one second':'Review the opening second'
  return passed+' of '+report.rows.length+' checks passed'
}
export function repairRequest(row:Row){
  if(row.check.clip||row.passed||!row.status||!/^(Observed |Missing numeric)/.test(row.outcome))return
  return 'Reproduce this from spawn at 30 ticks per second. Inputs in order: '+row.actions+
    '. Expected '+goal(row.check)+(row.field.startsWith('s.')?' ('+row.field+')':'')+'. At tick '+row.ticks+' the game was '+row.status+' with score '+row.score+
    '. '+row.outcome+' Fix the rule behind the mismatch and test that sequence again. Keep the other mechanics intact.'
}

export function describeReport(report:Report){
  return [
    labSummary(report),
    ...report.rows.map(({check,actions,outcome,ticks,status,score,passed})=>
      (passed?'PASS':'REVIEW')+' · '+goal(check)+' · '+actions+' · '+ticks+' ticks · '+(status??'incomplete')+
      (score===undefined?'':' · score '+score)+' · '+outcome),
    ...report.notes,
  ].join('\n')
}
