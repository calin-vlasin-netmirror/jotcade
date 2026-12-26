import { expect, test } from 'vitest'
import { compatibilitySource } from '../src/catalog'
import { withAudio } from '../src/game2d/audioSettings'
import { withStyle } from '../src/game2d/appearance'
import { isWorldSpec } from '../src/game2d/rules'
import { spaceSample } from '../src/game2d/samples'
import { audioDirection } from './audioDirection'
import { prepareDiscussion } from './openaiChat'
import { generateWorld,prepareWorld } from './openaiWorld'

const request='adaugarea de muzica cum am povestit - si feedback pentru jucator cand ia ceva sa u cand sre'
const apply='Apply the changes we just discussed.'
const base=withStyle(spaceSample,'smooth')
const both=withAudio(base,'both')
const simulate=(value:unknown)=>async()=>Response.json({
  status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(value)}]}],
})

test('a Romanian follow-up applies the most recent user request even with spelling mistakes',()=>{
  const history=[{role:'user',text:request},{role:'assistant',text:'Un jingle și muzică ambientală.'}]
  expect(audioDirection(apply,history,undefined)).toEqual({audio:'both',only:true})
  expect(audioDirection(request,[],undefined)).toEqual({audio:'both',only:true})
  expect(audioDirection(apply,[history[1]],undefined)).toBeUndefined()
  expect(audioDirection(apply,[...history,{role:'user',text:'Adaugă o viață'}],undefined)).toBeUndefined()
  expect(audioDirection('Vreau muzică de fundal și sunete la sărituri și la monede.',[],'music')).toEqual({audio:'both',only:true})
})

test('sound requests respect existing channels, turn off independently and leave combined edits to the generator',()=>{
  expect(audioDirection('Add music',[],'effects')).toEqual({audio:'both',only:true})
  expect(audioDirection('Sound effects only',[],'music')).toEqual({audio:'effects',only:true})
  expect(audioDirection('Oprește muzica',[],'both')).toEqual({audio:'effects',only:true})
  expect(audioDirection('Disable audio',[],'both')).toEqual({audio:undefined,only:true})
  expect(audioDirection('Fără muzică și efecte',[],'both')).toEqual({audio:undefined,only:true})
  expect(audioDirection('Jump sounds',[],undefined)).toEqual({audio:'effects',only:true})
  expect(audioDirection('Nu schimba muzica',[],'both')).toBeUndefined()
  expect(audioDirection('Add music and give me 3 lives',[],undefined)?.only).toBe(false)
  expect(audioDirection('Adaugă muzică și mai multe monede',[],undefined)?.only).toBe(false)
})

test('only known audio modes can be saved, and toggling does not invalidate a replay',()=>{
  expect(isWorldSpec(both)).toBe(true)
  expect(compatibilitySource(both)).toBe(compatibilitySource(base))
  expect(withAudio(both,undefined)).toEqual(base)
  for (const audio of ['keep','none','off','https://example.org/audio',false,null,undefined,{}]){
    expect(isWorldSpec({...base,audio})).toBe(false)
  }
})

test('structured generation carries audio through creation and unrelated edits without rewriting mechanics',async()=>{
  const send=(prompt:string,value:unknown,current?:typeof base)=>
    generateWorld(prepareWorld(prompt,current,[]),'mock',simulate(value),()=>{})
  const newGame={game:spaceSample,artStyle:'smooth',audio:'both'}
  expect(await send('A star game',newGame)).toEqual(both)
  expect(await send('Vreau muzica si efecte sonore',{game:{...spaceSample,title:'Different title'},artStyle:'pixel',audio:'keep'},base)).toEqual(both)
  expect(await send('Add music and change the sky',{game:{...spaceSample,background:'#515151'},artStyle:'keep',audio:'keep'},base))
    .toEqual({...base,background:'#515151',audio:'music'})
  expect(await send('Aggiungi suoni',{game:'restyle',artStyle:'keep',audio:'effects'},base)).toEqual({...base,audio:'effects'})
  expect(await send('Less pixelated',{game:'restyle',artStyle:'smooth',audio:'off'},withAudio(spaceSample,'both'))).toEqual(both)
  expect(await send('Remove audio',{game:'restyle',artStyle:'keep',audio:'off'},both)).toEqual(base)
  await expect(send('Try this',{...newGame,audio:'other'})).rejects.toMatchObject({issue:'format'})
  await expect(send('Add music',{game:'rights'},base)).rejects.toMatchObject({issue:'rights'})
})

test('discussion distinguishes a promised stage count from actual gameplay and reports the saved sound mode',()=>{
  const current=(variables:string[])=>JSON.parse(JSON.parse(prepareDiscussion('Câte stagii am?',[],
    {...both,description:'Cross five stages.',variables})).input).current
  expect(current([])).toMatchObject({audio:'both',progression:expect.stringMatching(/One playable scene/)})
  expect(JSON.stringify(current([]))).not.toContain('five stages')
  expect(current(['level=1']).progression).toMatch(/unknown/)
})
