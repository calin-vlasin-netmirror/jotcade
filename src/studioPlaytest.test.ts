import { afterEach, describe, expect, it, vi } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { PlaytestPanel } from './creative/PlaytestPanel'
import { ControlsError, planSummary, turnBody, passPlaytest, postTurn, readPlaytest, takePlaytest } from './studioChat'
import { orbit } from './creative/free/examples'
import { creativeWorld } from './creative/project'
import type { PlaytestReport } from './creative/playtest'

const report:PlaytestReport={
  status:'partial',runs:4,ticks:320,won:false,repaired:true,repairReason:'prompt',
  checks:[
    {requirement:'Auto fire',status:'matched',evidence:'A shot appeared without input.'},
    {requirement:'Final wave',status:'unverified',evidence:'The run ended earlier.'},
  ],
}
const revision={id:'orbit',version:1}
const combination={
  mechanics:[{id:'trade',label:'Trade ore',dependsOn:['harvest']},{id:'harvest',label:'Collect ore',dependsOn:[]}],
  tests:[{actions:'right 20;a 1;wait 2',field:'s.bag.ore',outcome:'Observed 4 (expected >= 3).',passed:true,ticks:23}],
}
const data={messages:[{role:'user',text:'A spaceship',action:'build'},{role:'assistant',text:'Ready.',action:'build'}],
  cursor:2,remaining:10,personalRemaining:3,config:creativeWorld(orbit),playtest:report}

afterEach(()=>{vi.unstubAllGlobals();vi.restoreAllMocks()})

describe('Creative playtest in Studio',()=>{
  it('keeps full mechanic evidence alongside creator, specialist and replay checks within a bounded report',()=>{
    const rows=Array.from({length:44},(_,i)=>({...report.checks[0],requirement:'Rule '+i}))
    expect(readPlaytest({...report,checks:rows})?.checks).toEqual(rows)
    expect(readPlaytest({...report,checks:[...rows,...rows]})).toBeUndefined()
  })
  it('keeps only the report fields, including unverified evidence',()=>{
    expect(readPlaytest({...report,prompt:'private',checks:report.checks.map(c=>({...c,script:'unused'}))})).toEqual(report)
    for(const change of [{ticks:-1},{status:'ok'},{runs:0.5},{repairReason:'unknown'},{won:1},{checks:[null]},
      {checks:[{...report.checks[0],status:'missing'}]},{checks:[{...report.checks[0],evidence:{}}]}]){
      expect(readPlaytest({...report,...change})).toBeUndefined()
    }
  })

  it('keeps the dependency plan separate from simulation evidence and private code',async()=>{
    const privateReport={...report,combination:{prompt:'private',mechanics:combination.mechanics.map(m=>({...m,source:'hidden'})),
      tests:combination.tests.map(t=>({...t,script:'hidden'}))}}
    vi.stubGlobal('fetch',vi.fn(async()=>Response.json({...data,playtest:privateReport})))
    const result=await postTurn('orbit',0,'build','Pilot a trading ship',undefined,'creative')
    expect(result.playtest).toEqual({...report,combination})
    expect(result.draft).not.toHaveProperty('playtest')
    const render=(playtest:PlaytestReport)=>renderToStaticMarkup(createElement(PlaytestPanel,{report:playtest,version:1}))
    const html=render(result.playtest!)
    expect(html).toContain('2 mechanics')
    expect(html).toContain('Planned mechanics')
    expect(html.replace(/<[^>]+>/g,'')).toContain('Uses Collect ore')
    expect(html).toContain('Simulated interactions')
    expect(html).toContain('s.bag.ore')
    expect(html).toContain('Observed 4 (expected &gt;= 3).')
    expect(html).toContain('right 20 → a 1 → wait 2')
    expect(render({...report,combination:{...combination,tests:[]}})).toContain('No interactions were simulated.')
    expect(render({...report,status:'passed',checks:[report.checks[0]],combination:{...combination,
      tests:[{...combination.tests[0],passed:false}]}})).toContain('data-status="partial"')
    expect(render(report)).not.toContain('Planned mechanics')
  })

  it('ignores malformed optional breakdowns while retaining the basic report',()=>{
    const [item,base]=combination.mechanics
    const [test]=combination.tests
    const read=(change:object)=>readPlaytest({...report,combination:{...combination,...change}})
    for(const mechanics of [[],[null],[item],[base,base],[{...item,dependsOn:['trade']}],[item,{...base,label:'  '}],
      [{...base,id:'Not_OK'}],[{...base,id:'a'.repeat(25)}],[{...base,label:'a'.repeat(101)}],
      [{...item,dependsOn:['harvest','harvest']},base],Array.from({length:13},(_,i)=>({...base,id:'x'+i}))]){
      expect(read({mechanics})).toEqual(report)
    }
    for(const tests of [null,[null],Array(5).fill(test),...[{passed:1},{actions:'a'.repeat(201)},{ticks:601},{ticks:-1},
      {ticks:1.5},{field:'s'.repeat(81)},{outcome:'a'.repeat(161)},{outcome:'\u202eBad'}].map(change=>[{...test,...change}])]){
      expect(read({tests})).toEqual(report)
    }
    const mechanics=Array.from({length:12},(_,i)=>({...base,id:'x'+i,label:'a'.repeat(100)}))
    mechanics[0].dependsOn=mechanics.slice(1).map(m=>m.id)
    const tests=Array(4).fill({...test,ticks:600,field:'s'.repeat(80),actions:'a'.repeat(200),outcome:'b'.repeat(160)})
    expect(read({mechanics,tests})?.combination).toEqual({mechanics,tests})
  })

  it('carries the report across only the first redirect to the exact saved version',()=>{
    const storage=new Map<string,string>()
    vi.stubGlobal('sessionStorage',{setItem:storage.set.bind(storage),getItem:storage.get.bind(storage),removeItem:storage.delete.bind(storage)})
    for(const other of [{id:'other',version:1},{id:'orbit',version:2},revision]){
      passPlaytest(revision,{...report,combination})
      expect(takePlaytest(other)).toEqual(other===revision?{...report,combination}:undefined)
      expect(takePlaytest(revision)).toBeUndefined()
      expect(storage.size).toBe(0)
    }
    vi.stubGlobal('sessionStorage',undefined)
    expect(()=>passPlaytest(revision,report)).not.toThrow()
    expect(takePlaytest(revision)).toBeUndefined()
  })

  it('keeps playtest details out of drafts and ignores them on non-build responses',async()=>{
    const request=vi.fn(async()=>Response.json(data))
    vi.stubGlobal('fetch',request)
    const timeout=vi.spyOn(AbortSignal,'timeout')
    const result=await postTurn('orbit',0,'build','A spaceship',undefined,'creative')
    expect(result.playtest).toEqual(report)
    expect(result.draft).not.toHaveProperty('playtest')
    expect(result.draft?.config).toEqual(data.config)
    expect(timeout).toHaveBeenCalledWith(215000)
    expect((await postTurn('orbit',0,'discuss','A spaceship',undefined,'creative')).playtest).toBeUndefined()
    expect((await postTurn('orbit',0,'discuss','A spaceship')).playtest).toBeUndefined()
  })

  it('sends the price on the button only with a Creative build',async()=>{
    const sent:{coins?:number;size?:string}[]=[]
    vi.stubGlobal('fetch',vi.fn(async(_url:string,init:RequestInit)=>{
      sent.push(JSON.parse(String(init.body)))
      return Response.json({error:'The price changed. Check it and start again.'},{status:409})
    }))
    for(const [action,engine,complex,most] of [['build','creative',false,100],['build','creative',true,250],['build','creative',false,undefined],
      ['discuss','creative',false,100],['build','auto',false,100]] as const)
      await expect(postTurn('orbit',0,action,'A puzzle with coloured tiles',undefined,engine,'2d',undefined,undefined,complex,most)).rejects.toThrow('The price changed.')
    expect(sent.map(({coins,size})=>[coins,size])).toEqual([[100,undefined],[250,'complex'],[undefined,undefined],[undefined,undefined],[undefined,undefined]])
  })

  it('routes races to Creative and preserves manual format choices',()=>{
    for(const idea of ['Neon Rift hovercar racer','Fă o cursă auto 3D prin canion','Curse cu mașini 3D']){
      expect(turnBody('id',0,'build',idea)).toMatchObject({dimension:'creative',format:'3d'})
    }
    expect(turnBody('id',0,'build','Create a 2D hovercar racer')).toMatchObject({dimension:'creative',format:'2d'})
    expect(turnBody('id',0,'build','A 3D race track',undefined,'creative','2d')).toMatchObject({format:'2d'})
    expect(turnBody('id',0,'build','a spaceship racer',undefined,'3d')).toMatchObject({dimension:'creative',format:'3d'})
    expect(turnBody('id',0,'build','a hovercar racer',undefined,'2d')).toMatchObject({dimension:'2d'})
    expect(turnBody('id',0,'build','A 3D maze without racing')).not.toHaveProperty('format')
    expect(planSummary('Format: 3D\n\n1. Build a canyon racer called Neon Rift. Keep the timer.\n2. HUD')).toBe('Build a canyon racer called Neon Rift.')
    expect(planSummary('x'.repeat(230))).toHaveLength(148)
  })

  it('keeps the original request intact on explicit control repair and rejects stale repair flags',async()=>{
    const requests:ReturnType<typeof turnBody>[]=[]
    vi.stubGlobal('fetch',vi.fn(async(_url:string,init:RequestInit)=>{
      requests.push(JSON.parse(String(init.body)))
      return Response.json({error:'Check the controls.',diagnostic:'playtest_behavior'},{status:422})
    }))
    const prompt='Build the game we just planned.'
    const failed=await postTurn('id',2,'build',prompt,undefined,'creative','3d').catch((failure:unknown)=>failure)
    expect(failed).toBeInstanceOf(ControlsError)
    if(!(failed instanceof ControlsError))throw Error()
    expect(requests).toHaveLength(1)
    await expect(postTurn('id',2,'build',prompt,undefined,'creative','3d',false,failed)).rejects.toThrow()
    expect(requests[1]).toEqual({...requests[0],chat:{...requests[0].chat,repair:'playtest_behavior'}})
    await expect(postTurn('id',4,'build',prompt,undefined,'creative','3d',false,failed)).rejects.toThrow('No generation used')
    expect(requests).toHaveLength(2)
  })

  it.each([
    ['drawing_line_args','playtest_presentation'],['composition_link','playtest_rules'],
    ['playtest_interaction','playtest_behavior'],['exit_path','playtest_map'],['playtest_other','playtest_brief'],
  ])('retries %s only on the same thread, version, format and text',async(diagnostic,repair)=>{
    const calls:{chat:{repair?:string}}[]=[]
    vi.stubGlobal('fetch',vi.fn(async(_url:string,init:RequestInit)=>{
      calls.push(JSON.parse(String(init.body)))
      return Response.json({error:'No game was saved.',diagnostic},{status:422})
    }))
    const failed=await postTurn('t',2,'build','test',undefined,'creative','3d').catch((e:unknown)=>e)
    if(!(failed instanceof ControlsError))throw Error()
    expect(calls).toHaveLength(1)
    for(const [thread,text,format] of [['t','test','3d'],['other','test','3d'],['t','changed','3d'],['t','test','2d']] as const)
      await expect(postTurn(thread,2,'build',text,undefined,'creative',format,false,failed)).rejects.toThrow()
    expect(calls.map(x=>x.chat.repair)).toEqual([undefined,repair])
  })

  it('shows a stopped Creative build without retrying a billable request',async()=>{
    const request=vi.fn(async()=>Response.json({error:'The revised game did not pass its playtest.'},{status:422}))
    vi.stubGlobal('fetch',request)
    await expect(postTurn('orbit',0,'build','A spaceship',undefined,'creative')).rejects.toThrow('Build stopped.')
    expect(request).toHaveBeenCalledOnce()
  })
})
