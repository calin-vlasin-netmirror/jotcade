import {expect,test,vi} from 'vitest'
import {creativeWorld} from '../../src/creative/project'
import {runInteractions} from '../../src/creative/interactions'
import type {CreativeProject} from '../../src/creative/types'
import {isGameDesign} from '../../src/director/types'
import {pinMark} from '../../src/pin'
import {readComposition} from '../creativeComposition'
import {applyProgram} from '../creativeProgram'
import {PreviewError} from '../openai'
import {applyQuick,quickChange,quickDesign,renewChecks} from './quickChange'
import {compileAction} from './waveAction'
import {waveSamples} from './waveSamples'

vi.setConfig({testTimeout:60_000})
// A diver picks two pearls and returns. Mines end the dive, and so does the air.
const dive=applyProgram({
  result:'project',format:'2d',title:'Pearl dive',objective:'Take both pearls and return to the boat.',memory:'A calm dive.',
  init:["s.x=100;s.y=100;s.got=0;","s.pearls=[{x:400,y:300,on:true},{x:700,y:300,on:true}];","s.mines=[{x:300,y:450,r:12},{x:550,y:450,r:12}];"],
  update:[],modules:[],
  draw:["clear('#0b3350');","rect(40,60,120,60,'#8a6248');","for(let p of s.pearls){if(p.on)circle(p.x,p.y,12,'#ffe493');}",
    "for(let m of s.mines){circle(m.x,m.y,m.r,'#ff3b5c');}","circle(s.x,s.y,16,'#ffc94f');","text('Pearls '+s.got,480,500,24,'#ffffff','center');"],
  composition:{systems:[
    {id:'swim',label:'Swim',dependsOn:[],update:['if(i.right)s.x+=6;if(i.left)s.x-=6;if(i.down)s.y+=6;if(i.up)s.y-=6;','s.x=clamp(s.x,20,940);s.y=clamp(s.y,60,520);']},
    {id:'pick',label:'Take pearls',dependsOn:['swim'],update:['for(let p of s.pearls){if(p.on&&hypot(p.x-s.x,p.y-s.y)<30){p.on=false;s.got+=1;score(s.got);}}']},
    {id:'danger',label:'Mines',dependsOn:['swim'],update:['for(let m of s.mines){if(hypot(m.x-s.x,m.y-s.y)<m.r+16)lose();}','if(tick>900)lose();']},
    {id:'home',label:'Return',dependsOn:['pick','danger'],update:['if(s.got===2&&s.x<160&&s.y<120)win();']},
  ],tests:[{actions:['right 50','down 34','right 50','left 100','up 34'],field:'won',op:'eq',value:1},{actions:['right 10'],field:'s.x',op:'eq',value:160}],remove:[]},
},'2d')
const prompt='make this mine twice as big and let it slowly follow the diver'+pinMark+
  'Pointed at “mines 2” at the start (screen x,y 550, 450, #ff3b5c). Drawn in draw by circle(m.x,m.y,m.r,…). State s.mines[1] {"x":550,"y":450,"r":12}. Change this object and keep the rest of the game unchanged.'
const grow={id:'init',before:'{x:550,y:450,r:12}',after:'{x:550,y:450,r:24,follow:true}'}
const follow={id:'danger',before:'for(let m of s.mines){',after:'for(let m of s.mines){\nif(m.follow){let d=max(1,hypot(s.x-m.x,s.y-m.y));m.x+=(s.x-m.x)/d*.4;m.y+=(s.y-m.y)/d*.4;}\n'}
const good={result:'patch',edits:[grow,follow]}
const answer=(data:unknown)=>Response.json({status:'completed',usage:{input_tokens:100,output_tokens:50,input_tokens_details:{cached_tokens:10}},
  output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(data)}]}]})
function service(...replies:unknown[]){
  const record=vi.fn(),bodies:{input:string;instructions:string;text:{format:{name:string}}}[]=[]
  const send=vi.fn<typeof fetch>().mockImplementation(async(_url,init)=>{
    const body=JSON.parse(String(init?.body))
    // The written test player gives up here.
    if(body.text.format.name!=='jotcade_quick_change_v1')return answer({win:['botHold("right");'],cannotWin:'',lose:[],cannotLose:''})
    bodies.push(body)
    if(!replies.length)throw Error('Unexpected provider request')
    return answer(replies.shift())
  })
  return {record,send,bodies}
}
const change=(replies:unknown[],game:CreativeProject=dive,ask=prompt)=>{
  const {record,send,bodies}=service(...replies)
  return {record,send,bodies,result:quickChange({prompt:ask,base:creativeWorld(game)},'test',send,record)}
}
const source=(game:CreativeProject,id:string)=>game.scripts.find(file=>file.id===id)!.source

test('one request changes the tapped thing and the automatic player confirms the game',async()=>{
  const {result,send,record,bodies}=change([good])
  const made=await result
  expect(send).toHaveBeenCalledTimes(1)
  expect(record).toHaveBeenCalledExactlyOnceWith({inputTokens:100,outputTokens:50,cachedTokens:10})
  const input=JSON.parse(bodies[0].input)
  expect(input).toMatchObject({request:'make this mine twice as big and let it slowly follow the diver',pointed:expect.stringMatching(/^Pointed at “mines 2”/),updateOrder:['swim','pick','danger','home']})
  expect(input.files.map((file:{id:string})=>file.id)).toEqual(['init','update','draw','swim','pick','danger','home'])
  expect(bodies[0].input).not.toContain('jotcade-composition')
  const game=made.config.creative!
  expect(source(game,'init')).toContain('follow:true')
  // Files that were not named keep every byte.
  for(const id of ['draw','swim','pick','home'])expect(source(game,id)).toBe(source(dive,id))
  expect(made).toMatchObject({provisional:true,repaired:false,autoplay:{verdict:'clean'},playtest:{status:'partial',won:true},
    responseProbe:{actions:expect.any(String),tick:expect.any(Number)}})
  expect(made.playtest.checks).toEqual(expect.arrayContaining([
    expect.objectContaining({requirement:'Visual response',status:'matched'}),
    expect.objectContaining({requirement:'Requested change',status:'matched'}),
    expect.objectContaining({requirement:'Automatic player',status:'matched'})]))
  expect(made.memory.decisions[0]).toContain('mines 2: make this mine twice as big')
})
test('edits are exact, forgive only spaces, and never touch another file',()=>{
  const apply=(...edits:unknown[])=>applyQuick(dive,edits)
  const spaced=apply({id:'draw',before:"circle(s.x,s.y,16,\n  '#ffc94f');",after:"circle(s.x,s.y,20,'#ffc94f');"})
  expect(spaced).toMatch(/is not in this file/)
  const loose=apply({id:'danger',before:'for(let  m of\ns.mines){',after:'for(let m of s.mines){if(tick<30)continue;'})
  expect(typeof loose==='string'?loose:source(loose,'danger')).toContain('for(let m of s.mines){if(tick<30)continue;if(')
  expect(apply({id:'draw',before:'circle(',after:'rect('})).toMatch(/occurs more than once/)
  expect(apply({id:'nowhere',before:'a',after:'b'})).toMatch(/there is no such file/)
  expect(apply(grow,{id:'init',before:'y:450,r:12}];',after:'y:450,r:14}];'})).toMatch(/overlap/)
  expect(apply({id:'home',before:'win();',after:'win('})).toEqual(expect.any(String))
  expect(applyQuick(dive,[])).toMatch(/1 to 12/)
  const helper=apply({id:'chase',before:'',after:'function chase(m){m.x+=1;}'},{id:'danger',before:'if(tick>900)',after:'chase(s.mines[1]);\nif(tick>900)'})
  expect(typeof helper==='string'?helper:helper.scripts.at(-1)).toEqual({id:'chase',source:'function chase(m){m.x+=1;}'})
})
test('a rejected edit is sent back once with the exact reason',async()=>{
  const {result,bodies}=change([{result:'patch',edits:[{...grow,before:'{x:551}'},follow]},good])
  expect(await result).toMatchObject({repaired:true,autoplay:{verdict:'clean'}})
  expect(JSON.parse(bodies[1].input).rejected).toMatchObject({problem:expect.stringContaining('Edit 1 in init: before is not in this file'),edits:[{id:'init'},{id:'danger'}]})
})
test('a change that makes the game impossible gets one milder try, and a game that crashes is never kept',async()=>{
  const wall={result:'patch',edits:[grow,{...follow,after:follow.after.replaceAll('*.4','*9')}]}
  const hunted=change([wall,good])
  expect(await hunted.result).toMatchObject({autoplay:{verdict:'clean'},playtest:{won:true}})
  expect(JSON.parse(hunted.bodies[1].input).rejected.problem).toMatch(/lost after .* return the same edits again/)
  // The creator may want exactly this, so the second answer is kept with an open note.
  const three={result:'patch',edits:[{id:'home',before:'s.got===2',after:'s.got===3'}]}
  const kept=change([three,three])
  expect(await kept.result).toMatchObject({autoplay:{verdict:'unsure'},playtest:{won:false}})
  expect(kept.bodies).toHaveLength(2)
  expect(JSON.parse(kept.bodies[1].input).rejected.problem).toMatch(/won the game before the edit and no longer wins/)
  const crash={result:'patch',edits:[{id:'home',before:'if(s.got===2',after:'if(tick>40){let q=s.none.x;}\nif(s.got===2'}]}
  const failed=change([crash,crash,crash])
  await expect(failed.result).rejects.toMatchObject({status:422,issue:'rules'})
  expect(failed.send).toHaveBeenCalledTimes(3)
  expect(failed.record).toHaveBeenCalledWith({inputTokens:300,outputTokens:150,cachedTokens:30})
})
test('a slow written player is asked once, so that an edit does not wait for it',async()=>{
  const real=Date.now
  let late=0
  const clock=vi.spyOn(Date,'now').mockImplementation(()=>real()+late)
  try{
    const three={result:'patch',edits:[{id:'home',before:'s.got===2',after:'s.got===3'}]}
    const {result,send,bodies}=change([three,three])
    const reply=send.getMockImplementation()!
    send.mockImplementation(async(...call)=>{
      const answered=await reply(...call)
      if(!String(call[1]?.body).includes('jotcade_quick_change_v1'))late+=20_000
      return answered
    })
    expect(await result).toMatchObject({autoplay:{verdict:'unsure'}})
    expect(bodies).toHaveLength(2)
    // One written player for each edit.
    expect(send).toHaveBeenCalledTimes(4)
  }finally{clock.mockRestore()}
})
test('a wish that is too large leaves this way, and a refusal stays a refusal',async()=>{
  const large=change([{result:'larger',edits:[]}])
  await expect(large.result).rejects.toMatchObject({status:422,issue:'rules'})
  expect(large.send).toHaveBeenCalledTimes(1)
  await expect(change([{result:'rights',edits:[]}]).result).rejects.toMatchObject({issue:'rights'})
  await expect(quickChange({prompt:'make it red',base:creativeWorld(dive)},'test',vi.fn(),vi.fn())).rejects.toBeInstanceOf(PreviewError)
})
test('saved checks follow a change of speed and report a control that died',()=>{
  const faster=applyQuick(dive,[{id:'swim',before:'if(i.right)s.x+=6;',after:'if(i.right)s.x+=9;'}]) as CreativeProject
  const renewed=renewChecks(dive,faster)
  expect(renewed.dead).toBeUndefined()
  const tests=readComposition(renewed.project)!.tests
  expect(tests).toContainEqual({actions:'right 10',field:'s.x',op:'eq',value:190})
  expect(runInteractions(renewed.project,tests).every(result=>result.passed)).toBe(true)
  const stuck=applyQuick(dive,[{id:'swim',before:'if(i.right)s.x+=6;',after:''}]) as CreativeProject
  expect(renewChecks(dive,stuck).dead).toContain('"right 10" no longer changes s.x')
  // A game that still passes keeps its checks as they are.
  const painted=applyQuick(dive,[{id:'draw',before:"'#ff3b5c'",after:"'#22ff88'"}]) as CreativeProject
  expect(renewChecks(dive,painted).project).toBe(painted)
})
test('a game on a tested base is played by its own test player after the change',async()=>{
  const [bear]=waveSamples,game=compileAction(bear.answer,bear.title,'2d').project
  const before='text(s.note,480-slide,199,28,s.noteColor);'
  const {result,bodies}=change([{result:'patch',edits:[{id:'panel',before,after:before.replace('28','34')}]}],game)
  const made=await result
  expect(made.autoplay).toEqual({verdict:'clean',base:true})
  expect(bodies[0].input).not.toContain('@jotcade-base')
  expect(source(made.config.creative!,'init')).toBe(source(game,'init'))
})
test('the free plan names the thing and the wish, and needs a tapped thing',()=>{
  const design=quickDesign(dive,prompt)!
  expect(isGameDesign(design)).toBe(true)
  expect(design.steps[0].title).toBe('mines 2: make this mine twice as big and let it slowly foll…')
  expect(JSON.stringify(design)).not.toContain('📍')
  expect(quickDesign(dive,'make the mines bigger')).toBeUndefined()
  expect(isGameDesign(quickDesign(dive,'x'.repeat(3000)+pinMark+'Pointed at “the <b>place</b>” now.'))).toBe(true)
})
