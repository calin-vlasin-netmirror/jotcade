import {expect,test,vi} from 'vitest'
import {generateCreative,prepareCreative} from './creative'
import {applyProgram} from './creativeProgram'
import {readComposition} from './creativeComposition'
import {creativeWorld} from '../src/creative/project'
import {runInteractions} from './creativeInteractions'

const prompt='Evită pericolul și ajungi la ieșire.'
const guess={actions:'right 122',field:'won',op:'eq' as const,value:1}
const move={actions:'right',field:'s.safe',op:'eq',value:1}
const measured={...guess,actions:'right 122;wait 478'}
const approval={
  checks:[{requirement:'Escape',status:'matched',evidence:'Dodge the hazard and reach the exit.'}],
  tests:[],problems:[],retests:[{index:0,test:measured}],
}
function course(format:'2d'|'3d'='2d',goal=guess,rule='if(tick===295&&!s.safe)lose();if(tick>=378)win();'){
  return {result:'project',format,title:'Escape',memory:'',objective:'Dodge the hazard and reach the exit.',
    init:['s.safe=0;'],modules:[],update:[],
    draw:format==='2d'?["clear('#172342');circle(300+s.safe*160,300,30,'#ffcc00');"]:
      ["sky('#172342','#442266');camera(0,4,7,0,0,0);box(s.safe,0,0,1,1,1,'#ffcc00');"],
    composition:{systems:[{id:'travel',label:'Escape',dependsOn:[],update:[
      'if(i.right)s.safe=1;',rule,
    ]}],remove:[],tests:[goal,move]}}
}
function provider(...items:object[]){
  const send=vi.fn<typeof fetch>()
  for(const data of items)send.mockResolvedValueOnce(Response.json({status:'completed',
    usage:{input_tokens:100,output_tokens:50,input_tokens_details:{cached_tokens:0}},
    output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(data)}]}]}))
  return {send,review:()=>JSON.parse(JSON.parse(String(send.mock.calls[1][1]?.body)).input)}
}

test.each(['2d','3d'] as const)('%s replays a premature win prediction through the actual finish, with independent review',async format=>{
  const game=course(format)
  const {send,review}=provider(game,approval)
  const result=await generateCreative(prepareCreative(prompt,undefined,[],format),'mock',send,vi.fn())
  expect(send).toHaveBeenCalledTimes(2)
  expect(review().combination.tests[0]).toMatchObject({actions:'right 122',ticks:122,passed:false})
  expect(review().previous.join(' ')).toContain('["right 122","wait 478"]')
  expect(review().previous.join(' ')).toContain('378 ticks')
  expect(result.playtest.combination?.tests[0]).toMatchObject({actions:measured.actions,ticks:378,passed:true})
  expect(readComposition(result.config.creative!)!.tests).toEqual([measured,move])
  expect(runInteractions(result.config.creative!,[{...guess,field:'lost',actions:'wait 600'}])[0]).toMatchObject({passed:true,ticks:295})
  expect(result.config.creative!.scripts.slice(2)).toEqual(applyProgram(game,format).scripts.slice(2))
})

test('a later Developer step can add a new win route, without turning previous idle evidence into a deadline',async()=>{
  const base=creativeWorld(applyProgram(course('2d',{...guess,actions:'wait 40',field:'running'},'if(tick===295&&!s.safe)lose();'),'2d'))
  const game=course()
  const {send,review}=provider(game,approval)
  const request={...prepareCreative(prompt,base,[{role:'assistant',text:'Prior replay: wait 40'}],'2d'),victoryBrief:prompt}
  const verify=vi.fn(()=>[])
  const result=await generateCreative(request,'mock',send,vi.fn(),verify)
  expect(verify).toHaveBeenCalledOnce()
  expect(review().previous.join(' ')).toContain('378 ticks')
  expect(readComposition(result.config.creative!)!.tests[0]).toEqual(measured)
  expect(readComposition(base.creative!)!.tests[0].actions).toBe('wait 40')
})

test.each(['a saved assertion','a regular edit'])('keeps the original goal binding for %s',async kind=>{
  const old=kind==='a saved assertion'?course('2d',guess,'if(tick===122&&s.safe)win();'):
    course('2d',{...guess,actions:'wait 40',field:'running'},'if(tick===295&&!s.safe)lose();')
  const base=creativeWorld(applyProgram(old,'2d'))
  const {send,review}=provider(course(),approval,course())
  await expect(generateCreative(prepareCreative(prompt,base,[],'2d'),'mock',send,vi.fn(),
    kind==='a saved assertion'?()=>[]:undefined)).rejects.toThrow(/interaction\|won\|right 122/)
  expect(review().previous.join(' ')).not.toContain('Candidate retest')
})

test.each([
  ['a strict deadline',' Câștigă în 122 de cadre.',course(),approval],
  ['a prescribed move',' Hold the right arrow.',course(),approval],
  ['a specific command sequence',' Mergi la stânga, apoi dreapta.',course(),approval],
  ['a specific control',' Folosește doar săgeata spre dreapta.',course(),approval],
  ['a specific replay',' Win with right 122.',course(),approval],
  ['a creator assertion','\nPlay check 2D: right 122 = win',course(),approval],
  ['an idle win','',course('2d',guess,'if(tick>=378)win();'),approval],
  ['a late win outside the replay budget','',course('2d',guess,'if(tick>=601&&s.safe)win();'),approval],
  ['an unverified requirement','',course(),{...approval,checks:[{...approval.checks[0],status:'unverified'}]}],
  ['no reviewer correction','',course(),{...approval,retests:[]}],
  ['a reviewer target change','',course(),{...approval,retests:[{index:0,test:{...measured,field:'running'}}]}],
] as const)('a candidate route cannot bypass %s',async(_,extra,game,verdict)=>{
  const {send}=provider(game,verdict,game)
  await expect(generateCreative(prepareCreative(prompt+extra,undefined,[],'2d'),'mock',send,vi.fn()))
    .rejects.toThrow(/interaction\|won\|right 122/)
})

test('a failed Director gate keeps the original win assertion on the next repair',async()=>{
  const replacement=course('2d',measured,'if(tick===295&&!s.safe)lose();if(tick>=403)win();')
  const {send}=provider(course(),approval,replacement,{...approval,retests:[]},replacement)
  const verify=vi.fn(()=>['Missing a required hazard.'])
  await expect(generateCreative(prepareCreative(prompt,undefined,[],'2d'),'mock',send,vi.fn(),verify))
    .rejects.toThrow(/interaction\|won\|right 122/)
  expect(verify).toHaveBeenCalledOnce()
})
