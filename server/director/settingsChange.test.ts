import {expect,test,vi} from 'vitest'
import {buildAction,readAction,type ActionSpec} from '../../src/bases/action'
import {readRace} from '../../src/bases/race'
import {readDials} from '../../src/creative/free/tuning'
import {creativeWorld} from '../../src/creative/project'
import type {CreativeProject} from '../../src/creative/types'
import {isGameDesign} from '../../src/director/types'
import {allBaseGames} from '../staging/baseGames.fixture'
import {playBase} from './ownSystems'
import {quickChange,quickDesign,smallWish} from './quickChange'
import {applySettings,settingsOf,settingsRequest} from './settingsChange'

vi.setConfig({testTimeout:120_000})
const games=allBaseGames().map(([name,text]):[string,CreativeProject]=>[name,JSON.parse(text)])
const game=(name:string)=>games.find(([id])=>id===name)![1]
const wave=game('action 0 3d')
const answer=(data:unknown)=>Response.json({status:'completed',usage:{input_tokens:100,output_tokens:50,input_tokens_details:{cached_tokens:10}},
  output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(data)}]}]})
const patch=(settings:[string,unknown][],numbers:[string,number][]=[])=>({result:'patch',settings:settings.map(([path,value])=>({path,value:JSON.stringify(value)})),numbers:numbers.map(([key,value])=>({key,value}))})
function change(prompt:string,replies:unknown[],base=wave){
  const record=vi.fn(),bodies:{input:string;instructions:string;compact?:boolean;text:{format:{name:string}}}[]=[]
  const send=vi.fn<typeof fetch>().mockImplementation(async(_url,init)=>{
    const body=JSON.parse(String(init?.body))
    if(!/^jotcade_(?:settings|quick)_change_v1$/.test(body.text.format.name))return answer({win:['botHold("right");'],cannotWin:'',lose:[],cannotLose:''})
    bodies.push(body)
    if(!replies.length)throw Error('Unexpected provider request')
    return answer(replies.shift())
  })
  return {record,send,bodies,names:()=>bodies.map(body=>body.text.format.name),result:quickChange({prompt,base:creativeWorld(base),notes:'Keep it friendly.',priorRequests:['a robot in a garden']},'test',send,record)}
}
const wish='Make the robot gardener bright orange, give it 2 more hearts, and make the thrown seeds hit harder.'

test('every base shows its settings with what each may hold, and none of what the Studio writes itself',()=>{
  const kinds=new Set<string>()
  for(const [name,project] of games){
    const found=settingsOf(project)!
    expect(found,name).toBeTruthy()
    const body=JSON.parse(settingsRequest(project,found,{request:'x'})),{settings,allowed,numbers}=JSON.parse(body.input)
    // A field without an explanation would only be guessed.
    expect(Object.keys(settings).filter(key=>key!=='title'&&!Object.hasOwn(allowed,key)),name).toEqual([])
    for(const key of ['base','seal','tune','maps','models','camera','view','puzzle'])expect(settings).not.toHaveProperty(key)
    expect(numbers.length,name).toBeGreaterThan(1)
    expect(body.compact).toBe(true)
    kinds.add(found.spec.base as string)
  }
  expect(kinds.size).toBe(7)
})
test('a colour, a name and a number change every kind of game, and its base still knows it',()=>{
  const tried=new Set<string>()
  for(const [name,project] of games){
    const kind=name.replace(/ \d+/,'')
    if(tried.has(kind))continue
    tried.add(kind)
    const settings=settingsOf(project)!,dial=readDials(project)[0],value=dial.value<dial.max?dial.value+1:dial.value-1
    const look=settings.spec.look as Record<string,string>
    const made=applySettings(project,settings,patch([['look.accent',look.accent==='#ff7a1a'?'#1a7aff':'#ff7a1a'],['title','Night shift']],[[dial.key,value]]))
    if(typeof made==='string')throw Error(name+': '+made)
    expect(made.look).toBe(false)
    expect(made.project.title).toBe('Night shift')
    expect(readDials(made.project).find(item=>item.key===dial.key)?.value,name).toBe(value)
    const after=settingsOf(made.project)
    expect(after?.spec,name).toMatchObject({title:'Night shift'})
    expect(made.project.format).toBe(project.format)
  }
  expect(tried.size).toBe(13)
})
test('wrong places, values and limits come back in plain words',()=>{
  const found=settingsOf(wave)!,apply=(...change:Parameters<typeof patch>)=>applySettings(wave,found,patch(...change))
  expect(apply([])).toMatch(/at least one/)
  expect(apply([['hero.wings',2]])).toBe('There is no setting hero.wings.')
  expect(apply([['camera','arena2d']])).toBe('camera cannot be changed here.')
  expect(apply([['models.@hero','kk:x']])).toMatch(/cannot be changed here/)
  expect(apply([['constructor.prototype',1]])).toMatch(/no setting/)
  expect(apply([['hero.__proto__',{}]])).toMatch(/cannot be changed here/)
  expect(apply([['hero.hp',40]])).toMatch(/Player health must be a whole number from 1 to 12/)
  expect(apply([['hero.color','orange']])).toMatch(/six digit hex colour/)
  expect(apply([],[['damage',900]])).toBe('damage must be from 25 to 400.')
  expect(apply([],[['luck',5]])).toBe('There is no number luck.')
  expect(apply([['hero.hp',(found.spec as ActionSpec).hero.hp]])).toBe('The changes changed nothing.')
  // A plain word without quotation marks is a text.
  const bare=applySettings(wave,found,{settings:[{path:'hero.color',value:'#FF7A1A'}],numbers:[]})
  expect(typeof bare==='string'?bare:[bare.look,readAction(bare.project)!.hero.color]).toEqual([true,'#ff7a1a'])
  // The next free place of a list adds to it.
  const {foes}=found.spec as ActionSpec
  const more=applySettings(wave,found,patch([['foes['+foes.length+']',{...foes[0],name:'Night Moth'}]]))
  expect(typeof more==='string'?more:readAction(more.project)!.foes.map(foe=>foe.name)).toContain('Night Moth')
  expect(apply([['foes['+(foes.length+1)+']',foes[0]]])).toMatch(/no setting/)
})
test('a part that the game does without can be added, and a wish about looks changes only looks',()=>{
  const race=game('race 0 2d'),found=settingsOf(race)!
  expect(found.spec).not.toHaveProperty('cup')
  const level=applySettings(race,found,patch([['cup',{races:1}]]))
  expect(level).toEqual(expect.any(String))
  expect(level).not.toMatch(/no setting/)
  expect(applySettings(race,found,patch([['result','game']]))).toMatch(/no setting/)
  const request='only change the colors: a warmer sky'
  expect(applySettings(wave,settingsOf(wave)!,patch([['hero.hp',9]]),request)).toMatch(/only about how the game looks/)
  expect(applySettings(wave,settingsOf(wave)!,patch([['look.backdrop','aurora']]),request)).toMatchObject({look:true})
  expect(readRace(race)).toBeTruthy()
})
test('a new drawing is fitted like in a new game, and a model that the creator chose makes room for a new figure',()=>{
  const spec=readAction(wave)!,small={id:'glowpot',turn:false,parts:['circle 0 0 0.2 body','rect 0 0.3 0.1 0.2 0 trim','circle 0 -0.2 0.05 light']}
  const made=applySettings(wave,settingsOf(wave)!,patch([['figures['+spec.figures.length+']',small],['hero.figure','glowpot']]))
  if(typeof made==='string')throw Error(made)
  const after=readAction(made.project)!
  expect(after.hero.figure).toBe('glowpot')
  expect(after.figures.at(-1)!.parts).not.toEqual(small.parts)
  expect(after.figures.slice(0,-1)).toEqual(spec.figures)
})
test('a small typed wish needs one short request, and the game keeps its map editor, balance and rooms',async()=>{
  const {hero,tune}=readAction(wave)!
  const {result,bodies,send,record}=change(wish,[patch([['hero.color','#ff7a1a'],['hero.hp',hero.hp+2]],[['damage',150]])])
  const made=await result
  expect(send).toHaveBeenCalledTimes(1)
  expect(record).toHaveBeenCalledExactlyOnceWith({inputTokens:100,outputTokens:50,cachedTokens:10})
  expect(JSON.parse(bodies[0].input)).toMatchObject({request:wish,notes:'Keep it friendly.',earlierRequests:['a robot in a garden']})
  expect(bodies[0].input).not.toContain('function ')
  const project=made.config.creative!,spec=readAction(project)!
  expect(spec.hero).toEqual({...hero,color:'#ff7a1a',hp:hero.hp+2})
  expect(spec.tune).toEqual({...tune,damage:150})
  expect(made).toMatchObject({provisional:true,repaired:false,autoplay:{verdict:'clean',base:true},playtest:{status:'partial',won:true}})
  expect(made.playtest.checks).toEqual(expect.arrayContaining([expect.objectContaining({requirement:'Requested change',status:'matched'})]))
  expect(made.memory.decisions[0]).toBe(wish)
  expect(playBase(project)?.verdict).toBe('clean')
})
test('a wish that the settings do not hold changes the program, and a mistake is sent back once',async()=>{
  const [,update]=wave.scripts,panel=wave.scripts.find(file=>file.id==='panel')!
  const before='text(s.note,480-slide,199,28,s.noteColor);'
  expect(panel.source).toContain(before)
  const code=change('make the notes on the screen bigger',[{result:'code',settings:[],numbers:[]},{result:'patch',edits:[{id:'panel',before,after:before.replace('28','36')}]}])
  const made=await code.result
  expect(code.names()).toEqual(['jotcade_settings_change_v1','jotcade_quick_change_v1'])
  expect(made).toMatchObject({repaired:false,autoplay:{verdict:'clean',base:true}})
  expect(made.config.creative!.scripts[1]).toEqual(update)
  expect(code.bodies[1].instructions).not.toContain('tapped')
  expect(code.bodies[1].instructions).toContain('Return result patch')
  expect(JSON.parse(code.bodies[1].input)).not.toHaveProperty('pointed')
  expect(JSON.parse(code.bodies[1].input)).not.toHaveProperty('rejected')
  const twice=change('give the hero more health',[patch([['hero.hp',99]]),patch([['hero.hp',9]])])
  expect(await twice.result).toMatchObject({repaired:true})
  expect(JSON.parse(twice.bodies[1].input).rejected).toMatchObject({problem:expect.stringContaining('from 1 to 12'),settings:[{path:'hero.hp',value:'99'}]})
})
test('a change that nobody can see is not accepted as done',async()=>{
  // Every part of this drawing has a colour of its own, so the colour of the hero shows nowhere.
  const spec=readAction(wave)!
  const base=buildAction({...spec,hero:{...spec.hero,figure:'statue'},figures:[{id:'statue',turn:false,parts:['rect 0 0.3 0.8 1.2 0.1 #7a8896','circle 0 -0.5 0.4 #c8d2dc']},...spec.figures]})
  const {result,bodies}=change('make the hero orange',[patch([['hero.color','#ff7a1a']]),patch([['figures[0].parts',['rect 0 0.3 0.8 1.2 0.1 #ff7a1a','circle 0 -0.5 0.4 #ffb070']]])],base)
  const made=await result
  expect(JSON.parse(bodies[1].input).rejected.problem).toMatch(/exactly the same as before/)
  expect(readAction(made.config.creative)!.figures[0].parts[0]).toContain('#ff7a1a')
})
test('only small wishes for a game on a base go this way',()=>{
  expect(smallWish(wish,wave)).toBe(true)
  expect(smallWish('fă robotul portocaliu și dă-i două inimi în plus',wave)).toBe(true)
  const design=quickDesign(wave,wish)!
  expect(isGameDesign(design)).toBe(true)
  expect(design.steps[0]).toMatchObject({title:'Make the robot gardener bright orange, give it 2 more heart…',prompt:wish,check:'controls'})
  expect(JSON.stringify(design)).not.toMatch(/point|tapped/)
  // Several systems, a long brief and a game without a base keep their plan.
  expect(smallWish('Add online multiplayer with an inventory, crafting, quests and procedural levels with physics.',wave)).toBe(false)
  expect(smallWish('Make it orange. '.repeat(30),wave)).toBe(false)
  expect(smallWish(wish,{...wave,scripts:wave.scripts.map((file,k)=>k?file:{...file,source:file.source.slice(file.source.indexOf('\n')+1)})})).toBe(false)
})
test('a change that is too large, or not allowed, leaves this way',async()=>{
  await expect(change('make it a card game',[{result:'larger',settings:[],numbers:[]}]).result).rejects.toMatchObject({status:422,issue:'rules'})
  await expect(change('make the hero a famous plumber',[{result:'rights',settings:[],numbers:[]}]).result).rejects.toMatchObject({issue:'rights'})
})
