import {expect,test} from 'vitest'
import {figureCost,figureCeiling,coinMicros} from '../../src/coins'
import {isRecipe,makeRecipe} from '../../src/figures/recipe'
import {recipeModel} from '../../src/figures/model'
import {withClaude} from '../claude'
import {modelCost} from './modelRates'
import {figureExamples,figureGuide} from './figureGuide'
import {figureBody,parseFigureRequest,requestFigure,solid,type FigureTask} from './figures'

const picture='data:image/jpeg;base64,/9j/'+'A'.repeat(400),fox=figureExamples.fox
const recipe=makeRecipe(fox.name,fox.lines).recipe!
const ask={slot:'figure',prompt:'A red fox with a scarf',tier:'medium'} as const
const receipt=(usage:object)=>JSON.stringify(usage)
const calm=async()=>[{violence:.01,sexual:.0001}]
const most=(tier:'medium'|'complex')=>({micros:figureCost(tier),cost:modelCost})
/** One streamed answer of the Claude API. */
const stream=(answer:object,stop='end_turn')=>new Response([
  ['message_start',{message:{id:'msg_1',type:'message',role:'assistant',model:'claude-sonnet-5-6',content:[],stop_reason:null,stop_sequence:null,usage:{input_tokens:2500,output_tokens:1}}}],
  ['content_block_start',{index:0,content_block:{type:'text',text:''}}],
  ['content_block_delta',{index:0,delta:{type:'text_delta',text:JSON.stringify(answer)}}],
  ['content_block_stop',{index:0}],
  ['message_delta',{delta:{stop_reason:stop,stop_sequence:null},usage:{output_tokens:1400}}],
  ['message_stop',{}],
].map(([type,data])=>'event: '+type+'\ndata: '+JSON.stringify({type,...data as object})+'\n\n').join(''),{headers:{'Content-Type':'text/event-stream'}})
const good={look:'A fox.',problem:'',note:'',name:'Red fox',lines:fox.lines}

test('the worked examples follow the guide, look whole and move',()=>{
  for(const one of Object.values(figureExamples)){
    const made=makeRecipe(one.name,one.lines)
    expect([one.name,made.faults]).toEqual([one.name,[]])
    expect(solid(made.recipe!)).toBe(true)
    expect(recipeModel(made.recipe!).clips.has('run')).toBe(one.name!=='Treasure chest')
    expect(figureGuide).toContain(JSON.stringify(one.lines[0]))
  }
  // The guide is sent with every request, so it has to stay small.
  expect(figureGuide.length).toBeLessThan(15_500)
  expect(solid({figure:1,name:'x',lines:['ball body #fff at 0,0,0 size 0.1']})).toBe(false)
})
test('accepts words, a drawing or a change, and nothing else',()=>{
  expect(parseFigureRequest(ask)).toEqual(ask)
  expect(parseFigureRequest({...ask,prompt:'  ',picture})).toEqual({...ask,prompt:'',picture})
  expect(parseFigureRequest({...ask,base:recipe})?.base).toEqual(recipe)
  expect(isRecipe(recipe)).toBe(true)
  for(const patch of [{prompt:''},{prompt:'x'.repeat(801)},{prompt:'a\u0000b'},{tier:'simple'},{slot:'modelHero'},{style:'Toy'},{base:{lines:['x']}},{prompt:'',picture,base:recipe},
    {picture:'https://example.org/a.jpg'},{picture:'data:image/svg+xml;base64,PHN2Zz4='+'A'.repeat(300)},{picture:'data:image/png;base64,/9j/'+'A'.repeat(400)},
    {picture:'data:image/jpeg;base64,/9j/'+'A'.repeat(700_000)},{picture:'data:image/jpeg;base64,/9j/'+'A'.repeat(300)+'"<'}])
    expect(parseFigureRequest({...ask,...patch}),JSON.stringify(patch).slice(0,80)).toBeUndefined()
  for(const value of [null,[],'figure',7])expect(parseFigureRequest(value)).toBeUndefined()
})
test('the request holds the drawing once, the old model only for a change, and fits its price',()=>{
  const plain=JSON.parse(figureBody(ask as FigureTask)),drawn=JSON.parse(figureBody({...ask,prompt:'',picture})),changed=JSON.parse(figureBody({...ask,prompt:'Longer ears',base:recipe}))
  expect(plain.picture).toBeUndefined()
  expect(plain.instructions).not.toContain('added a picture')
  expect(drawn.picture).toEqual({type:'image/jpeg',data:picture.slice(23)})
  expect(drawn.instructions).toContain('real person')
  expect(changed.input).toContain(recipe.lines[3])
  expect(changed.instructions).toContain('keep every other line')
  for(const tier of ['medium','complex'] as const)expect(figureCeiling(tier)*coinMicros).toBeGreaterThanOrEqual(figureCost(tier))
})
test('a drawing goes to Claude as a picture before the words, at the size that was agreed',async()=>{
  for(const tier of ['medium','complex'] as const){
    const sent:{url:string;body:{model:string;messages:{content:{type:string;text?:string;source?:object}[]}[]}}[]=[]
    const send=withClaude(async(url,options)=>{sent.push({url:String(url),body:JSON.parse(String(options?.body))});return stream(good)},'fixture',tier,false,most(tier))
    let checked=0
    const response=await requestFigure({...ask,tier,picture},'',send,async()=>{checked++;return calm()},receipt)
    expect([await response.clone().json(),response.status]).toMatchObject([{model:{figure:1,name:'Red fox',lines:fox.lines}},200])
    expect(checked).toBe(2)
    expect(sent).toHaveLength(1)
    expect(sent[0].url).toContain('api.anthropic.com')
    const {content}=sent[0].body.messages[0]
    expect(content.map(part=>part.type)).toEqual(['image','text'])
    expect(content[0].source).toEqual({type:'base64',media_type:'image/jpeg',data:picture.slice(23)})
    expect(content[1].text).not.toContain('base64')
    expect(JSON.parse(response.headers.get('X-Jotcade-Metering')!)).toMatchObject({inputTokens:2500,outputTokens:1077})
  }
})
test('nothing unsafe is sent, and a check that does not answer stops the request',async()=>{
  let calls=0
  const send=withClaude(async()=>{calls++;return stream(good)},'fixture','medium',false,most('medium'))
  const bad=await requestFigure({...ask,picture},'',send,async input=>'image' in input?[{'sexual/minors':.9,sexual:.9}]:[{}],receipt)
  expect(bad.status).toBe(422)
  const down=await requestFigure(ask,'',send,async()=>{throw Error('down')},receipt)
  expect(down.status).toBe(503)
  for(const response of [bad,down])expect(JSON.parse(response.headers.get('X-Jotcade-Metering')!)).toEqual({inputTokens:0,cachedTokens:0,outputTokens:0})
  expect(calls).toBe(0)
  // Without Claude there is nobody to look at a picture.
  expect((await requestFigure({...ask,picture},'',fetch,calm,receipt)).status).toBe(503)
})
test('a photo of a person, a broken model and a stopped answer end with a reason and keep their cost on record',async()=>{
  const run=(answer:object,stop?:string)=>requestFigure({...ask,picture},'',withClaude(async()=>stream(answer,stop),'fixture','medium',false,most('medium')),calm,receipt)
  const buddy=await run({...good,note:'<i>Known characters are protected, so this is an original one.'})
  expect([buddy.status,await buddy.json()]).toMatchObject([200,{model:{name:'Red fox'},note:'i Known characters are protected, so this is an original one.'}])
  const person=await run({...good,problem:'Photos of people cannot be used. <b>Try a drawing.',lines:['ball body #ffffff at 0,0,0 size 1']})
  expect([person.status,(await person.json() as {error:string}).error]).toEqual([422,'Photos of people cannot be used.  b Try a drawing.'])
  const broken=await run({...good,lines:['sorry','I cannot']})
  expect(broken.status).toBe(422)
  expect(JSON.parse(broken.headers.get('X-Jotcade-Metering')!)).toMatchObject({inputTokens:2500,outputTokens:1077})
  expect((await run(good,'max_tokens')).status).toBe(502)
  expect((await run(good,'refusal')).status).toBe(502)
  // A wrong line is left out. The rest of the model stays.
  const partly=await run({...good,lines:[...fox.lines,'wizard head #fff']})
  expect((await partly.json() as {model:{lines:string[]}}).model.lines).toHaveLength(fox.lines.length)
})
