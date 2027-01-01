import {expect,test,vi} from 'vitest'
import {arenaWorld} from '../../src/arena/project'
import {defaultArena,validArena} from '../../src/arena'
import {baseConfig} from '../../src/game/engine'
import {buildArenaStep} from './arenaBuild'
import type {DedicatedInput} from './dedicatedTypes'

const input:DedicatedInput={
  prompt:'MOBA polar 2v2. Adaugă un cristal în etapa a doua.',index:0,
  design:{title:'Bastionul Boreal',format:'3d',concept:'Apără baza.',controls:'Point and click',goal:'Destroy the enemy core',
    art:'Gheață',audio:'Ambient',constraints:['Două culoare'],
    roles:[{role:'gameplay',brief:'2v2'},{role:'qa',brief:'Verifică harta'}],
    steps:[
      {title:'Arena',prompt:'Creează arena 2v2.',acceptance:'Două baze și două culoare.',check:'controls',roles:['gameplay','qa']},
      {title:'Shop',prompt:'Adaugă un cristal și 750 aur inițial.',acceptance:'Pot cumpăra cristalul.',check:'controls',roles:['gameplay','qa']},
    ]},
}
const patch={supported:true,heroes:[],terrain:[],items:[]}
const ice={...patch,title:'Wrong title',theme:'ice',weather:'snow',art:{boss:true},teamSize:2,lanes:2,
  minutes:6,waveSeconds:20,startingGold:400,rules:{creeps:4}}
const gear={id:'polar',name:'Cristal Polar',color:'#9adcec',cost:900,recipe:[],stat:'damage',amount:25,active:null}
function service(next:unknown){
  const record=vi.fn()
  const send=vi.fn<typeof fetch>().mockImplementation(async()=>Response.json({
    status:'completed',usage:{input_tokens:202,output_tokens:113,input_tokens_details:{cached_tokens:27}},
    output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(next)}]}],
  }))
  return {send,record,run:(stage:DedicatedInput)=>buildArenaStep(stage,'test',send,record),
    request:()=>JSON.parse(send.mock.calls[0][1]!.body as string)}
}
test('MOBA runs native bot, idle, player and purchase tests at every checkpoint without claiming a full victory',async()=>{
  const first=service(ice)
  const game=await first.run(input)
  expect(first.request().text.format.name).toBe('jotcade_arena_v1')
  expect(JSON.parse(first.request().input).request).toContain(input.design.steps[0].prompt)
  expect(first.record).toHaveBeenCalledExactlyOnceWith({inputTokens:202,outputTokens:113,cachedTokens:27})
  expect(game.config).toMatchObject({title:input.design.title,arena:{theme:'ice',weather:'snow',teamSize:2,lanes:2,art:{boss:true}}})
  expect(game.playtest).toMatchObject({status:'partial',won:false,runs:3,ticks:46})
  expect(game.playtest.checks).toEqual(expect.arrayContaining([
    expect.objectContaining({origin:'proof',requirement:'Move order',status:'matched'}),
    expect.objectContaining({origin:'proof',requirement:'Paired bot matches',status:'matched'}),
    expect.objectContaining({origin:'specialist',requirement:'Specialist · qa',status:'matched'}),
    expect.objectContaining({requirement:'Late game and balance',status:'unverified'}),
  ]))
  const snapshot=structuredClone(game.config)
  const next=service({...patch,items:[gear],startingGold:750,teamSize:5,minutes:10,lanes:3,waveSeconds:22})
  const edited=await next.run({...input,index:1,base:game.config,recovery:'Bad item price.'})
  const body=JSON.parse(next.request().input)
  expect(body.current).toMatchObject({teamSize:2,lanes:2,startingGold:400})
  expect(body.request).toContain(input.design.steps[1].prompt)
  expect(JSON.parse(body.history[1].text)).toMatchObject({discardedAttempt:'Bad item price.',completed:[input.design.steps[0].acceptance]})
  expect(game.config).toEqual(snapshot)
  expect(edited.config).toMatchObject({arena:{teamSize:2,lanes:2,minutes:6,waveSeconds:20,weather:'snow',startingGold:750,
    customItems:[{name:'Cristal Polar',amount:25,cost:900}]}})
  expect(edited.playtest).toMatchObject({runs:4,ticks:47})
  expect(edited.playtest.checks).toContainEqual(expect.objectContaining({requirement:'Custom shop purchases',status:'matched'}))
  expect(edited.mechanics.join(' ')).toContain('750 starting gold')
  expect(edited.balance).toMatchObject({status:'kept',changes:[]})
},60000)
test('an explicit rebalance can improve a checkpoint without inventing rule values in the model patch',async()=>{
  const base=arenaWorld({...defaultArena(),teamSize:1,lanes:1,minutes:5,waveSeconds:17},'Duels')
  const saved=structuredClone(base)
  const prompt='Echilibrează automat meciurile.'
  const worker=service(patch)
  const game=await worker.run({...input,prompt,base,design:{...input.design,constraints:[],
    steps:[{...input.design.steps[0],prompt,acceptance:'Ambele echipe joacă în condiții egale.'}]}})
  expect(game.balance).toMatchObject({status:'adjusted',matches:16,ticks:48000,
    before:{matches:4,blueWins:3,redWins:1,sweeps:1},
    candidate:{matches:4,blueWins:2,redWins:2,sweeps:0},
    holdout:{before:{blueWins:1,redWins:3,sweeps:1},candidate:{blueWins:2,redWins:2,sweeps:0}},
    changes:[{setting:'towerHp',from:1400,to:1120},{setting:'coreHp',from:2400,to:1920}]})
  expect(game.config).toMatchObject({title:'Duels',arena:{...base.arena,rules:{towerHp:1120,coreHp:1920}}})
  expect(game.playtest.checks).toContainEqual(expect.objectContaining({requirement:'Paired bot matches',status:'matched'}))
  expect(worker.send).toHaveBeenCalledTimes(1)
  expect(base).toEqual(saved)
},60000)
/** A saved arena whose settings differ from the usual ones, and one step that changes it. */
const settings={teamSize:2,minutes:6,lanes:2,waveSeconds:17,startingGold:600} as const
const change=(prompt:string,next:object,base=arenaWorld({...defaultArena(),...settings},'Arena'))=>{
  const worker=service({...patch,...next})
  return {...worker,base,done:worker.run({...input,prompt,base,design:{...input.design,constraints:[],steps:[{...input.design.steps[0],prompt}]}})}
}
const wish=(want:string,at:string,heroes:string[]=[])=>({want,in:at,heroes})
const left=(game:Awaited<ReturnType<typeof buildArenaStep>>)=>game.playtest.checks
  .filter(c=>c.status==='unverified'&&c.requirement!=='Late game and balance').map(c=>[c.requirement,c.evidence])
test('balancing goes on beside wishes that have another place or none',async()=>{
  const duels=arenaWorld({...defaultArena(),teamSize:1,lanes:1,minutes:5,waveSeconds:17},'Duels')
  const painted=wish('eroi pictați ca în Frostveil','painted'),prompt='Echilibrează automat meciurile. Vreau și eroi pictați ca în Frostveil.'
  // The model lists the balance as a wish too. The matches take care of it, so nobody asks for it again.
  const both=change(prompt,{wishes:[wish('meciuri echilibrate','match'),painted]},duels),game=await both.done
  expect(game.config).toMatchObject({arena:{rules:{towerHp:1120,coreHp:1920}}})
  expect(game.balance?.status).toBe('adjusted')
  expect(left(game)).toEqual([[painted.want,'Paint heroes above the preview makes this.']])
  expect(both.send).toHaveBeenCalledTimes(1)
  // Nothing to adjust: the creator reads both reasons.
  const fixed=arenaWorld({...duels.arena,rules:{towerHp:1120,coreHp:1920}},'Duels')
  await expect(change(prompt,{wishes:[painted]},fixed).done).rejects.toMatchObject({status:422,issue:'unsupported',
    message:expect.stringMatching(/No balance change was saved\. Paint heroes, above the preview/)})
  // What the engine cannot do is the rest of the request, never the balance.
  await expect(change('Balance the game and add talking animals',{wishes:[wish('talking animals','unavailable')]},fixed).done).rejects.toMatchObject({
    message:expect.stringMatching(/No balance change was saved\. The battle engine cannot do the rest of this request yet\.$/)})
},60000)
test('a size next to the wish for balance is a setting of its own',async()=>{
  const duels=arenaWorld({...defaultArena(),teamSize:1,lanes:1,minutes:5,waveSeconds:17},'Duels'),wishes=[wish('balanced 2v2 matches','match')]
  const prompt='Make it 2v2 and balance the matches',{send,run}=service({...patch,wishes,teamSize:2})
  // The first answer forgets the size, so the model is asked once more.
  send.mockResolvedValueOnce(Response.json({status:'completed',usage:{input_tokens:1,output_tokens:1,input_tokens_details:{cached_tokens:0}},
    output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({...patch,wishes})}]}]}))
  const game=await run({...input,prompt,base:duels,design:{...input.design,constraints:[],steps:[{...input.design.steps[0],prompt}]}})
  expect(game.config).toMatchObject({arena:{teamSize:2}})
  expect(send).toHaveBeenCalledTimes(2)
},60000)
test('a wish keeps its settings in any wording, and a filled blank stays out',async()=>{
  // Some models fill every blank with the usual value.
  const blanks={teamSize:5,lanes:3,minutes:10,waveSeconds:22,startingGold:450,towerPower:100,fog:true}
  const faster={heroes:[{id:'flint',speed:66}]}
  const cases:[string,object,object][]=[
    ['Vreau 3 eroi de fiecare parte',{teamSize:3,wishes:[wish('3 eroi de fiecare parte','match')]},{teamSize:3}],
    ['I want five heroes on each side',{teamSize:5,wishes:[wish('five heroes on each side','match')]},{teamSize:5}],
    ['Tres héroes por lado',{teamSize:3,wishes:[wish('tres héroes por lado','match')]},{teamSize:3}],
    ['Trei la trei și eroi mai rapizi',{...faster,teamSize:3},{teamSize:3}],
    ['O singură linie pe mijloc și eroi mai rapizi',{...faster,lanes:1,roads:['diagonal'],wishes:[wish('o singură linie pe mijloc','routes')]},{lanes:1}],
    ['Soldații să vină la 15 secunde și 1000 de aur la început',{waveSeconds:15,startingGold:1000,wishes:[wish('soldați la 15 secunde','match')]},{waveSeconds:15,startingGold:1000}],
    ['Soldiers every 15s and 1000 starting gold',{waveSeconds:15,startingGold:1000},{waveSeconds:15,startingGold:1000}],
    ['Everyone sees the whole map, heroes move faster',{...faster,fog:false,wishes:[wish('whole map open','match')]},{fog:false}],
    ['Heroes respawn after 3 seconds',{...blanks,rules:[{name:'respawnSeconds',value:3}],wishes:[wish('respawn after 3 seconds','match')]},{}],
    ['Give Flint 10 more armor',{...blanks,heroes:[{id:'flint',armor:40}],wishes:[wish('10 more armor for Flint','heroNumbers',['flint'])]},{}],
    ['Keep the teams and the lanes, heroes move faster',{...blanks,...faster,wishes:[wish('faster heroes','heroNumbers')]},{}],
    // A word that often belongs to something else neither hides the wish next to it nor opens a filled blank.
    ['Start with 1000 coins and five champions each',{startingGold:1000,teamSize:5,wishes:[wish('1000 coins at the start','match'),wish('five champions each','match')]},{startingGold:1000,teamSize:5}],
    ['Soldații să vină mai des pe fiecare linie',{waveSeconds:12,wishes:[wish('soldați mai des pe fiecare linie','match')]},{waveSeconds:12}],
    ['Vreau 5 la 5 pe trei trasee',{teamSize:5,lanes:3,wishes:[wish('5 la 5','match'),wish('trei trasee','routes')]},{teamSize:5,lanes:3}],
    ['Un erou tanc pentru prima linie',{...blanks,...faster,wishes:[wish('un erou tanc pentru prima linie','roster')]},{}],
    ['Eroi mai rapizi, dar lasă liniile așa cum sunt',{...blanks,...faster,wishes:[wish('eroi mai rapizi','heroNumbers')]},{}],
    ['Heroes come back sooner after they die',{...blanks,rules:[{name:'respawnSeconds',value:3}],wishes:[wish('shorter respawn','match')]},{}],
    ['Nu schimba echipele. Eroii să fie mai rapizi.',{...blanks,...faster,wishes:[wish('echipele rămân la fel','saved'),wish('eroi mai rapizi','heroNumbers')]},{}],
  ]
  for(const [prompt,answer,right] of cases){
    const game=await change(prompt,answer).done
    expect((game.config as {arena:object}).arena,prompt).toMatchObject({...settings,...right})
    expect(left(game),prompt).toEqual([])
  }
},120000)
test('a second question about the same change is part of its bill',async()=>{
  const {run,send,record}=service(patch),prompt='Poison for Flint and rain'
  const reply=(next:object)=>Response.json({status:'completed',usage:{input_tokens:300,output_tokens:50,input_tokens_details:{cached_tokens:100}},
    output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({...patch,weather:'rain',...next})}]}]})
  const wishes=[wish('poison for Flint','weaponPowers',['flint']),wish('rain','sky')]
  send.mockResolvedValueOnce(reply({wishes})).mockResolvedValueOnce(reply({wishes,heroes:[{id:'flint',attackEffect:'poison'}]}))
  const game=await run({...input,prompt,base:arenaWorld({...defaultArena(),...settings},'Arena'),design:{...input.design,constraints:[],steps:[{...input.design.steps[0],prompt}]}})
  expect(left(game)).toEqual([])
  expect(send).toHaveBeenCalledTimes(2)
  expect(record.mock.calls.map(([usage])=>usage)).toEqual([
    {inputTokens:300,cachedTokens:100,outputTokens:50},{inputTokens:600,cachedTokens:200,outputTokens:100}])
},30000)
test('MOBA keeps earlier native objects and the existing roster on a visual repair',async()=>{
  const base=arenaWorld({...defaultArena(),teamSize:1,lanes:1,terrain:[{kind:'camp',x:330,y:300}],
    sculpt:[[425,450,10]]},'Cliffside')
  const worker=service({...patch,weather:'rain',title:'Ignore'})
  const game=await worker.run({...input,base,index:1,repair:'Increase foreground contrast.'})
  expect(game.config).toMatchObject({title:'Cliffside',arena:{...base.arena,weather:'rain'}})
  expect(JSON.parse(worker.request().input).current).not.toHaveProperty('sculpt')
  expect(JSON.parse(worker.request().input).history[1].text).toContain('Increase foreground contrast.')
},30000)
test('MOBA rejects stale, wrong-engine and unsupported inputs with no automatic provider replay',async()=>{
  const worker=service(ice)
  for(const stage of [{...input,index:1},{...input,index:2},{...input,base:baseConfig},{...input,repair:'No base.'}]){
    await expect(worker.run(stage)).rejects.toMatchObject({status:400})
  }
  expect(worker.send).not.toHaveBeenCalled()
  await expect(service({supported:false}).run(input)).rejects.toMatchObject({status:422,issue:'unsupported'})
  worker.send.mockRejectedValueOnce(new Error('interrupted'))
  await expect(worker.run(input)).rejects.toThrow('interrupted')
  expect(worker.send).toHaveBeenCalledTimes(1)
  expect(worker.record).not.toHaveBeenCalled()
})
test('MOBA rejects no-op patches and identifies invalid modules for a bounded rebuild',async()=>{
  const stage={...input,base:arenaWorld(),index:1}
  for(const proposal of [{...patch,title:'Rename'},{...patch,timeOfDay:'dynamic',weather:'dynamic',rules:{creeps:4}}])
    await expect(service(proposal).run(stage)).rejects.toMatchObject({status:422,issue:'no_change'})
  const broken=service({...patch,items:[{...gear,color:'polar'}]})
  await expect(broken.run(stage)).rejects.toMatchObject({status:422,issue:'rules',message:expect.stringContaining('item')})
  expect(broken.record).toHaveBeenCalledTimes(1)
})
test('an answer that passes its limits by a little is brought back instead of being paid for twice',async()=>{
  const long='Lancea aurorei care străpunge gheața veche și cheamă furtuna'
  const kit=[{kind:'bolt',name:long,power:9000,cooldown:0,range:400,radius:null,mana:900,seconds:null,strength:null,also:null},'dash','nova','meteor']
  const game=await service({...patch,teamSize:9,minutes:60,roster:['aurora','nobody','aurora'],
    heroes:[{id:'aurora',role:'mage',name:'Aurora <Regina>',hp:40000,abilities:kit}],
    items:[{...gear,amount:900},{...gear,id:'crown',cost:300,recipe:['polar']},{...gear,id:'orb',cost:1200,recipe:['missing']},{...gear,id:'halo',cost:1500,recipe:['polar']}]}).run(input)
  const {arena}=game.config as {arena:any}
  expect(arena).toMatchObject({teamSize:5,minutes:45,heroes:['aurora']})
  expect(arena.customHeroes[0]).toMatchObject({name:'Aurora Regina',hp:6000,abilities:[{name:'Lancea aurorei care străpunge gheața',power:2000,cooldown:1,range:220,mana:455},{},{},{}]})
  expect(arena.customItems.map((i:any)=>[i.id,i.amount,i.recipe])).toEqual([['polar',500,[]],['crown',25,[]],['orb',25,[]],['halo',25,['polar']]])
  expect(validArena(arena)).toBe(true)
},60000)
test('MOBA replays high-density 5v5 starts with custom heroes and identical evidence',async()=>{
  const proposal={...patch,teamSize:5,lanes:3,rules:{creeps:12},heroes:[{id:'flicker',role:'mage',name:'Flicker',
    abilities:['shield','frost','nova','drain']}]}
  const game=await service(proposal).run(input)
  expect('arena' in game.config&&validArena(game.config.arena)).toBe(true)
  expect(game.playtest.checks).toContainEqual(expect.objectContaining({requirement:'Custom hero abilities',status:'matched'}))
  expect(game.playtest).toEqual((await service(proposal).run(input)).playtest)
},60000)
test('MOBA can activate targeted, point and self abilities in the native combat loop',async()=>{
  const heroes=['bolt','dash','nova','mend','frost','stun','haste','poison','meteor','drain'].map((kind,i)=>({
    id:'tester'+i,role:'mage',name:'Hero '+i,abilities:[kind,'blink','shield','meteor'],
  }))
  const game=await service({...patch,heroes}).run(input)
  expect(game.playtest.runs).toBe(13)
  expect(game.playtest.won).toBe(false)
},30000)
