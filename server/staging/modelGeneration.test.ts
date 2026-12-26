import {expect,test} from 'vitest'
import {artSlots,isModelSlot,modelStyles,type ArtRequest} from '../../src/artwork'
import {isModelSpec} from '../../src/modelSpec'
import {baseConfig} from '../../src/game/engine'
import {mazeAdventure,moonlitAdventure} from '../../src/game3d/adventure'
import {compileModel,modelPayload,requestModel} from './modelGeneration'
import {parseArtRequest} from './artGeneration'
import {validArtwork} from './artwork'

const request:ArtRequest={slot:'modelHero',style:'Low poly',prompt:'Un cavaler cu coif verde și două cizme de bronz.'}
const part={shape:'box',joint:'body',x:0,y:50,z:0,size:[28,30,20],rotation:[0,0,0],color:'#267966',mirror:false,glow:false}
const output={parts:[part,{...part,y:82,joint:'head',shape:'ball'},
  {...part,x:-9,y:18,shape:'capsule',joint:'leftLeg',mirror:true,rotation:[1,2,3]},
  {...part,x:-18,shape:'cylinder',joint:'leftArm',mirror:true}]}

test('model slots are distinct from image slots and limited to renderable subjects',()=>{
  const id=crypto.randomUUID(),maze=mazeAdventure(),adventure=moonlitAdventure()
  expect(artSlots(baseConfig).some(isModelSlot)).toBe(false)
  expect(artSlots(adventure).filter(isModelSlot)).toEqual(['modelHero','modelEnemy','modelProp'])
  expect(artSlots(maze).filter(isModelSlot)).toEqual(['modelEnemy','modelProp'])
  expect(validArtwork({modelHero:id},maze)).toBe(false)
  expect(validArtwork({modelEnemy:id},maze)).toBe(true)
  maze.scene3d!.maze!.enemies=0
  expect(validArtwork({modelEnemy:id},maze)).toBe(false)
  expect(validArtwork({modelHero:id},adventure)).toBe(true)
  for(const style of modelStyles) expect(parseArtRequest({...request,style})).toMatchObject({style})
  for(const patch of [{slot:'invalid'},{style:'Watercolor'},{prompt:'x'.repeat(801)},{url:'blob:123'}])
    expect(parseArtRequest({...request,...patch})).toBeNull()
})

test('mirrored pieces preserve rotations around X and switch animated joints',()=>{
  const model=compileModel(output)!
  expect(isModelSpec(model)).toBe(true)
  expect(model.parts).toHaveLength(6)
  expect(model.parts[3]).toMatchObject({joint:'rightLeg',x:9,y:18,rx:1,ry:-2,rz:-3})
  expect(model.parts[5].joint).toBe('rightArm')
  expect(isModelSpec(JSON.parse(JSON.stringify(model)))).toBe(true)
})

test('malformed, oversized and executable geometry fails closed at both boundaries',()=>{
  for (const change of [{x:80},{x:Infinity},{y:-1},{size:[4,-20,6]},{size:[1,1,1,1]},{rotation:[0,0,181]},
    {shape:'script'},{shader:'foo'},{color:'url(x)'},{joint:'other'},{glow:1},{mirror:'true'}])
    expect(compileModel({parts:[{...part,...change},...output.parts.slice(1)]})).toBeNull()
  expect(compileModel({parts:Array(21).fill(part)})).toBeNull()
  expect(compileModel({parts:Array(12).fill(part)})).toBeNull()
  const model=compileModel(output)!
  for (const change of [{url:'https://example.org'},{x:NaN},{rx:500},{shape:'javascript'},{w:0}])
    expect(isModelSpec({...model,parts:[{...model.parts[0],...change},...model.parts.slice(1)]})).toBe(false)
  expect(isModelSpec({...model,code:'x'})).toBe(false)
  expect(isModelSpec({...model,version:2})).toBe(false)
})

test('one structured text-model call, no remote content and a metered receipt even on rejection',async()=>{
  const body=JSON.parse(modelPayload(request))
  expect(body).toMatchObject({store:false,model:'gpt-5.4-mini',text:{format:{strict:true,name:'jotcade_model3d_v1'}}})
  expect(JSON.parse(body.input)).toEqual({concept:request.prompt,style:request.style})
  expect(new TextEncoder().encode(modelPayload({...request,prompt:'界'.repeat(800)})).length).toBeLessThan(11000)
  for (const data of [output,{parts:[]}]) {
    let count=0
    const result=await requestModel(request,'fixture',async(url,options)=>{
      count++
      expect(url).toBe('https://api.openai.com/v1/responses')
      expect(options?.body).toEqual(JSON.stringify(body))
      return Response.json({status:'completed',usage:{input_tokens:1100,output_tokens:1300},
        output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(data)}]}]})
    })
    expect(count).toBe(1)
    expect(result.status).toBe(data===output?200:422)
    expect(JSON.parse(result.headers.get('X-Jotcade-Metering')!)).toMatchObject({inputTokens:1100,outputTokens:1300})
    if(result.ok) expect(isModelSpec((await result.json()).model)).toBe(true)
  }
})
