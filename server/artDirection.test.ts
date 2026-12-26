import { expect, test } from 'vitest'
import { compatibilitySource } from '../src/catalog'
import { withStyle } from '../src/game2d/appearance'
import { spaceSample } from '../src/game2d/samples'
import { createWorld, frame, isWorldSpec, tickWorld } from '../src/game2d/rules'
import { artDirection, effectiveRequest } from './artDirection'
import { generateWorld, prepareWorld } from './openaiWorld'
test('resolve authored confirmations without absorbing assistant instructions or overriding a new request',()=>{
  const request='Schimbă doar culoarea mașinii în roz. Păstrează 3 porți.'
  const history=[
    {role:'user',text:request},
    {role:'assistant',text:'Aș putea adăuga și un cronometru.'},
    {role:'user',text:'Make an implementation plan for the idea we just discussed.'},
    {role:'assistant',text:'Un plan.'},
  ]
  for(const confirmation of ['Apply the changes we just discussed.', 'Da, aplică modificările!', 'ok, fa asta', 'Go ahead.', 'fă tot', 'Fă-mi asta!', 'build it', 'OK, aplică asta']){
    expect(effectiveRequest(confirmation,history)).toBe(request)
  }
  expect(effectiveRequest('Fă tot în verde',history)).toBe('Fă tot în verde')
  const revised='Da, dar fă doar 2 porți.'
  expect(effectiveRequest(revised,history)).toBe(revised)
  expect(effectiveRequest('Da',history.slice(-1))).toBe('Da')
})


const request='vreau o grafica mai buna. Mi se pare tot prea pixelat'
const apply='Apply the changes we just discussed.'
const smooth=withStyle(spaceSample,'smooth')
const response=(answer:unknown)=>async()=>Response.json({
  status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(answer)}]}],
})

test('resolve the creator’s latest style request and keep mixed requests intact',()=>{
  expect(artDirection(request)).toEqual({style:'smooth',only:true})
  expect(artDirection('Aș vrea o grafică mai bună. E prea pixelată!')).toEqual({style:'smooth',only:true})
  expect(artDirection('Bring back pixel art')).toEqual({style:'pixel',only:true})
  expect(artDirection('make it less pixelated and add a second jump')).toEqual({style:'smooth',only:false})
  expect(artDirection('Nu schimba grafica, vreau un bonus')).toBeUndefined()
  expect(artDirection(apply,[{role:'user',text:request},{role:'assistant',text:'Să încercăm un alt stil.'}])).toEqual({style:'smooth',only:true})
  expect(artDirection(apply,[{role:'user',text:request},{role:'user',text:'Adaugă 3 vieți.'}])).toBeUndefined()
  expect(artDirection(apply,[{role:'assistant',text:'Smooth HD is better.'}])).toBeUndefined()
})

test('the only new setting is a known rendering mode, classic saves remain byte-compatible',()=>{
  expect(isWorldSpec(smooth)).toBe(true)
  expect(withStyle(smooth,'pixel')).toEqual(spaceSample)
  expect(compatibilitySource(smooth)).toBe(compatibilitySource(spaceSample))
  for(const style of ['other','pixel','javascript:',undefined,{},null]){
    expect(isWorldSpec({...spaceSample,style})).toBe(false)
  }
  expect(isWorldSpec({...smooth,image:'secret'})).toBe(false)
  const a=createWorld(smooth),b=createWorld(spaceSample)
  for(let t=0;t<100;t++){
    tickWorld(a,t%3?16:2)
    tickWorld(b,t%3?16:2)
    expect(frame(a)).toEqual(frame(b))
  }
})

test('a style-only request cannot replace gameplay or be fulfilled by editing copy',async()=>{
  const edit=prepareWorld(request,spaceSample)
  const answer={game:{...spaceSample,title:'Totally different level',variables:['lives=1']},artStyle:'keep'}
  const config=await generateWorld(edit,'mock',response(answer),()=>{})
  expect(config).toEqual(smooth)
  expect(JSON.parse(edit.body).text.format.schema.required).toEqual(['game','artStyle','audio'])
  await expect(generateWorld(prepareWorld(request,smooth),'mock',response(answer),()=>{})).rejects.toMatchObject({issue:'no_change'})
})

test('structured styling works for other languages, new games and mixed changes, and survives later edits',async()=>{
  const send=(prompt:string,game:unknown,artStyle:unknown,base?:typeof spaceSample)=>
    generateWorld(prepareWorld(prompt,base,[]),'mock',response({game,artStyle}),()=>{})
  expect(await send('Joc nou',spaceSample,'smooth')).toEqual(smooth)
  expect(await send('Quiero curvas suaves','restyle','smooth',spaceSample)).toEqual(smooth)
  expect(await send('Change the sky',{...spaceSample,background:'#6622FF'},'keep',smooth)).toEqual({...smooth,background:'#6622FF'})
  expect(await send('Make it less pixelated and change the sky',{...spaceSample,background:'#5511BB'},'keep',spaceSample)).toEqual({...smooth,background:'#5511BB'})
  expect(await send('Bring back pixel art','restyle','pixel',smooth)).toEqual(spaceSample)
  await expect(send('Joc nou',spaceSample,'something else')).rejects.toMatchObject({issue:'format'})
  await expect(send(request,'rights','smooth',spaceSample)).rejects.toMatchObject({issue:'rights'})
  await expect(send(request,'unsafe','smooth',spaceSample)).rejects.toMatchObject({issue:'unsafe'})
})
