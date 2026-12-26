import { expect,test,vi } from 'vitest'
import { expandPlatformer } from '../../server/platformer'
import { compatibilitySource } from '../catalog'
import { createWorld,frame,inputLimit,restoreStage,tickWorld,validateWorld,type WorldSpec } from './rules'
import { campaignStages, stageWorld } from './stages'
import { stageMoves } from './stage-playtest'
import { ACCEPT,CHAIN,CLAIM,acceptCommand,decodeChain,encodeChain,priorVariant,questFor,questForGoal,questLimits,questOptions,validChain,type QuestGoal } from './quests'
import { BUY } from './shop'
import { decodeWorldInput,encodeWorldInput,verifyWorld,validWorldTape,WORLD_INPUTS } from './resume'

const single=expandPlatformer({kind:'platformer',title:'Giovanni',heroName:'Giovanni',theme:'garden',
  route:'terraces',heroColor:'orange',pickup:'coin',hazard:'spikes',lives:3,seconds:60,key:'none',goal:'rescue'})
const story:WorldSpec={...single,quests:true,stages:campaignStages('garden',15)}
const game:WorldSpec={...story,shop:true,stages:story.stages!.map((s,i)=>({...s,
  doubleJump:true,dash:true,weapon:'blaster',powerups:'both',moving:true,enemies:true,...((i+1)%5?{}:{boss:true})}))}
const adaptive:WorldSpec={...game,npcChat:true}
const cp=(tape:string)=>({schema:2 as const,config:'story',tick:tape.length,tape})
function play(spec:WorldSpec){
  const world=createWorld(spec)
  let tape=''
  function move(mask:number){tickWorld(world,mask);tape+=encodeWorldInput(mask)}
  return {world,move,checkpoint:()=>cp(tape)}
}

test('quests are opt-in and old campaigns keep their original compatibility and tape format',()=>{
  const {quests,...old}=game
  expect(validateWorld(game)).toBeNull()
  expect(validateWorld(story)).toBeNull()
  expect(validateWorld({...old,quests:false})).toBeTruthy()
  expect(validateWorld({...single,quests})).toBeTruthy()
  expect(validateWorld({...story,stages:campaignStages('garden',5)})).toBeTruthy()
  expect(compatibilitySource(game)).not.toEqual(compatibilitySource(old))
  expect(compatibilitySource(game)).toEqual(compatibilitySource({...game,title:'New name'}))
  expect(validWorldTape(cp('@'),'story',old)).toBe(false)
  expect(validWorldTape(cp('!'),'story',story)).toBe(false)
  expect(verifyWorld(story,cp('@'),'story')?.result.score).toBe(0)
  expect(createWorld(old).variables.quest).toBeUndefined()
})

test('every objective matches a real level, including stages where the creator removed encounters',()=>{
  const tasks=game.stages!.map((stage,i)=>questFor(stage,i+1,true))
  expect(new Set(tasks.map(q=>q.title)).size).toBe(15)
  expect(new Set(tasks.map(q=>q.name))).toEqual(new Set(['Pip','Nori','Lux']))
  expect(new Set(tasks.map(q=>q.kind))).toEqual(new Set(['coins','flag','patrol','boss']))
  for(const config of [story,game])for(const [i,stage] of config.stages!.entries()){
    const q=questFor(stage,i+1,config.shop)
    const w=createWorld(stageWorld(config,i))
    expect(w.mission).toEqual({kind:q.kind,goal:q.goal,points:q.points,coins:q.coins,guide:q.guide})
    expect(w.variables.mission).toBe(i+1)
    expect(q.intro && q.hint && q.story && q.thanks).toBeTruthy()
    if(!stage.enemies)expect(q.kind).not.toBe('patrol')
    if(!stage.boss)expect(q.kind).not.toBe('boss')
  }
})

test('a player can accept after exploring and claim exactly once without advancing time or the gate counter',()=>{
  const {world:w,move,checkpoint}=play(game)
  for(const m of stageMoves(game.stages![0])){
    move(m)
    if(w.variables.collected===3)break
  }
  const before=frame(w)
  expect(w.variables).toMatchObject({quest:0,questStep:3,questDone:1,journal:0,wallet:3})
  move(ACCEPT)
  move(CLAIM)
  expect(w.variables).toMatchObject({quest:2,questDone:1,journal:1,wallet:6,collected:3})
  expect(frame(w).objects).toEqual(before.objects)
  expect(w.stageTick).toBe(before.stageTick)
  expect(w.score).toBe(before.score+50)
  expect(w.stageScore).toBe(before.stageScore!+50)
  move(BUY+2)
  expect(w.variables).toMatchObject({wallet:0,pull:1})
  expect(verifyWorld(game,checkpoint(),'story')?.result.score).toBe(w.score)
  const previous=w.score
  move(CLAIM)
  expect(w.status).toBe('error')
  expect(w.score).toBe(previous)
  expect(verifyWorld(game,checkpoint(),'story')).toBeNull()
})

test('replay rejects duplicate, premature and forged quest rewards',()=>{
  for(const tape of ['+','@@','@+','A@A+','@AA@','@!','@#'])
    expect(verifyWorld(game,cp(tape),'story')).toBeNull()
  expect(verifyWorld(game,{...cp('A'),journal:15},'story')).toBeNull()
  expect(verifyWorld(game,{...cp('A'),questDone:1},'story')).toBeNull()
})

test('stage preview uses the right guide and supports a quest without a shop or a campaign save',()=>{
  const spec=stageWorld(story,6)
  const {world:w,move}=play(spec)
  move(ACCEPT)
  for(const mask of stageMoves(story.stages![6])){
    move(mask)
    if(w.variables.questDone)break
  }
  const before=frame(w)
  move(CLAIM)
  expect(w.variables).toMatchObject({quest:2,journal:64})
  expect(w.variables.wallet).toBeUndefined()
  expect(w.score).toBe(before.score+75)
  expect(frame(w).stageTick).toBe(before.stageTick)
})

test('an unfinished offer remains optional and cannot award points automatically',()=>{
  const {world:w,move}=play(story)
  for(const mask of stageMoves(story.stages![0])){
    move(mask)
    if(w.stage===2)break
  }
  expect(w.stage).toBe(2)
  expect(w.score).toBe(100+(story.stages![0].platforms.length-2)*10)
  expect(w.variables).toMatchObject({journal:0,quest:0,questDone:0,questStep:0})
})

test('all fifteen accepted missions auto-pay exactly once including the final boss and replay from saved gates',()=>{
  const {world:w,move,checkpoint}=play(game)
  let coins=0
  for(const [i,stage] of game.stages!.entries()){
    const mission=questFor(stage,i+1,true)
    expect(w.stage).toBe(i+1)
    expect(w.variables).toMatchObject({quest:0,questStep:0,journal:(1<<i)-1})
    move(ACCEPT)
    for(const mask of stageMoves(stage)){
      move(mask)
      if(w.stage!==i+1 || w.status!=='running')break
    }
    coins+=stage.platforms.length-2+mission.coins
    expect(w.variables.journal,'stage '+(i+1)).toBe((1<<(i+1))-1)
    expect(w.variables.wallet).toBe(coins)
    if(![0,4,9,13,14].includes(i))continue
    const checkpointAtGate=checkpoint()
    const verified=verifyWorld(game,checkpointAtGate,'story')!
    expect(verified.result.score).toBe(w.score)
    if(i===14)break
    expect(verified.boundary?.journal).toBe(w.variables.journal)
    const previous={checkpoint:checkpointAtGate,boundary:verified.boundary}
    const cached=verifyWorld(game,cp(checkpointAtGate.tape+'@'),'story',previous)!
    expect(cached.replayedTicks).toBe(1)
    expect(cached.result).toEqual(verifyWorld(game,cp(checkpointAtGate.tape+'@'),'story')?.result)
  }
  expect(w.status).toBe('won')
  expect(w.score).toBe(6115+5*(50+75+100))
  expect(w.variables.quest).toBe(2)
  expect(createWorld(game).variables.journal).toBe(0)
})

test('adaptive choices require quests, a separate save slot and an enabled route',()=>{
  const {quests,...plain}=adaptive
  expect(validateWorld(plain)).toBeTruthy()
  expect(validateWorld({...game,npcChat:false})).toBeTruthy()
  expect(validateWorld({...game,npcChat:'yes'})).toBeTruthy()
  expect(validateWorld(adaptive)).toBeNull()
  expect(stageWorld(adaptive,0)).toMatchObject({quests,npcChat:true})
  expect(compatibilitySource(adaptive)).not.toEqual(compatibilitySource(game))
  expect(compatibilitySource(stageWorld(adaptive,0))).not.toEqual(compatibilitySource(stageWorld(game,0)))
  expect(WORLD_INPUTS.slice(68)).toBe('@+$%&=?')
  expect(new Set(WORLD_INPUTS).size).toBe(WORLD_INPUTS.length)
  for(const code of WORLD_INPUTS.slice(70)){
    expect(validWorldTape(cp(code),'story',game)).toBe(false)
    expect(verifyWorld(game,cp(code),'story')).toBeNull()
    expect(verifyWorld(adaptive,cp(code),'story')?.result.status).toBe('running')
  }
  expect(acceptCommand(stageWorld(game,0),1,1)).toBeUndefined()
  expect(acceptCommand(stageWorld(game,0),1,0)).toBe(ACCEPT)
  const old=createWorld(game)
  tickWorld(old,70)
  expect(old.status).toBe('error')
  for(const bad of [-1,1.5,6,NaN,Infinity])expect(acceptCommand(stageWorld(adaptive,0),1,bad)).toBeUndefined()
  for(const tape of ['@$', '$@', '$$', '$%', '$+', '$A+', 'A?&', '%!','%+@','/'])
    expect(verifyWorld(adaptive,cp(tape),'story')).toBeNull()
  expect(verifyWorld({...story,npcChat:true},cp('?'),'story')).toBeNull()
  expect(verifyWorld(adaptive,{...cp('$'),questVariant:2},'story')).toBeNull()
})

test('available objectives are unique and agree with the interpreter on each route',()=>{
  for(const config of [adaptive,{...story,npcChat:true as const}]){
    for(const [i,s] of config.stages!.entries()){
      const choices=questOptions(s,i+1,config.shop)
      expect(choices[0]).toEqual(questFor(s,i+1,config.shop))
      expect(new Set(choices.map(q=>q.kind+q.goal)).size).toBe(choices.length)
      expect(choices.some(q=>q.kind==='patrol')).toBe(!!s.enemies)
      expect(choices.some(q=>q.kind==='boss')).toBe(!!s.boss)
      expect(choices.some(q=>q.kind==='coins' && q.goal===1)).toBe(true)
      expect(choices.some(q=>q.kind==='coins' && q.goal===s.platforms.length-2)).toBe(true)
      const scene=stageWorld(config,i)
      for(let variant=0;variant<=5;variant++){
        const q=choices.find(o=>o.variant===variant)
        const command=acceptCommand(scene,i+1,variant)
        const w=createWorld(scene)
        tickWorld(w,variant?CLAIM+variant:ACCEPT)
        if(!q){
          expect(command).toBeUndefined()
          expect(w.status).toBe('error')
          continue
        }
        expect(command).toBe(variant?CLAIM+variant:ACCEPT)
        expect(w.status).toBe('running')
        expect(w.mission).toMatchObject({kind:q.kind,goal:q.goal,points:q.points,coins:q.coins})
        expect(q).toEqual(questFor(s,i+1,config.shop,variant))
        expect(w.variables).toMatchObject({quest:1,questVariant:variant})
        expect(priorVariant(w.variables.questHistory,i+1)).toBe(variant)
      }
    }
  }
})

test('accepting a different objective re-evaluates past progress without reusing the default completion flag',()=>{
  for(const variant of [1,2]){
    const {world:w,move,checkpoint}=play(adaptive)
    for(const key of stageMoves(adaptive.stages![0])){
      move(key)
      if(w.variables.collected===3)break
    }
    expect(w.variables.questDone).toBe(1)
    const {stageTick,score}=w
    move(CLAIM+variant)
    expect(w.stageTick).toBe(stageTick)
    expect(w.variables).toMatchObject({quest:1,questVariant:variant,questDone:variant===1?1:0,questStep:variant===1?1:3})
    move(CLAIM)
    if(variant===2){
      expect(w.status).toBe('error')
      expect(w.score).toBe(score)
      expect(verifyWorld(adaptive,checkpoint(),'story')).toBeNull()
    }else{
      expect(w.status).toBe('running')
      expect(w.score).toBe(score+50)
      expect(w.variables).toMatchObject({wallet:6,collected:3,journal:1})
      expect(verifyWorld(adaptive,checkpoint(),'story')?.result.score).toBe(w.score)
      move(CLAIM)
      expect(w.status).toBe('error')
      expect(w.score).toBe(score+50)
      expect(verifyWorld(adaptive,checkpoint(),'story')).toBeNull()
    }
  }
})

test('optional alternatives pay once across 15 stages and preserve the selected titles after verified resume',()=>{
  const {world:w,move,checkpoint}=play(adaptive)
  const variants=[1,2,3,4,5,1,2,3,4,5,1,2,3,4,5]
  for(const [i,s] of adaptive.stages!.entries()){
    expect(w.stage).toBe(i+1)
    expect(w.variables.questVariant).toBe(0)
    move(CLAIM+variants[i])
    for(const key of stageMoves(s)){
      move(key)
      if(w.stage!==i+1 || w.status!=='running')break
    }
    expect(w.variables.journal,'stage '+(i+1)).toBe(2**(i+1)-1)
  }
  expect(w.status).toBe('won')
  expect(w.score).toBe(6115+5*(50+75+100))
  const saved=checkpoint()
  const verified=verifyWorld(adaptive,saved,'story')!
  expect(verified.result.score).toBe(w.score)
  const b=verified.boundary!
  expect(b.index).toBe(14)
  const resumed=restoreStage(adaptive,b.index,b.score,b.lives,b.tick,b.heldAtGate,b.bag,b.journal,b.questHistory)
  const partial=cp(saved.tape.slice(0,b.tick))
  const cached=verifyWorld(adaptive,saved,'story',{checkpoint:partial,boundary:b})!
  expect(cached.replayedTicks).toBe(saved.tick-b.tick)
  expect(cached.result).toEqual(verified.result)
  expect(resumed.variables.questHistory).toBe(b.questHistory)
  for(const [i,s] of adaptive.stages!.entries()){
    const chosen=priorVariant(w.variables.questHistory,i+1)
    expect(chosen).toBe(variants[i])
    expect(priorVariant(resumed.variables.questHistory,i+1)).toBe(i===14?0:chosen)
    expect(questFor(s,i+1,true,chosen).variant).toBe(chosen)
  }
  expect(verifyWorld(adaptive,saved,'story',{checkpoint:partial,boundary:{...b,questHistory:6**14}})).toBeNull()
})

const coins=(goal:number):QuestGoal=>({kind:'coins',goal})
const flag=(goal:number):QuestGoal=>({kind:'flag',goal})
const guard=(goal:number):QuestGoal=>({kind:'patrol',goal})
const boss:QuestGoal={kind:'boss',goal:1}

test('chain limits match actual route actors and reject invalid goals or extra effects',()=>{
  for(const spec of [story,adaptive])for(const [i,stage] of spec.stages!.entries()){
    const map=stageWorld(spec,i)
    const count=(pattern:RegExp)=>map.objects.filter(o=>pattern.test(o.id)).length
    expect(questLimits(stage)).toEqual({
      coins:count(/^prize\d+$/),flag:count(/^flag\d+$/),patrol:count(/^foe\d+$/),boss:count(/^boss$/),
    })
  }
  const limits=questLimits(adaptive.stages![0])
  expect(validChain([coins(1),flag(2),coins(16)],limits)).toBe(true)
  expect(validChain([guard(2),flag(2),boss],questLimits(adaptive.stages![4]))).toBe(true)
  expect(validChain([guard(1)],questLimits(story.stages![0]))).toBe(false)
  for(const goals of [null,{},[],Array(2),[coins(1),coins(2),coins(3),coins(4)],[coins(0)],[coins(-1)],
    [coins(17)],[guard(3)],[flag(3)],[boss],[coins(1.5)],[coins(NaN)],[coins(Infinity)],
    [coins(1),flag(1),coins(1)],[flag(2),flag(1)],[guard(2),guard(1)],
    [{kind:'coins',goal:'1'}],[{kind:'__proto__',goal:1}],[{kind:'flag',goal:1,points:9000}]])
    expect(validChain(goals,limits)).toBe(false)
  expect(validChain([boss,flag(2)],questLimits(adaptive.stages![14]))).toBe(false)
  expect(questForGoal(adaptive.stages![14],15,true,guard(3))).toMatchObject({
    variant:0,goal:3,objective:'Defeat 3 patrolling enemies.',points:100,coins:5,
  })
  expect(questForGoal(story.stages![0],1,false,coins(7)).coins).toBe(0)
})

test('chain input is atomic, canonical, opt-in, and never aliases an older action',()=>{
  for(const [i,symbol] of [...WORLD_INPUTS].entries()){
    expect(encodeWorldInput(i)).toBe(symbol)
    expect(decodeWorldInput(symbol,0)).toBe(i)
  }
  for(const path of [[coins(1)],[coins(1),coins(4)],[coins(1),flag(1),guard(1)],[guard(3),guard(4),boss]]){
    const code=encodeChain(path)
    expect(decodeChain(code)).toEqual(path)
    const text=encodeWorldInput(CHAIN+code)
    expect(text.length).toBe(3)
    expect(decodeWorldInput('A'+text,1)).toBe(CHAIN+code)
    expect(validWorldTape(cp(text),'story',adaptive)).toBe(true)
    expect(validWorldTape(cp(text),'story',game)).toBe(false)
    for(const partial of [text[0],text.slice(0,2),text.slice(0,2)+'+',text[0]+'##',':AA',':A_',':gA']){
      expect(validWorldTape(cp(partial),'story',adaptive)).toBe(false)
      expect(verifyWorld(adaptive,cp(partial),'story')).toBeNull()
    }
  }
  const scene=stageWorld(adaptive,0)
  expect(acceptCommand(scene,1,[coins(1)])).toBe(CHAIN+1)
  expect(acceptCommand(stageWorld(game,0),1,[coins(1)])).toBeUndefined()
  expect(acceptCommand(scene,1,[boss])).toBeUndefined()
  for(const code of [0,-1,1.5,31,32,32*32+1,32768,2*32+1,30*32+1]){
    expect(decodeChain(code)).toEqual([])
  }
  const text=encodeWorldInput(CHAIN+1)
  for(const bad of [text+'+',text+text,text+'@','@'+text,encodeWorldInput(CHAIN+encodeChain([boss]))])
    expect(verifyWorld(adaptive,cp(bad),'story')).toBeNull()
  expect(verifyWorld(game,cp(text),'story')).toBeNull()
  expect(inputLimit(adaptive)).toBeGreaterThan(inputLimit(game))
})

test('late acceptance credits earlier actions, pays each step once and keeps the clock paused',()=>{
  const spec=stageWorld(adaptive,0)
  const {world:w,move,checkpoint}=play(spec)
  for(const key of stageMoves(adaptive.stages![0])){
    move(key)
    if(w.variables.collected===3)break
  }
  const before=frame(w)
  const goals=[coins(1),coins(2),coins(3)]
  move(CHAIN+encodeChain(goals))
  expect(w.tick).toBe(before.tick+3)
  expect(w.variables).toMatchObject({quest:1,questVariant:0,questCount:3,questIndex:0,chainJournal:1,journal:0})
  for(let i=0;i<3;i++){
    expect(w.variables).toMatchObject({quest:1,questStep:i+1,questDone:1,questIndex:i,journal:0})
    expect(w.mission).toMatchObject(goals[i])
    move(CLAIM)
    expect(frame(w).stageTick).toBe(before.stageTick)
    expect(w.score).toBe(before.score+50*(i+1))
    expect(w.variables.wallet).toBe(3+3*(i+1))
    expect(verifyWorld(spec,checkpoint(),'story')?.result.score).toBe(w.score)
  }
  expect(w.variables).toMatchObject({quest:2,questIndex:2,questDone:1,journal:1})
  move(CLAIM)
  expect(w.status).toBe('error')
  expect(verifyWorld(spec,checkpoint(),'story')).toBeNull()
})

test('an incomplete step blocks later steps even when their counters are already satisfied',()=>{
  const {world:w,move,checkpoint}=play(adaptive)
  move(CHAIN+encodeChain([coins(1),flag(2),coins(3)]))
  for(const key of stageMoves(adaptive.stages![0])){
    move(key)
    if(w.variables.collected===4)break
  }
  move(CLAIM)
  expect(w.variables).toMatchObject({quest:1,questIndex:1,questDone:0,journal:0,wallet:7})
  const score=w.score
  move(CLAIM)
  expect(w.status).toBe('error')
  expect(w.score).toBe(score)
  expect(verifyWorld(adaptive,checkpoint(),'story')).toBeNull()
})

test('all 45 steps settle at the exits including the final boss, with full and incremental replay',()=>{
  const {world:w,move,checkpoint}=play(adaptive)
  let balance=0
  for(const [i,s] of adaptive.stages!.entries()){
    expect(w.variables).toMatchObject({questCount:0,questChain:0,questIndex:0,journal:2**i-1,chainJournal:2**i-1})
    const goals=[coins(2),flag(1),s.boss?boss:guard(1)]
    move(CHAIN+encodeChain(goals))
    for(const key of stageMoves(s)){
      move(key)
      if(w.stage!==i+1 || w.status!=='running')break
    }
    balance+=s.platforms.length-2+3*questFor(s,i+1,true).coins
    expect(w.variables.wallet).toBe(balance)
    expect(w.variables.journal).toBe(2**(i+1)-1)
  }
  expect(w.status).toBe('won')
  expect(w.score).toBe(6115+15*(50+75+100))
  const saved=checkpoint(),verified=verifyWorld(adaptive,saved,'story')!
  expect(saved.tick).toBe(w.tick)
  expect(verified.result.score).toBe(w.score)
  const boundary=verified.boundary!
  expect(boundary.chainJournal).toBe(2**14-1)
  const prior={checkpoint:cp(saved.tape.slice(0,boundary.tick)),boundary}
  expect(verifyWorld(adaptive,saved,'story',prior)?.result).toEqual(verified.result)
  for(const length of [1,2])expect(verifyWorld(adaptive,cp(saved.tape.slice(0,boundary.tick+length)),'story',prior)).toBeNull()
})

test('simulation worker accepts a complete chain in one message and rejects partial saves or mixed batches',async()=>{
  const command=CHAIN+encodeChain([coins(2),flag(1)])
  const text=encodeWorldInput(command)
  const run=async(tape:string,moves?:number[])=>{
    vi.resetModules()
    const worker={postMessage:vi.fn(),onmessage:(_event:{data:unknown})=>{}}
    vi.stubGlobal('self',worker)
    await import('./simulation.worker')
    worker.onmessage({data:{spec:adaptive,tape}})
    if(moves)worker.onmessage({data:moves})
    return worker.postMessage.mock.calls.at(-1)?.[0]
  }
  try{
    const live=await run('',[command])
    expect(live).toMatchObject({inputs:text,frame:{tick:3,stageTick:0,variables:{questCount:2,questIndex:0}}})
    expect((await run(text)).frame).toEqual(live.frame)
    expect(await run(text.slice(0,2))).toBeNull()
    expect(await run('',[command,0])).toBeNull()
    expect(await run('',[0,command])).toBeNull()
    expect(await run('',[CHAIN])).toBeNull()
  }finally{vi.unstubAllGlobals()}
})
