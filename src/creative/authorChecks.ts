import type {Interaction} from './interactions'

type Format='2d'|'3d'
export type AuthorPlan={format?:Format;tests:Interaction[];error?:string}
const buttons=['up','down','left','right','a','b','c']
const outcomes={win:'won',lose:'lost',running:'running'}

// Keep this parser light enough to use while typing in Studio. No VM or
// source code imports. The server also checks against the actual interpreter.
export function checkCommands(value:string){
  const steps=value.trim().toLowerCase().split(';')
  if(steps.length>16)return
  let ticks=0,last=''
  const groups:string[]=[]
  for(const part of steps){
    const m=/^([a-z]+(?:\+[a-z]+)*)(?: +([1-9]\d{0,2}))?$/.exec(part.trim())
    if(!m)return
    const key=m[1],n=Number(m[2]??1),keys=key.split('+')
    if(key!=='wait'&&(keys.some(k=>!buttons.includes(k))||keys.length!==new Set(keys).size))return
    if(last===key&&n===1&&/^[abc]$/.test(key))ticks++
    last=n===1?key:''
    ticks+=n
    groups.push(key+(n>1?' '+n:''))
  }
  const actions=groups.join(';')
  if(ticks<=600&&actions.length<=200)return {ticks,actions}
}

export function authorChecks(prompt:string):AuthorPlan{
  const tests:Interaction[]=[]
  let format:Format|undefined
  const reject=(error:string):AuthorPlan=>({format,tests:[],error})
  for(const line of prompt.split(/\r?\n/)){
    if(!/^\s*play check [23]d\s*:/i.test(line))continue
    if(tests.length===2)return reject('Use up to two play checks per game.')
    const m=/^\s*play check ([23]d)\s*:\s*([^=]+?)\s*=\s*(win|lose|running|(0|[1-9]\d{0,8}) points?)\s*$/i.exec(line)
    if(!m)return reject('Check your playthrough. For example, Play check 2D: right 30; a = win')
    const next=m[1].toLowerCase() as Format
    if(format&&format!==next)return reject('Choose the same game format for both checks.')
    format=next
    const route=checkCommands(m[2])
    if(!route)return reject('Use up to 16 moves and 20 seconds per play check. Check keys and durations in Prompt builder.')
    const {actions}=route
    const field=m[4]?'score':outcomes[m[3].toLowerCase() as keyof typeof outcomes]
    const value=m[4]?Number(m[4]):1
    if(tests.some(t=>t.actions===actions&&(t.field==='score')===(field==='score')))
      return reject('Give each sequence one result. You can also check its score.')
    tests.push({actions,field,op:'eq',value})
  }
  return {format,tests}
}
