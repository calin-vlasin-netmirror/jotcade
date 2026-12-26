import {authorChecks,checkCommands} from './creative/authorChecks'
import {joinBrief} from './studioJourney'

export type CheckFormat='2d'|'3d'|'auto'
export type Outcome='win'|'lose'|'running'|'points'
export type Example={moves:string[];outcome:Outcome;points:string}
export type Step={keys:string[];duration:string;unit:'ticks'|'seconds';editing?:number}
export type PlayPlan={format?:'2d'|'3d';examples:Example[];index:number;step:Step}
export const freshStep=():Step=>({keys:[],duration:'1',unit:'ticks'})
export const freshCheck=():Example=>({moves:[],outcome:'win',points:'0'})
const marker=/^\s*play check [23]d\s*:/i
const withoutChecks=(value:string)=>value.split(/\r?\n/).filter(line=>!marker.test(line)).join('\n')
export const removeCheckLines=(values:string[])=>values.map(withoutChecks)

// Keep all six answers separate when a creator tweaks only the final lines in
// Chat. A changed description always takes precedence over stale builder data.
export function openBrief(prompt:string,parts:string[]|undefined,format:CheckFormat|undefined){
  const parsed=format?authorChecks(prompt):undefined
  const valid=!!parsed?.tests.length&&!parsed.error
  const base=valid?withoutChecks(prompt).trim():prompt
  const answers=parts?.slice(0,6)
  const values=answers?.length===6&&joinBrief(answers)===base?answers:[base,'','','','','']
  const examples:Example[]=valid?parsed!.tests.map(test=>({
    moves:test.actions.split(';'),points:test.field==='score'?String(test.value):'0',
    outcome:test.field==='score'?'points':test.field==='won'?'win':test.field==='lost'?'lose':'running',
  })):[freshCheck()]
  const plan:PlayPlan={
    format:valid?parsed!.format:format==='auto'?undefined:format,
    examples,index:0,step:freshStep(),
  }
  return {values,plan}
}

export function editMove(move:string,editing:number):Step{
  const [chord,duration='1']=move.split(' ')
  return {keys:chord.split('+'),duration,unit:'ticks',editing}
}

export function nextMove(moves:string[],step:Step){
  const value=step.duration.trim().replace(',','.')
  const raw=Number(value)*(step.unit==='seconds'?30:1)
  const ticks=Math.round(raw)
  if(!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(value)||ticks<1||ticks>600||Math.abs(raw-ticks)>1e-7)
    return {error:step.unit==='seconds'?'Use up to 20 seconds in whole ticks, e.g. 0.5 seconds.':'Use 1 to 600 whole ticks.'}
  if(!step.keys.length)return {ticks}
  const updated=moves.slice()
  updated[step.editing??moves.length]=step.keys.join('+')+(ticks===1?'':' '+ticks)
  if(updated.length>16)return {error:'Each check can have 16 moves. Edit a move instead.'}
  const commands=updated.join(';')
  if(commands.length>200)return {error:'Shorten the sequence or use fewer keys together.'}
  if(!checkCommands(commands))return {error:'Keep the whole sequence within 20 seconds, including key releases.'}
  return {ticks,moves:updated}
}

export function buildBrief(values:string[],plan:PlayPlan,enabled:boolean){
  const base=joinBrief(values)
  const raw=enabled?authorChecks(base):undefined
  let problem=''
  const lines:string[]=[]
  if(enabled&&plan.format){
    for(const [index,example] of plan.examples.entries()){
      if(!example.moves.length)continue
      const {outcome,points,moves}=example
      if(outcome==='points'&&!/^(0|[1-9]\d{0,8})$/.test(points))problem='Enter 0 to 999999999 points for check '+(index+1)+'.'
      const spaced=moves.join('; ')
      const actions=spaced.length<=200?spaced:moves.join(';')
      lines.push('Play check '+plan.format.toUpperCase()+': '+actions+' = '+(outcome==='points'?points+' points':outcome))
    }
    if(plan.step.editing!==undefined)problem='Save or cancel the move first.'
    else if(plan.step.keys.length)problem='Add or cancel the move first.'
    else if(!base&&lines.length)problem='Describe your game above to go with the checks.'
  }
  const fields=[...values,...lines]
  const body=joinBrief(fields)
  const parsed=enabled?authorChecks(body):undefined
  if(enabled&&!problem)problem=parsed?.error??''
  const count=parsed?.tests.length??0
  return {fields,body,problem,manual:!!(raw?.error||raw?.tests.length),hasChecks:!!(lines.length||raw?.tests.length),count}
}
