import { describe, expect, it, vi } from 'vitest'
import { baseConfig, runnerOptions, TICK_RATE } from '../../src/game/engine'
import type { GameDesign } from '../../src/director/types'
import { buildRunnerStep } from './runnerBuild'
import type { DedicatedInput } from './dedicatedTypes'

const design:GameDesign={
  title:'Apus pe acoperișuri', format:'2d', concept:'Cursă cu vulpea', controls:'Space jumps',
  goal:'Reach the finish.', art:'Sunset', audio:'Default', constraints:[],
  roles:[{role:'gameplay',brief:'Tune jumps.'},{role:'qa',brief:'Finish.'}],
  steps:[
    {title:'Traseul',prompt:'45 de secunde cu obstacole rare.',acceptance:'Termină în 45 de secunde.',check:'win',roles:['gameplay','qa']},
    {title:'Upgrade',prompt:'Adaugă săritură dublă și 20 de puncte pe monedă.',acceptance:'Două sărituri.',check:'win',roles:['gameplay','qa']},
  ],
}

const unchanged={supported:true,jumpCount:null,speed:null,obstacles:null,pointsPerItem:null,durationSeconds:null,scenery:null}
const change=(prompt:string):GameDesign=>({...design,steps:[{...design.steps[0],prompt,acceptance:'Reach the finish.'}]})

function run(patch:Record<string,unknown>,overrides:Partial<DedicatedInput>={}){
  const usage=vi.fn()
  const send=vi.fn<typeof fetch>(async ()=>Response.json({
    status:'completed',usage:{input_tokens:300,output_tokens:50},
    output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({...unchanged,...patch})}]}],
  }))
  const result=buildRunnerStep({design,prompt:'Un Runner în două etape.',index:0,...overrides},'test',send,usage)
  return {result,send,usage}
}

describe('Autonomous native Runner',()=>{
  it('plays the course, wins a trusted replay and meters a single request per step',async()=>{
    const first=run({obstacles:'sparse',durationSeconds:45})
    const course=await first.result
    expect(first.send).toHaveBeenCalledOnce()
    const wire=JSON.parse(String(first.send.mock.calls[0][1]?.body))
    expect(wire.text.format.name).toBe('rooftop_runner_edit_v1')
    expect(wire.input).toContain(design.steps[0].prompt)
    expect(wire.input).not.toContain(design.steps[1].prompt)
    expect(first.usage).toHaveBeenCalledExactlyOnceWith({inputTokens:300,cachedTokens:0,outputTokens:50})
    expect(course.config).toEqual({...baseConfig,durationSeconds:45,obstacles:'sparse'})
    expect(course.playtest).toMatchObject({status:'passed',won:true,runs:4})
    expect(course.playtest.ticks).toBeGreaterThan(2*45*TICK_RATE)
    expect(course.playtest.checks).toEqual(expect.arrayContaining([
      expect.objectContaining({origin:'proof',status:'matched',evidence:expect.stringContaining('blocked')}),
      expect.objectContaining({origin:'specialist',requirement:'Specialist · qa',status:'matched',evidence:expect.stringContaining('Idle lost')}),
    ]))

    const edit=run({jumpCount:2,pointsPerItem:20},{base:course.config,index:1,recovery:'Double jump was missing.'})
    const next=await edit.result
    expect(edit.send).toHaveBeenCalledOnce()
    expect(JSON.parse(String(edit.send.mock.calls[0][1]?.body)).input).toContain('Double jump was missing.')
    expect(next.config).toEqual({...course.config,jumpCount:2,pointsPerItem:20})
    expect(next.playtest.won).toBe(true)
    expect(next.playtest.checks[0].evidence).toContain('second jump')
    expect(next.playtest.checks[1].evidence).toContain('20 points')
    expect(course.config).toMatchObject({jumpCount:1,pointsPerItem:10})
  })

  it('keeps the private course seed and native art through incremental edits',async()=>{
    const saved={...baseConfig,seed:12345678}
    const edit=run({speed:'fast'},{base:saved,art:0,design:change('Make it faster.')})
    expect(await edit.result).toMatchObject({config:{...saved,speed:'fast'},art:0})
    expect(String(edit.send.mock.calls[0][1]?.body)).not.toContain('12345678')
    expect((await run({scenery:'moonlight'},{design:change('A moonlight runner.')}).result).art).toBe(2)
    expect(await run({scenery:'sunset'},{base:saved,art:2,design:change('Use sunset.'),repair:'Restore sunset.'}).result)
      .toMatchObject({config:saved,art:null})
    await expect(run({speed:'fast'},{base:saved,repair:'Improve contrast.'}).result)
      .rejects.toMatchObject({status:422,issue:'playtest'})
  })

  it('preserves unrelated settings when the model re-emits defaults on a focused edit',async()=>{
    const base={...baseConfig,obstacles:'sparse' as const,speed:'slow' as const,durationSeconds:90 as const}
    const reset={speed:'normal',durationSeconds:60,obstacles:'normal',scenery:'sunset'}
    const input={base,art:3,design:change('Adaugă săritură dublă.')}
    expect(await run({...reset,jumpCount:2},input).result).toMatchObject({config:{...base,jumpCount:2},art:3})
    await expect(run(reset,input).result).rejects.toMatchObject({status:422,issue:'no_change'})
  })

  it('allows default settings only for a first course, rejects a no-op edit or unsupported request',async()=>{
    expect((await run({},{design:change('A classic sunset fox runner.')}).result).config).toEqual(baseConfig)
    await expect(run({},{base:baseConfig}).result).rejects.toMatchObject({status:422,issue:'no_change'})
    await expect(run({supported:false}).result).rejects.toMatchObject({status:422,issue:'unsupported'})
    await expect(run({jumpCount:3}).result).rejects.toMatchObject({status:502,issue:'format'})
  })

  it('rejects playable courses when explicit targets are missing and accepts relative edits',async()=>{
    await expect(run({}).result).rejects.toMatchObject({issue:'playtest',message:expect.stringContaining('45 seconds')})
    await expect(run({jumpCount:2},{base:baseConfig,index:1}).result)
      .rejects.toMatchObject({issue:'playtest',message:expect.stringContaining('20 points')})
    const relative=run({pointsPerItem:15},{base:baseConfig,design:change('Increase rewards by 5 points per coin.')})
    expect((await relative.result).config).toMatchObject({pointsPerItem:15})
  })

  it('refuses a missing prior step, mismatched engine or invalid art without a paid call',async()=>{
    for(const input of [{index:1},{repair:'Change art.'},{art:4},{design:{...design,format:'3d' as const}}]){
      const attempt=run({},input)
      await expect(attempt.result).rejects.toMatchObject({status:400})
      expect(attempt.send).not.toHaveBeenCalled()
    }
  })

  it.each(runnerOptions.speed)('checks shortest and longest courses at %s speed',async speed=>{
    for(const durationSeconds of [30,120]){
      const {playtest}=await run({speed,durationSeconds,jumpCount:2},{base:{...baseConfig,seed:2147483647},
        design:change('Set speed, duration and jumps.')}).result
      expect(playtest.won).toBe(true)
      expect(playtest.ticks).toBeGreaterThan(2*TICK_RATE*durationSeconds)
    }
  })
})
