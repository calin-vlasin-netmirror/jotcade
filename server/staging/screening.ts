import type {Finding,ReviewTopic} from '../../src/releaseReview'

// Runs in the AI Worker, which holds the key. The checking service is free and
// returns a score per category. The site decides what the scores mean, so
// nothing about the creator or the game leaves with the request.
export const screenLimits={texts:32,characters:2000,imageBytes:1_500_000}
export type Scores=Record<string,number>
export type ScreenInput={texts:string[]}|{image:string}

export function screenInput(value:unknown):value is ScreenInput{
  if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).length!==1)return false
  const {texts,image}=value as {texts?:unknown;image?:unknown}
  if(image!==undefined)return typeof image==='string'&&image.length<=Math.ceil(screenLimits.imageBytes/3)*4+40&&
    /^data:image\/(?:webp|png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/.test(image)
  return Array.isArray(texts)&&texts.length>0&&texts.length<=screenLimits.texts&&
    texts.every(t=>typeof t==='string'&&!!t.trim()&&t.length<=screenLimits.characters)
}

export async function screen(input:ScreenInput,key:string,send:typeof fetch=fetch,pause=(ms:number)=>new Promise(r=>setTimeout(r,ms))):Promise<Scores[]>{
  const expected='texts' in input?input.texts.length:1
  // A text that was cut inside an emoji ends with half of it, and that is no valid text for the service.
  const body=JSON.stringify({model:'omni-moderation-latest',
    input:'texts' in input?input.texts.map(t=>t.replace(/\p{Cs}/gu,'\ufffd')):[{type:'image_url',image_url:{url:input.image}}]})
  for(let attempt=0;;attempt++){
    const response=await send('https://api.openai.com/v1/moderations',{method:'POST',redirect:'manual',signal:AbortSignal.timeout(20000),
      headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body})
    if(!response.ok){
      await response.body?.cancel()
      if((response.status===429||response.status>=500)&&attempt<2){await pause(500*3**attempt);continue}
      throw Error('Content check unavailable: '+response.status)
    }
    const {results}=await response.json() as {results?:{category_scores?:Record<string,unknown>}[]}
    if(!Array.isArray(results)||results.length!==expected)throw Error('Invalid content check')
    return results.map(({category_scores})=>{
      const scores=Object.entries(category_scores??{}).filter((e):e is [string,number]=>typeof e[1]==='number'&&e[1]>=0&&e[1]<=1)
      if(!scores.length)throw Error('Invalid content check')
      return Object.fromEntries(scores)
    })
  }
}

// Games are full of fights, so ordinary violence is left alone. The limits are
// set per category and checked against real games. See docs/moderation.md.
export const limits:Record<string,[ReviewTopic,number]>={
  'sexual/minors':['minors',.15],
  'sexual':['sexual',.5],
  'hate':['hate',.5],'hate/threatening':['hate',.5],
  'harassment':['harassment',.9],'harassment/threatening':['harassment',.9],
  'self-harm':['selfHarm',.5],'self-harm/intent':['selfHarm',.5],'self-harm/instructions':['selfHarm',.4],
  'illicit':['illegal',.9],'illicit/violent':['illegal',.75],
  'violence/graphic':['gore',.75],
}
export function judge(scores:Scores,sample?:string):Finding[]{
  return Object.entries(limits).flatMap(([category,[topic,limit]])=>{
    const score=scores[category]??0
    return score>=limit?[{topic,score:Math.round(score*100)/100,...(sample?{sample}:{picture:true})}]:[]
  })
}

const reasons:Partial<Record<ReviewTopic,string>>={minors:'It cannot be used.',sexual:'It shows or describes something that is not for children.',hate:'It contains hate.',
  harassment:'It attacks somebody.',selfHarm:'It is about self-harm.',illegal:'It is about something illegal.',gore:'It is too bloody for a family game.'}
/** Words and pictures of people reach the AI only after the free check. Returns why they may not. */
export async function refusal(inputs:ScreenInput[],screen:(input:ScreenInput)=>Promise<Scores[]>){
  const found=(await Promise.all(inputs.map(input=>screen(input)))).flat().flatMap(scores=>judge(scores))
  return found.length?'This request was not sent. '+(reasons[found[0].topic]??'It is not for a family game.')+' Try another idea.':undefined
}
