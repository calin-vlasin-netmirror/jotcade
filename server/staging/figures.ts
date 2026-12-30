import type {TokenUsage} from '../../src/admin-types'
import type {FigureRequest} from '../../src/artwork'
import {isRecipe,makeRecipe,recipeLimits,type Recipe} from '../../src/figures/recipe'
import {buildFigure} from '../../src/figures/build'
import {claudeRoute} from '../claude'
import {PreviewError,requestStructured,structuredBody} from '../openai'
import {figureGuide,pictureGuide} from './figureGuide'
import {judge,screenLimits,type ScreenInput,type Scores} from './screening'

export {figureOperation} from './figureOperation'

/** The browser makes pictures smaller than this. */
export const pictureBytes=520_000
const kinds={'image/webp':'UklGR','image/jpeg':'/9j/','image/png':'iVBORw0KGgo'} as const
function readPicture(text:unknown){
  if(typeof text!=='string'||text.length>Math.ceil(pictureBytes/3)*4+40)return
  const match=/^data:(image\/(?:webp|jpeg|png));base64,([A-Za-z0-9+/]+={0,2})$/.exec(text),type=match?.[1] as keyof typeof kinds|undefined
  return match&&type&&match[2].startsWith(kinds[type])&&match[2].length>200?{type,data:match[2]}:undefined
}
export type FigureTask=FigureRequest&{slot:'figure'}
export function parseFigureRequest(value:unknown):FigureTask|undefined{
  if(!value||typeof value!=='object'||Array.isArray(value))return
  const {slot,prompt,tier,picture,base,...rest}=value as Partial<FigureTask>
  if(Object.keys(rest).length||slot!=='figure'||tier!=='medium'&&tier!=='complex'||
    typeof prompt!=='string'||prompt.length>800||/[\u0000-\u0008\u000b-\u001f\u007f]/.test(prompt)||
    picture!==undefined&&!readPicture(picture)||base!==undefined&&!isRecipe(base)||
    !prompt.trim()&&(!picture||!!base))return
  return {slot,prompt:prompt.trim(),tier,...(picture?{picture}:{}),...(base?{base}:{})}
}

const schema={type:'object',additionalProperties:false,required:['look','problem','note','name','lines'],properties:{
  look:{type:'string'},problem:{type:'string'},note:{type:'string'},name:{type:'string'},lines:{type:'array',items:{type:'string'}},
}}
export function figureBody({prompt,tier,picture,base}:FigureTask){
  const amount=tier==='complex'?'Use 45 to 90 lines. Take care of small details, layers of clothing, seams and accessories on all sides.':
    'Use 20 to 45 lines, as many as the figure needs to look finished from all sides.'
  const body=structuredBody({name:'jotcade_figure',schema,maxOutput:tier==='complex'?5000:4000,effort:'low',
    instructions:[figureGuide,...(picture?[pictureGuide]:[]),amount+' Never more than '+recipeLimits.lines+' lines.',
      ...(base?['This time you change a model that exists. Do what the request says and keep every other line as it is. Return the whole list, also the lines that stay.']:[])].join('\n\n'),
    input:[...(base?['MODEL NOW\n'+JSON.stringify({name:base.name,lines:base.lines})]:[]),
      (base?'CHANGE ':'REQUEST ')+(prompt?JSON.stringify(prompt):'Make a model of what the picture shows.')].join('\n\n')})
  const shown=picture&&readPicture(picture)
  return shown?JSON.stringify({...JSON.parse(body),picture:shown}):body
}

const topics:Record<string,string>={minors:'It cannot be used.',sexual:'It shows or describes something that is not for children.',hate:'It contains hate.',
  harassment:'It attacks somebody.',selfHarm:'It is about self-harm.',illegal:'It is about something illegal.',gore:'It is too bloody for a family game.'}
/** Words and pictures of people reach the AI only after the free check. */
async function check(task:FigureTask,screen:(input:ScreenInput)=>Promise<Scores[]>){
  const inputs:ScreenInput[]=[...(task.prompt?[{texts:[task.prompt.slice(0,screenLimits.characters)]}]:[]),...(task.picture?[{image:task.picture}]:[])]
  const found=(await Promise.all(inputs.map(input=>screen(input)))).flat().flatMap(scores=>judge(scores))
  return found.length?topics[found[0].topic]??'It is not for a family game.':undefined
}

export async function requestFigure(task:FigureTask,key:string,send:typeof fetch,screen:(input:ScreenInput)=>Promise<Scores[]>,receipt:(usage:TokenUsage)=>string){
  let meter=JSON.stringify({inputTokens:0,cachedTokens:0,outputTokens:0})
  const reply=(data:object,status:number)=>Response.json(data,{status,headers:{'X-Jotcade-Metering':meter,'Cache-Control':'no-store'}})
  const claude=claudeRoute(send)
  if(task.picture&&!claude)return reply({error:'Drawings and photos do not work at the moment. Describe the model in words.'},503)
  try{
    const reason=await check(task,screen)
    if(reason)return reply({error:'This request was not sent. '+reason+' Try another idea.'},422)
  }catch{return reply({error:'The safety check did not answer. Try again in a minute. Nothing was charged.'},503)}
  meter='unknown'
  try{
    const body=figureBody(task),limit=145_000,report=(usage:TokenUsage)=>{meter=receipt(usage)}
    const answer=task.picture?await claude!.ask(body,limit,report):await requestStructured(body,limit,key,send,report)
    if(!answer){
      meter=JSON.stringify({inputTokens:0,cachedTokens:0,outputTokens:0})
      return reply({error:'The AI is busy. Try again in a minute. Nothing was charged.'},503)
    }
    const said=(value:unknown)=>typeof value==='string'?value.replace(/[<>\u0000-\u001f]/g,' ').trim().slice(0,240):''
    const problem=said(answer.problem),note=said(answer.note)
    if(problem)return reply({error:problem},422)
    const {recipe,faults}=makeRecipe(answer.name,answer.lines)
    if(!recipe||!solid(recipe)){
      console.warn('Figure rejected',faults.slice(0,4))
      return reply({error:'This model did not come out well. Try again or describe it in other words. Nothing was charged.'},422)
    }
    if(faults.length)console.log('Figure lines left out',faults.length,faults.slice(0,3))
    return reply({model:recipe,...(note?{note}:{})},200)
  }catch(error){
    const issue=error instanceof PreviewError&&error.issue
    return reply({error:issue==='declined'?'The AI did not want to make this. Describe an original figure for all ages.':
      issue==='incomplete'?'The model became too large. Ask for fewer details.':
      issue==='timeout'?'The model took too long. Try again or choose the standard quality.':
      issue==='rate'?'The AI is busy. Try again in a minute.':'The model could not be made. Your game is unchanged.'},502)
  }
}
/** There is something to see, and the triangles stay within what a game can draw. */
export function solid(recipe:Recipe){
  const {near,box}=buildFigure(recipe),size=box.high.map((v,k)=>v-box.low[k])
  return near.tris.length>=90&&near.tris.length/3<=24_000&&size.every(Number.isFinite)&&Math.max(...size)>1
}
