import type {FreeFrame} from './free/api'
import {createFree,packFree,type FreeSnapshot} from './free/game'
import type {CreativeProject} from './types'
import {HZ} from './tape'

const operators={eq:'=',gte:'>=',lte:'<=',gt:'>',lt:'<'}
export type Interaction={actions:string;field:string;op:keyof typeof operators;value:number}
export type InteractionResult={ticks:number;actions:string;field:string;outcome:string;passed:boolean}
type Mismatch={status:'running'|'won'|'lost';late:boolean}
const properties={
  actions:{type:'string',pattern:'^[A-Za-z0-9+; ]{1,200}$'},
  field:{type:'string',pattern:'^[A-Za-z0-9_.\\[\\]]{1,80}$'},
  op:{type:'string',enum:Object.keys(operators)},value:{type:'number'},
}
export const interactionSchema={type:'object',properties,required:Object.keys(properties),additionalProperties:false}

const keys=['left','right','up','down','a','b','c']
const maxTicks=20*HZ,maxWork=3_000_000
type Step={bits:number;duration:number;partial?:boolean}
export function inputs(actions:string){
  const steps:Step[]=[]
  const parts=actions.toLowerCase().split(';')
  if(parts.length>32)return
  let total=0
  for(const part of parts){
    const command=part.trim()
    const tap=command.match(/^tap +(\d{1,3}) +(\d{1,3})$/)
    if(tap){
      const x=Number(tap[1]),y=Number(tap[2])
      if(x>=960||y>=540)return
      steps.push({bits:packFree(128,x,y),duration:1,partial:true},{bits:packFree(0,x,y),duration:1})
      total+=2
      continue
    }
    const hold=command.match(/^([a-z]+(?:\+[a-z]+)*)(?: +(\d{1,3}))?$/)
    if(!hold)return
    const duration=Number(hold[2]??1)
    if(!duration)return
    let mask=0
    if(hold[1]!=='wait')for(const key of hold[1].split('+')){
      const index=keys.indexOf(key)
      if(index<0||(mask&(1<<index)))return
      mask|=1<<index
    }
    // A repeated discrete action is two presses, whereas a single timed
    // command is a hold. Include the physical release in the time budget.
    const previous=steps.at(-1)
    if(duration===1&&previous?.duration===1&&previous.bits===packFree(mask)&&[16,32,64].includes(mask)){
      steps.push({bits:packFree(0),duration:1,partial:true})
      total++
    }
    steps.push({bits:packFree(mask),duration})
    total+=duration
  }
  if(total<=maxTicks)return steps
}

const metrics=['score','stage','won','lost','running']
function validField(field:string){
  if(metrics.includes(field))return true
  if(!/^s\.[a-zA-Z_]\w*(?:\.[a-zA-Z_]\w*|\[(?:0|[1-9]\d{0,3})\])*$/.test(field))return false
  const path=field.split(/[.[]/)
  return path.length<=25&&path.every(k=>k!=='prototype'&&!Object.hasOwn(Object.prototype,k))
}
function scalar(n:unknown):n is number{
  return typeof n==='number'&&Number.isFinite(n)&&Math.abs(n)<=Number.MAX_SAFE_INTEGER
}

export function parseInteraction(raw:unknown):Interaction|undefined{
  if(!raw||typeof raw!=='object'||Array.isArray(raw)||Object.keys(raw).length!==4||
    !interactionSchema.required.every(k=>Object.hasOwn(raw,k)))return
  const {actions,field,op,value}=raw as Interaction
  if(typeof actions!=='string'||actions.length>200||/[^A-Za-z0-9+; ]/.test(actions)||!inputs(actions)||
    typeof field!=='string'||field.length>80||!validField(field)||
    typeof op!=='string'||!Object.hasOwn(operators,op)||!scalar(value))return
  return {actions:actions.trim(),field,op,value}
}

// Snapshot objects and arrays live in a table. The one-element reference
// wrappers and the optional world directory must never appear as game values.
function gameRow(snapshot:FreeSnapshot){
  const rows=snapshot.rows
  let row=rows[0]
  if(snapshot.hasWorld){
    if(Array.isArray(row)||!Array.isArray(row.game))return
    row=rows[row.game[0]]
  }
  return row
}
export function readState(snapshot:FreeSnapshot,field:string){
  const rows=snapshot.rows
  let row=gameRow(snapshot)
  const path=field.slice(2).replace(/\[/g,'.').replace(/\]/g,'').split('.')
  for(const [index,key] of path.entries()){
    if(!row||!Object.hasOwn(row,key))return
    const value=Array.isArray(row)?key==='length'?row.length:row[Number(key)]:row[key]
    if(index===path.length-1)return typeof value==='boolean'?Number(value):scalar(value)?value:undefined
    if(!Array.isArray(value))return
    row=rows[value[0]]
  }
}

export function compare(actual:number,op:Interaction['op'],target:number){
  switch(op){
    case 'eq':return actual===target
    case 'gte':return actual>=target
    case 'lte':return actual<=target
    case 'gt':return actual>target
    case 'lt':return actual<target
  }
}

// Private repair evidence. Only retain the checked scalars. For status-only
// checks, consider short top-level counters and reveal at most two deltas.
function traceValues(snapshot:FreeSnapshot,fields:string[]){
  const values=new Map<string,number>()
  if(fields.length){
    for(const key of fields){
      const n=readState(snapshot,key)
      if(n!==undefined)values.set(key,n)
    }
  }else{
    const row=gameRow(snapshot)
    if(row&&!Array.isArray(row))for(const key of Object.keys(row).slice(0,64)){
      if(!/^[a-zA-Z]\w{0,19}$/.test(key)||!validField('s.'+key)||
        /passw|secret|auth|token|private|phone|email|userid|cookie|credential|seed/i.test(key))continue
      const n=row[key]
      if(scalar(n)||typeof n==='boolean')values.set('s.'+key,Number(n))
    }
  }
  return values
}
function repairTrace(sim:ReturnType<typeof createFree>,field:string,fields:string[]){
  const notes:string[]=[]
  // Sampling must never fail a valid run, even during a transient state
  // that is not serializable until the next VM checkpoint.
  const sample=()=>{
    try{return traceValues(sim.snapshot(),fields)}catch{return new Map<string,number>()}
  }
  let previous=sample()
  function record(group:number,snapshot?:FreeSnapshot){
    const values=snapshot?traceValues(snapshot,fields):sample()
    const {tick,score,status}=sim.state
    const changes:string[]=[]
    for(const [key,value] of values){
      const before=previous.get(key)
      if(before!==undefined&&before!==value)changes.push(key+'='+before+'→'+value)
      if(changes.length>=2)break
    }
    previous=values
    notes.push([group+'@'+tick,status,'score='+score,...changes].join(' '))
  }
  return {record,finish(group:number,snapshot:FreeSnapshot){
    record(group,snapshot)
    const prefix=field+' group@tick: '
    while(notes.length>1&&prefix.length+notes.join('; ').length>360)notes.shift()
    return (prefix+notes.join('; ')).slice(0,360)
  }}
}

// Use ordinary player input on a fresh simulation per check. No test can
// write state, inject commands, or reuse progress from an earlier check.
export function runInteractions(project:CreativeProject,checks:Interaction[],onWin?:()=>void,onMismatch?:(note:string,detail:Mismatch)=>void,
  observe?:(frame:FreeFrame,checkIndex:number,mask:number,bits?:number)=>void,
  observeEnd?:(snapshot:FreeSnapshot,checkIndex:number)=>void):InteractionResult[]{
  let work=0
  const tests=checks.slice(0,4).map(parseInteraction)
  const fields=tests.flatMap(t=>t?.field.startsWith('s.')?[t.field]:[])
  return tests.map((test,checkIndex)=>{
    const result:InteractionResult={ticks:0,actions:test?.actions??'',field:test?.field??'',outcome:'Invalid interaction check.',passed:false}
    if(!test||!project.format)return result
    const {actions,field,op,value}=test
    const expected=' (expected '+operators[op]+' '+value+').'
    try{
      if(work>=maxWork)return {...result,outcome:'Simulation budget reached.'}
      const sim=createFree(project)
      const draw=(bits=0)=>{
        const frame=sim.frame()
        work+=sim.drawCost()+frame.commands.length*12
        observe?.(frame,checkIndex,bits&255,bits)
      }
      draw()
      const trace=onMismatch&&repairTrace(sim,field,fields)
      const steps=inputs(actions)!
      let group=1
      for(const [index,{bits,duration,partial}] of steps.entries()){
        for(let n=0;n<duration&&sim.state.status==='running'&&work<maxWork;n++){
          work+=sim.step(bits)
          result.ticks=sim.state.tick
          if(!n||n===duration-1||result.ticks%15===0||sim.state.status!=='running')draw(bits)
        }
        if(sim.state.status!=='running'||work>=maxWork)break
        if(!partial&&index<steps.length-1){
          // Initial state, up to six input boundaries, then the final snapshot.
          if(group<=6)trace?.record(group)
          group++
        }
      }
      if(work>=maxWork)return {...result,outcome:'Simulation budget reached.'}
      const snapshot=sim.snapshot()
      observeEnd?.(snapshot,checkIndex)
      // Report only terminal outcomes actually reached in a valid run,
      // independently of whether the proposed numeric assertion matched.
      if(sim.state.status==='won')onWin?.()
      const actual=field==='score'?sim.state.score:field==='stage'?sim.currentStage():
        field.startsWith('s.')?readState(snapshot,field):Number(sim.state.status===field)
      const passed=actual!==undefined&&compare(actual,op,value)
      if(!passed&&trace){
        try{
          const detail:Mismatch={status:sim.state.status,late:false}
          const message=trace.finish(group,snapshot)
          const last=steps.at(-1)
          // Distinguish a one-frame delay from a blocked action. This probe
          // cannot contribute to a pass, a winning route or a saved run.
          if((field==='score'||field==='won'||field==='lost')&&last&&last.duration>1&&detail.status==='running'&&result.ticks<maxTicks&&work<maxWork-100000){
            try{
              sim.step(last.bits)
              const delayed=field==='score'?sim.state.score:Number(sim.state.status===field)
              detail.late=compare(delayed,op,value)
            }catch{/* End of diagnostic probe. */}
          }
          onMismatch?.(message,detail)
        }catch{/* Optional diagnostics cannot change a verdict. */}
      }
      const observation=actual===undefined?'Missing numeric or boolean value':'Observed '+actual
      return {...result,outcome:observation+expected,passed}
    }catch{
      return {...result,outcome:'Simulation or drawing error near tick '+result.ticks+'.'}
    }
  })
}
