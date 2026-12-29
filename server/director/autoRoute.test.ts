import {expect,test,vi} from 'vitest'
import {isGameDesign} from '../../src/director/types'
import {nativeDimension,nativeGate,nativePlan,type DedicatedEngine} from '../../src/director/engines'
import {designGame,gameTitle,type DesignInput} from './design'

const mechanics=(quote:string)=>[{quote,rule:'Move the player',effect:'change',control:'any',field:'s.x'}]
function response(engine:DedicatedEngine,prompt:string){
  return {
    result:'design',assembly:engine,nativeGaps:[],format:nativeDimension(engine),hazardGoal:'none',mechanics:[],
    title:'First steps',concept:prompt,controls:'Arrow keys',goal:'Reach the objective',
    art:'Low poly',audio:'Effects',constraints:[prompt],
    roles:[{role:'gameplay',brief:'Move'}],
    steps:[{title:'Play',prompt,acceptance:'The objective is reachable',check:'play',proofs:[],roles:['gameplay']}],
  }
}
async function route(input:DesignInput,reply:unknown){
  const send=vi.fn<typeof fetch>().mockResolvedValue(Response.json({
    status:'completed',usage:{input_tokens:122,output_tokens:67},
    output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(reply)}]}],
  }))
  const design=await designGame(input,'test',send,vi.fn())
  expect(send).toHaveBeenCalledTimes(1)
  const request=JSON.parse(String(send.mock.calls[0][1]?.body))
  return {design,options:request.text.format.schema.properties.assembly?.enum??[],suggested:JSON.parse(request.input).suggestedAssembly}
}

test.each([
  ['arena','Două echipe de eroi se luptă pe trei culoare pentru a distruge baza adversă.'],
  ['runner','Une course de renard sur les toits en sautant pour ramasser des pièces.'],
  ['fps','Deschide ușile din buncăr cu cartele și evită gărzile înarmate.'],
] as const)('Auto resolves a compatible %s in the same planning call',async(engine,prompt)=>{
  const {design,options}=await route({prompt,format:'auto',autoRoute:true},response(engine,prompt))
  expect(options).toContain(engine)
  expect(design.engine).toBe(engine)
  expect(design.mechanics).toBeUndefined()
  expect(design.steps[0]).toMatchObject({prompt,check:nativeGate(engine),roles:['gameplay','qa']})
  expect(design.constraints).toEqual([prompt])
  expect(nativePlan(engine,design)).toBe(true)
  expect(isGameDesign(design)).toBe(true)
  expect(isGameDesign({...design,assembly:'lanePursuit'})).toBe(false)
  expect(isGameDesign({...design,engine:'unknown'})).toBe(false)
  expect(isGameDesign({...design,format:design.format==='3d'?'2d':'3d'})).toBe(false)
})

test.each([
  ['arena','A 3v3 MOBA with no fog, two lanes and a 10 minute timer.'],
  ['runner','O vulpe pe acoperișuri, cu monede, fără inamici.'],
  ['fps','Collect two keycards and reach the exit with no guards.'],
] as const)('Auto suggests a compatible %s while the planner keeps the final choice',async(engine,prompt)=>{
  const input={prompt,autoRoute:true}
  const reply=response(engine,prompt)
  const native=await route(input,reply)
  expect(native.suggested).toBe(engine)
  expect(native.design.engine).toBe(engine)
  const custom=await route(input,{...reply,assembly:'custom',mechanics:mechanics(prompt)})
  expect(custom.design.engine).toBeUndefined()
  expect(custom.design.constraints).toEqual([prompt])
})

test.each([
  ['runner','Runner with three lanes and moving enemies.'],
  ['runner','Make a rooftop runner lasting 85 seconds.'],
  ['fps','Un FPS cu arme noi, mitralieră și truse de viață.'],
  ['arena','MOBA 2D cu eroi personalizați.'],
  ['runner','Runner fără monede.'],
  ['runner','A rooftop runner. No enemies and no coins.'],
  ['runner','A fox runner with 7 points per coin.'],
  ['runner','A fox runner seen from overhead.'],
  ['runner','Make a runner with triple jump.'],
  ['arena','Make a MOBA with 6v6 teams.'],
  ['arena','A MOBA with 4 lanes and a neutral boss.'],
  ['arena','A MOBA with 3-minute matches.'],
  ['fps','Make a 14×14 FPS bunker with keycards.'],
  ['fps','A 3D FPS maze with 5 locked doors and 5 keycards.'],
  ['fps','A turn-based FPS maze with 2 doors.'],
  ['fps','A 3D FPS maze with no guards but without any locked doors.'],
] as const)('Auto excludes an incompatible %s even if the model proposes it',async(engine,prompt)=>{
  const {design,options}=await route({prompt,autoRoute:true},{...response(engine,prompt),mechanics:mechanics(prompt)})
  expect(options).not.toContain(engine)
  expect(design.engine).toBeUndefined()
  expect(design.constraints).toEqual([prompt])
})

test('a fixed engine or dimension, manual checks, or notes prevent automatic native changes',async()=>{
  for(const input of [{},{autoRoute:true,format:'2d' as const},{autoRoute:true,directorBrief:'Keep the fox.'},
    {autoRoute:true,prompt:'Runner\nPlay check 2D: wait 4 = running'}]){
    const {options,design}=await route({prompt:'Runner',...input},{...response('runner','Jump across rooftops.'),
      mechanics:input.autoRoute?mechanics('Runner'):undefined})
    expect(options).not.toContain('runner')
    expect(design.engine).toBeUndefined()
  }
})

test('unsupported mechanics or an active proof stay programmable',async()=>{
  const input={prompt:'Run and jump to escape',autoRoute:true}
  const plan=response('runner',input.prompt)
  const challenge={control:'a',effect:'change',label:'Jump'}
  for(const raw of [{...plan,nativeGaps:['Flight']},{...plan,nativeGaps:undefined},
    {...plan,steps:[{...plan.steps[0],proofs:[challenge]}]}]){
    const {design}=await route(input,{...raw,mechanics:mechanics(input.prompt)})
    expect(design.engine).toBeUndefined()
    expect(design.steps[0].proofs).toEqual(raw.steps[0].proofs)
    await expect(route(input,raw)).rejects.toMatchObject({status:422})
  }
  await expect(route(input,{...plan,engine:'runner'})).rejects.toMatchObject({status:422})
})

const complexReply=(prompt:string,route:object)=>{
  const {assembly,nativeGaps,...reply}=response('arena',prompt)
  return {...reply,route}
}
const dota='Vreau sa facem un joc gen dota - cu 3 vs 3 eroi si cate 5 soldati pe fiecare lane. Fa o grafica originala - si decide tu ce eroi. Doar ne inspiram.'
test('a complex order for a MOBA starts from the ready engine instead of an empty file',async()=>{
  for(const prompt of [dota,'Vreau să facem un joc gen Dota','A MOBA like League of Legends']){
    const reply=complexReply(prompt,{assembly:'arena'})
    const send=vi.fn<typeof fetch>().mockResolvedValue(Response.json({status:'completed',usage:{input_tokens:1,output_tokens:1},
      output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({...reply,hazardGoal:'avoidDefeat',mechanics:mechanics(prompt),
        architecture:{actors:'a',layout:'b',progression:'c',economy:'d',systems:[{name:'n',input:'i',output:'o'}],conflicts:[{problem:'Dota is a known game',resolution:'Use original names'}]},
        steps:[{...reply.steps[0],proofs:[{label:'Move',control:'any',effect:'change',minimum:0}]},{...reply.steps[0],title:'Eroi',prompt:'Adaugă trei eroi noi.'}]})}]}]}))
    const design=await designGame({prompt,format:'auto',autoRoute:true,rich:true},'test',send,vi.fn())
    const request=JSON.parse(String(send.mock.calls[0][1]?.body))
    const {route,assembly}=request.text.format.schema.properties
    expect(assembly).toBeUndefined()
    // Writing from scratch has to name a fact that the engine cannot do.
    expect(route.anyOf.map((r:any)=>[r.properties.assembly.enum,r.properties.nativeGaps?.minItems])).toEqual([[['arena'],undefined],[['custom'],1]])
    expect(request.instructions).toContain('1–12 soldiers per lane')
    expect(request.instructions).not.toContain('one signature mechanic that is unusual for the genre')
    // Rules, tests and notes for an empty file do not send the order back to one.
    expect(design).toMatchObject({engine:'arena',steps:[{check:'controls'},{check:'controls'}]})
    expect(design.mechanics).toBeUndefined()
    expect(nativePlan('arena',design)).toBe(true)
    expect(isGameDesign(design)).toBe(true)
  }
})

test('one sentence over its limit does not lose the plan',async()=>{
  const reply=complexReply(dota,{assembly:'arena'})
  const long=(limit:number)=>('Fiecare echipă apără un cristal și împinge valurile pe culoar. '.repeat(20)).slice(0,limit+90)
  const part={name:long(70),input:long(140),output:long(140)}
  const {design}=await route({prompt:dota,autoRoute:true,rich:true},{...reply,format:'2d',concept:long(420),controls:long(340),goal:long(340),art:long(340),audio:long(340),
    architecture:{actors:long(220),layout:long(220),progression:long(220),economy:long(220),systems:Array(10).fill(part),conflicts:[]},
    roles:[{role:'gameplay',brief:long(300)},{role:'art',brief:long(300)}],
    steps:[{...reply.steps[0],title:long(90),prompt:long(900),acceptance:long(300)}]})
  expect(design.engine).toBe('arena')
  expect(design.format).toBe('3d')
  expect(isGameDesign(design)).toBe(true)
  expect(design.architecture?.systems).toHaveLength(8)
  // A cut text ends with a whole sentence.
  for(const text of [design.concept,design.art,design.steps[0].prompt])expect(text).toMatch(/culoar\.$/)
})

test('a complex MOBA written from scratch keeps the reason with its plan',async()=>{
  const prompt='Joc gen Dota în care eroii construiesc ziduri pe culoare.'
  const {design}=await route({prompt,autoRoute:true,rich:true},
    {...complexReply(prompt,{assembly:'custom',nativeGaps:['eroii construiesc ziduri pe culoare']}),mechanics:mechanics(prompt)})
  expect(design.engine).toBeUndefined()
  expect(design.engineGaps).toEqual(['eroii construiesc ziduri pe culoare'])
  expect(isGameDesign(design)).toBe(true)
  expect(isGameDesign({...design,engineGaps:[1]})).toBe(false)
})

test('a complex order never shrinks to the small ready games, and an unsupported MOBA stays custom',async()=>{
  for(const prompt of ['O vulpe aleargă pe acoperișuri și adună monede.','A first-person maze with keycards and guards.','A 2D MOBA with my own heroes.','A MOBA with 6v6 teams.']){
    const {design,options}=await route({prompt,autoRoute:true,rich:true},{...response('arena',prompt),mechanics:mechanics(prompt)})
    // A tested base is no small ready game: a second step adds the rest.
    expect(options).toEqual(prompt.startsWith('O vulpe')?['custom','platformWorld']:[])
    expect(design.engine).toBeUndefined()
  }
})

test('a title that repeats the request becomes a short name',()=>{
  const frog='A simple one-button game: a frog jumps between lily pads and the pads sink after each landing.'
  expect(gameTitle(frog,'A simple one-button game: a frog jumps between lily pads and')).toBe('Frog jumps between lily pads')
  const owl='3D winter flight: an owl with a lantern clears a valley of ice spirits in 2 minutes.'
  expect(gameTitle(owl,'3D winter flight: an owl with a lantern clears a valley of ')).toBe('Owl with a lantern clears a valley')
  const kept='Lone Ranger 1'
  expect(gameTitle('Lone Ranger 1 is a duel in the desert.',kept)).toBe(kept)
  expect(gameTitle(frog,'Lily Leap')).toBe('Lily Leap')
})
