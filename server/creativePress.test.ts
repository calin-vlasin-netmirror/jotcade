import {expect,it,vi} from 'vitest'
import {prepareCreative,generateCreative} from './creative'
import {pressBrief,checkPress} from './creativePress'
import {applyProgram} from './creativeProgram'
import {expandComposition} from './creativeComposition'
import {runInteractions} from './creativeInteractions'
import {inputNotes,withKeyCode,withArrowTaps} from './creativeControls'

const ending=' One press per action. Award exactly 82 points and win on the final successful action. No other scoring.'
const question='Two distinct taps on Space, then Q unlocks a hatch. Holding Space counts once.'+ending
const simple='Q lights a torch. E opens the gate if lit.'+ending
const game={result:'project',format:'2d',title:'Beacon',objective:'Press Space twice then Q.',memory:'',
  init:['s.n=0'],update:[],draw:["circle(200,200,30,'#223344')"],modules:[]}
const schemaFor=(q:string)=>JSON.parse(prepareCreative(q,undefined,[],'2d').body).text.format.schema.properties.composition.anyOf[1].properties.tests
const verdict={checks:[{requirement:'Gate',status:'matched',evidence:'Opened'}],problems:[],tests:[]}
const patch=(then:string)=>({...game,objective:'Q then E.',composition:{systems:[
  {id:'light',label:'Light the torch',dependsOn:[],update:{on:'pressC',when:'true',ticks:1,then:[then]}},
  {id:'gate',label:'Open the gate',dependsOn:['light'],update:{on:'pressB',when:'s.n===1',ticks:1,then:['score(82);win();']}},
],remove:[],tests:[{actions:['c','b'],field:'won',op:'eq',value:1},{actions:['b'],field:'score',op:'eq',value:0}]}})

it('distinguishes keyboard taps, Romanian verbs, directions, simultaneous and repeated inputs',()=>{
  expect(inputNotes(question).guidance).not.toContain('Pointer positions')
  expect(inputNotes(simple+' Use a mouse too.').guidance).toContain('Pointer positions')
  expect(inputNotes('Tap at the center with a pointer').guidance).toContain('Pointer positions')
  expect(pressBrief(question)).toMatchObject({commands:['a','wait','a','c'],twice:'a',score:82})
  expect(pressBrief('Space picks up the battery, Q installs it, Right exits.'+ending)?.commands).toEqual(['a','c','right'])
  expect(pressBrief('E aprinde becul. Stânga dacă e lumină. E deschide. Câștig exact 26 puncte doar la ultima acțiune. O apăsare per acțiune.')).toMatchObject({commands:['b','left','b'],score:26})
  expect(pressBrief('Apasă simultan Stânga și Dreapta, apoi Spațiu. O apăsare per acțiune.')?.commands).toEqual(['left+right','a'])
  expect(pressBrief('Tap a tile to claim it.')).toBeUndefined()
})

it('keeps negative checks inside a resettable sequence and separates repeated button roles',()=>{
  const notes=inputNotes('Play Up, Left, Down in order. Wrong presses reset the sequence. E ends the game.'+ending)
  expect(notes.order).toBe('up left down')
  expect(notes.guidance).toContain('["up","down","left","down"]')
  expect(inputNotes('Up, Left, Down in order. E ends the game.'+ending).guidance).not.toContain('interrupt the code')
  expect(inputNotes('E attaches. Up moves. E detaches. Q delivers.'+ending).guidance).toContain('mutually exclusive')
})

it('runs an explicit code once per edge before the finishing action and resets partial progress',async()=>{
  const q='Enter Left, Down, Right in order. Wrong inputs reset the code. Q opens the door.'+ending
  const req=prepareCreative(q,undefined,[],'2d')
  expect(req.notes?.sequence).toEqual(['left','down','right'])
  expect(req.body).toContain('s.codeStep')
  const rules=JSON.parse(req.body).text.format.schema.properties.composition.anyOf[1].properties
  expect(rules.systems.items.properties.update.properties.on.enum).toEqual(['always','pressC'])
  expect(rules.tests.items.properties.actions.items.enum).toEqual(expect.arrayContaining(['left','down','right','c']))
  const door={...game,objective:'Enter the code, then press Q',draw:["circle(200+s.codeStep*50,200,25,'#112233')"],
    composition:{systems:[{id:'finish',dependsOn:[],label:'Open',update:{on:'pressC',when:'s.codeStep===3',ticks:1,then:['score(82);win();']}}],
      remove:[],tests:[{actions:['left','down','right','c'],field:'won',value:1,op:'eq'},{actions:['c'],field:'score',value:0,op:'eq'},
      {actions:['left','left','down','right','c'],field:'won',value:0,op:'eq'}]}}
  const {send,record}=provider([door,verdict])
  const result=await generateCreative(req,'fixture',send,record)
  const p=JSON.parse(JSON.stringify(result.config.creative))
  expect(p.scripts.find((f:{id:string})=>f.id==='update').source).toContain('left;wait;left;down;right;c')
  const measured=checkPress(p,req.notes!.press!,[],req.notes!.sequence)
  expect(measured.gaps).toEqual([])
  expect(measured.evidence.map(t=>t.keys)).toEqual(['left;down;right;c','left;c;down;right;c','left;c;left;down;right;c'])
  const routes=['left;down;right;c','left 6;down;right;c','up;left;down;right;c','left;down;c;right;c','left;up;down;right;c','left;down;right']
  expect(routes.map(actions=>runInteractions(p,[{actions,field:'won',value:1,op:'eq'}])[0].passed))
    .toEqual([true,true,true,false,false,false])
  const confirmation=['left;down;right 4;wait 3;c','left;down;right;up;c','left;down;right;left;c',
    'left;down;right;left;wait;left;down;right;c']
  expect(confirmation.map(actions=>runInteractions(p,[{actions,field:'won',value:1,op:'eq'}])[0].passed))
    .toEqual([true,false,false,true])
  expect(inputNotes(q+' The door stays unlocked forever.').sequence).toBeUndefined()
  expect(withKeyCode(door,["a');win();"],'b')).toBe(door)
  expect(withKeyCode(door,['left','right'],'notAKey')).toBe(door)
  expect(prepareCreative('Draw a blue door',result.config).notes?.sequence).toBeUndefined()
})

it.each([
  ['Up, Left, Down','E',159,'up;left;down;b','up;left;down;up;b','up;wait;up;left;down;b','up;b;up;left;down;b'],
  ['Right, Down, Left','Space',67,'right;down;left;a','right;down;left;up;a','right;wait;right;down;left;a','right;a;right;down;left;a'],
] as const)('compiles a chosen terminal code with its own editable confirmation and exact reward for %s',async(order,button,points,win,extra,double,recover)=>{
  const question='Enter '+order+' in order. Wrong inputs reset the sequence. '+button+' opens the lock.'+ending.replace('82',String(points))+' Make each transition visible.'
  const req=prepareCreative(question,undefined,[],'2d')
  expect(req.codePoints).toBe(points)
  expect(req.body).toContain('confirmCode')
  const puzzle={...game,objective:'Light symbols in order, then press '+button+'.',composition:{kind:'confirmCode'},
    draw:["circle(200+s.codeStep*50,200,25,s.codeConfirmed?'#aabbcc':'#112233')"]}
  const {send,record}=provider([puzzle,verdict])
  const result=await generateCreative(req,'fixture',send,record)
  expect(result.playtest).toMatchObject({won:true,repaired:false})
  const project=result.config.creative!
  expect(project.scripts.map(f=>f.id)).toContain('confirmcode')
  for(const [actions,won] of [[win,true],[extra,false],[double,false],[recover,true],[win.replace(';',' 4;'),true],['wait 20',false]] as const){
    const checks=runInteractions(project,[{actions,field:'won',op:'eq',value:Number(won)},
      {actions,field:'score',op:'eq',value:won?points:0},{actions,field:'s.codeConfirmed',op:'eq',value:Number(won)}])
    expect(checks.every(t=>t.passed),actions).toBe(true)
  }
  expect(prepareCreative(question,result.config).codePoints).toBeUndefined()
  expect(prepareCreative(question+' Or press Q to bypass it.',undefined,[],'2d').codePoints).toBeUndefined()
  expect(prepareCreative('Enter '+order+' in order. Wrong inputs reset the sequence. '+button+' opens the lock. One press per action.',undefined,[],'2d').codePoints).toBeUndefined()
})

it('replays a new discrete builder test as two directional presses without changing the game or its target',async()=>{
  const q='Begin at 0. Each Up tap climbs one floor. E opens the hatch at 2 for 70 points.'
  const req=prepareCreative(q,undefined,[],'2d')
  expect(req.notes?.tapDirections).toBe(true)
  const building={...game,objective:'Up climbs one floor, E opens at 2.',composition:{systems:[
    {id:'climb',label:'Go up',dependsOn:[],update:{on:'pressUp',when:'true',ticks:1,then:['s.n++;']}},
    {id:'door',label:'Open',dependsOn:['climb'],update:{on:'pressB',when:'s.n===2',ticks:1,then:['score(70);win();']}},
  ],remove:[],tests:[{actions:['up','up','b'],field:'won',value:1,op:'eq'},{actions:['up','b'],field:'score',value:0,op:'eq'}]}}
  const {send,record}=provider([building,verdict])
  const result=await generateCreative(req,'fixture',send,record)
  const p=result.config.creative!
  expect(p.scripts.find(f=>f.id==='update')!.source).toContain('up;wait;up;b')
  expect(building.composition.tests[0].actions).toEqual(['up','up','b'])
  for(const [actions,score] of [['up;wait;up;b',70],['up;up;b',0],['up 2;b',0],['up;b',0]] as const){
    expect(runInteractions(p,[{actions,field:'score',op:'eq',value:score}])[0].passed,actions).toBe(true)
  }
  expect(prepareCreative(q,result.config).notes).toBeUndefined()
})
it('distinguishes ordinal words, timed holds and chords following the key names',()=>{
  const q='Right switches to the second drone. Press E and Q simultaneously to launch.'+ending
  expect(pressBrief(q)).toMatchObject({commands:['right','b+c'],discrete:true})
  expect(schemaFor(q).items.properties.actions.items.enum).toContain('b+c')
  expect(pressBrief('Sus și Q apăsate simultan aprind lumina. O apăsare per acțiune.')?.commands).toEqual(['up+c'])
  expect(pressBrief('Up and Down toggle different lights.'+ending)?.commands).toEqual(['up','down'])
  expect(inputNotes('One tap of Left backs up.').tapDirections).toBe(true)
  expect(inputNotes('La apăsarea unei săgeți, schimbă culoarea.').tapDirections).toBe(true)
  for(const duration of ['one second','two seconds','a second','3 ticks','o secundă']){
    expect(pressBrief('Up drives for '+duration+'. E brakes.'+ending)?.discrete,duration).toBe(false)
  }
  expect(inputNotes('Left is held continuously. E exits.'+ending).tapDirections).toBe(false)
  const spec={result:'project',composition:{tests:[{actions:['up','up','b+c']}]}}
  expect(withArrowTaps(spec)).toEqual({result:'project',composition:{tests:[{actions:['up','wait','up','b+c']}]}})
})
it('keeps saved strings, durations, mixed actions and overlength tests intact',()=>{
  const tape=['left;left',['left 2','left'],['tap 8 4','up','up'],['a+up','a+up'],Array(16).fill('right')]
  const spec={result:'project',composition:{tests:tape.map(actions=>({actions}))}}
  expect(withArrowTaps(spec)).toEqual(spec)
  expect(inputNotes('Hold Up for 2 seconds. Each Down tap stops you.').tapDirections).toBe(false)
  expect(inputNotes('Move continuously with arrows.').tapDirections).toBe(false)
  const plan={result:'project',composition:{tests:[{actions:['right','right','wait','right']}]}}
  expect(withArrowTaps(withArrowTaps(plan))).toEqual({result:'project',composition:{tests:[{actions:['right','wait','right','wait','right']}]}})
})

it('distinguishes unrequested extra cycles from an explicit repeat count',()=>{
  const text='Right selects a card. E reveals the selected card. Space plays it.'+ending
  const p=applyProgram({...game,update:['if(i.pressRight)s.n=1;if(i.pressB&&s.n)s.n++;if(i.pressA&&s.n>=3){score(82);win();}']},'2d')
  const won=[{actions:'right;b;a;b;a',status:'won',score:82,ticks:5}]
  expect(checkPress(p,pressBrief(text)!,won).gaps.join()).toContain('unrequested repetitions')
  expect(checkPress(p,pressBrief(text+' Repeat twice.')!,won).gaps).toEqual([])
})

it('constrains generated tests to declared discrete actions while mixed modes retain general schemas',()=>{
  const spec=schemaFor(question)
  const budget=(q:string)=>JSON.parse(prepareCreative(q,undefined,[],'2d').body)
  expect(budget(question).reasoning.effort).toBe('low')
  expect(budget(simple+' Or use the mouse.').reasoning.effort).toBe('low')
  expect(budget(question).max_output_tokens).toBe(budget(simple).max_output_tokens)
  const update=JSON.parse(prepareCreative(question,undefined,[],'3d').body).text.format.schema.properties.composition.anyOf[1].properties.systems.items.properties.update
  expect(update.properties.on.enum).toEqual(['always','pressA','pressC'])
  expect(update.properties.ticks.enum).toEqual([1])
  expect(spec.items.properties.actions.items.enum.toSorted()).toEqual(['a','c','wait'])
  expect(spec.items.properties.value.enum).toEqual([0,1,82])
  expect(spec.items.properties.field.enum).not.toContain('stage')
  expect(schemaFor(simple+' No automatic movement or timers.')).toEqual(schemaFor(simple))
  expect(pressBrief('E ridică. Sus livrează. O apăsare per acțiune. Fără puncte sau timp limită.')?.discrete).toBe(true)
  expect(pressBrief('E sau Q. O apăsare per acțiune.')?.discrete).toBe(false)
  expect(schemaFor(simple+' Or use the mouse.').items.properties.actions.items.pattern).toBeTruthy()
  expect(schemaFor('Walk with Right, press Space.').items.properties.actions.items.pattern).toBeTruthy()
})

it('rejects an impossible engine stage before a builder can pin it as a repair condition',()=>{
  const project=patch('s.n=1;')
  project.composition.tests[1].field='stage'
  expect(()=>expandComposition(project)).toThrow(/1 to 256/)
  project.composition.tests[1].field='s.stage'
  expect(()=>expandComposition(project)).not.toThrow()
})

it('detects a win without a required selection and respects explicit default choices',()=>{
  const pick='Dreapta alege o carte, E întoarce cartea aleasă, Spațiu confirmă. O apăsare per acțiune.'
  const brief=pressBrief(pick)!
  expect(brief.selection).toBe('right')
  const open=applyProgram({...game,update:['if(i.pressB)s.n=1;if(i.pressA&&s.n)win();']},'2d')
  expect(checkPress(open,brief,[]).gaps.join()).toContain('without selecting')
  expect(pressBrief(pick+' Prima este deja selectată.')?.selection).toBeUndefined()
})

it('finds a double consumption of one key edge and retains a real two-press requirement',()=>{
  const probe=(update:string)=>checkPress(applyProgram({...game,update:[update,'if(i.pressC&&s.n===2){score(82);win();}']},'2d'),pressBrief(question)!,[])
  expect(probe('if(i.pressA&&s.n===0)s.n=1;if(i.pressA&&s.n===1)s.n=2;').gaps.join()).toContain('single hold')
  expect(probe('if(i.pressA)s.n++;').gaps).toEqual([])
})

it('observes a suggested route without demanding a guessed order, but reports a proven score mismatch',()=>{
  const play=(p:number)=>checkPress(applyProgram({...game,update:['if(i.pressB)s.n++;if(i.pressC&&s.n>0){score('+p+');win();}']},'2d'),
    pressBrief(simple)!,[{actions:'b;c',status:'won',ticks:2,score:p}])
  expect(play(82).gaps).toEqual([])
  expect(play(42).gaps.join()).toContain('expected exactly 82')
})

function provider(responses:unknown[]){

  const calls:Record<string,unknown>[]=[]
  const send:typeof fetch=async(_url,opts)=>{
    calls.push(JSON.parse(JSON.parse(String(opts?.body)).input))
    return Response.json({status:'completed',usage:{input_tokens:1200,output_tokens:300},
      output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(responses.shift())}]}]})
  }
  return {calls,send,record:vi.fn()}
}

it('compares pre-win visuals against the same idle ticks only when progress is requested',()=>{
  const project=(x:string)=>applyProgram({...game,update:['if(i.pressC)s.n=1;if(i.pressUp&&s.n===1)s.n=2;if(i.pressB&&s.n===2){score(82);win();}'],
    draw:["circle(200+tick+"+x+",200,30,'#223344')"]},'2d')
  const note='Q then Up then E.'+ending
  expect(checkPress(project('0'),pressBrief(note)!,[]).gaps).toEqual([])
  const visible=pressBrief(note+' Make each transition visible.')!
  expect(checkPress(project('0'),visible,[]).gaps.join()).toContain('idle scene')
  expect(checkPress(project('s.n'),visible,[]).gaps).toEqual([])
})

it('repairs measured premature scoring even if a reviewer approves, while keeping the real checks and a single receipt',async()=>{
  const {calls,send,record}=provider([patch('s.n=1;score(3);'),verdict,patch('s.n=1;'),verdict])
  const answer=await generateCreative(prepareCreative(simple,undefined,[],'2d'),'fixture',send,record)
  expect(calls[1].keyboard).toEqual([expect.objectContaining({keys:'c;b',outcome:expect.stringContaining('won')})])
  expect(calls[2].repair).toMatchObject({diagnostic:expect.stringContaining('points before victory')})
  expect(answer.playtest).toMatchObject({won:true,repaired:true,repairReason:'prompt'})
  expect(record).toHaveBeenCalledExactlyOnceWith({inputTokens:4800,outputTokens:1200,cachedTokens:0})
})

it('keeps the winning route pinned across two different findings and stops on unchanged code',async()=>{
  const wrong=patch('s.n=1;score(3);')
  const deny={...verdict,problems:['Missing torch feedback.']}
  const update=patch('s.n=1;')
  const visible={...update,draw:["circle(200,200,30,s.n?'#ffdd22':'#223344')"]}
  const {calls,send,record}=provider([wrong,verdict,update,deny,visible,verdict])
  const request=prepareCreative(simple,undefined,[],'2d')
  const answer=await generateCreative(request,'fixture',send,record)
  expect(calls).toHaveLength(6)
  expect(answer.playtest).toMatchObject({won:true,repairCount:2})
  expect(record).toHaveBeenCalledExactlyOnceWith({inputTokens:7200,outputTokens:1800,cachedTokens:0})
  const same=provider([wrong,verdict,wrong])
  await expect(generateCreative(request,'fixture',same.send,same.record)).rejects.toThrow(/prompt mismatch/)
  expect(same.calls).toHaveLength(3)
  expect(same.record).toHaveBeenCalledTimes(1)
})
