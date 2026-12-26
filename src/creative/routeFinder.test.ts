import {readFileSync} from 'node:fs'
import {describe,expect,it} from 'vitest'
import {findRoute} from './routeFinder'
import {inputs,parseInteraction,runInteractions} from './interactions'
import {runLab} from './lab'
import {importProject} from './source'
import type {CreativeProject} from './types'
import {pearlbound} from './free/pearlbound'
import {lighthouse} from './free/lighthouse'

function project(update:string,init='s.n=0;',format:'2d'|'3d'='2d'):CreativeProject{
  return {version:1,title:'Relay',memory:'',format,objective:'Finish',scenes:[],scripts:[
    {id:'init',source:init},
    {id:'update',source:update},
    {id:'draw',source:format==='2d'?"circle(480,270,10,'#44ffee');":"camera(0,0,5,0,0,0);box(0,0,0,1,1,1,'#44ffee');"},
  ]}
}
function seed(actions:string,update:string){
  const tests=[{actions,field:'won',op:'eq',value:1}]
  return project('// @jotcade-composition-v1 '+JSON.stringify({tests})+'\n'+update)
}
function prove(game:CreativeProject,maxTrials?:number){
  const before=structuredClone(game)
  const result=findRoute(game,{maxTrials})
  expect(result.reason,JSON.stringify(result)).toBe('won')
  expect(result.wins).toBeGreaterThan(0)
  const check=parseInteraction(result.route)!
  expect(check).toMatchObject({field:'won',op:'eq',value:1})
  expect(runInteractions(game,[check])[0]).toMatchObject({passed:true,ticks:result.ticks})
  const row=runLab({project:game,custom:check}).rows[0]
  expect(row).toMatchObject({passed:true,status:'won',ticks:result.ticks})
  expect(row.frames[0].frame.tick).toBe(0)
  expect(row.frames.at(-1)?.frame.status).toBe('won')
  expect(game).toEqual(before)
  return result
}

describe('local victory search',()=>{
  it('discovers a key sequence with a repeated direction and a final action from a new game',()=>{
    const game=project("s.n=pressSequence(s.n,'down down left up');if(s.n===4&&i.pressB)win();")
    const result=prove(game)
    expect(result.ticks).toBe(6)
    expect(findRoute(game)).toEqual(result)
  })
  it('follows progress across all seven buttons without using a saved check',()=>{
    const game=project("s.n=pressSequence(s.n,'c b a up right left down');if(s.n===7)win();")
    expect(prove(game).ticks).toBe(7)
  })
  it('follows an unscored switch puzzle in a 3D module',()=>{
    const game=project('gate();','s.n=0;','3d')
    game.scripts.push({id:'lock',source:'function gate(){if(i.pressC)s.n=1;else if(s.n===1&&i.pressLeft)s.n=2;else if(s.n===2&&i.pressA)win();}'})
    expect(prove(game).ticks).toBe(3)
  })
  it('abandons lost branches and holds a direction after unlocking a wall',()=>{
    const game=project('if(i.right&&!s.open)lose();if(i.pressA)s.open=true;if(i.right)s.n+=1;if(s.open&&s.n>=20)win();','s.open=false;s.n=0;')
    expect(prove(game).ticks).toBe(21)
  })
  it('finds held combinations and trims the last hold to the actual win',()=>{
    const result=prove(project('if(i.right&&i.a)s.n+=1;else s.n=0;if(s.n>=47)win();'))
    expect(result.ticks).toBe(47)
    expect(inputs(result.route!.actions)).toHaveLength(1)
  })
  it('uses ordinary pointer taps with the same input packing as Test game',()=>{
    expect(prove(project('if(i.tap&&i.x>600&&i.y<200)win();')).ticks).toBe(1)
  })
  it('can wait for a timed opening and move up to a switch before pressing it',()=>{
    expect(prove(project('if(i.pressA&&tick>60)win();')).ticks).toBe(61)
    expect(prove(project('if(i.right)s.n+=1;if(i.pressB&&s.n===10)win();')).ticks).toBe(11)
  })
  it('shortens a known route and does not include initial idle time in the answer',()=>{
    const result=prove(seed('wait 90;right 200','if(i.right)s.n+=1;if(s.n>=12)win();'))
    expect(result.route?.actions).toBe('right 12')
    expect(result.ticks).toBe(12)
    expect(result.wins).toBeGreaterThan(1)
  })
  it.each(['b;a','a;c;b'])('tries reordering and dropping moves from a broken check (%s)',actions=>{
    expect(prove(seed(actions,"s.n=pressSequence(s.n,'a b');if(s.n===2)win();"),32).ticks).toBe(2)
  })
  it.each(['arhiva-zorilor','cloud-circuit'])('replays the checked-in %s game from a fresh spawn',name=>{
    const game=importProject(readFileSync('docs/examples/'+name+'.json','utf8'))
    prove(game)
  })
  it.each([{game:pearlbound,ticks:326},{game:lighthouse,ticks:388}])('checks every frame in $game.title within the Test game budget',({game,ticks})=>{
    const result=prove(game)
    expect(result.ticks).toBeLessThanOrEqual(ticks)
  },15000)
  it('does not turn fake victory metadata or a high score into a proof',()=>{
    const history:number[]=[]
    const game=seed('a','if(i.a)score(900);')
    const result=findRoute(game,{maxTrials:8,progress:n=>history.push(n)})
    expect(result).toMatchObject({reason:'limit',attempts:8,bestScore:900,wins:0})
    expect(result.route).toBeUndefined()
    expect(history).toEqual([1,2,3,4,5,6,7,8])
    expect(findRoute(project('if(i.a)lose();'))).toMatchObject({reason:'exhausted',wins:0})
  })
  it('caps attempts and simulation, including invalid and fractional budgets',()=>{
    const game=project('if(i.left||i.right||i.up||i.down||i.a||i.b||i.c)s.n+=1;score(s.n);')
    for(const maxTrials of [0,NaN,Infinity,-1,.5]){
      expect(findRoute(game,{maxTrials})).toMatchObject({attempts:0,ticks:0,reason:'limit'})
    }
    const result=findRoute(game,{maxTrials:999999})
    expect(result.attempts).toBeLessThanOrEqual(320)
    expect(result.ticks).toBeLessThanOrEqual(12000)
    expect(result.route).toBeUndefined()
    expect(result.reason).toBe('limit')
  })
  it('skips unsupported games, malformed programs, invalid frames and empty draws',()=>{
    const empty=project('if(i.a)win();')
    empty.scripts[2].source="clear('#123456');"
    const invalid=project('if(i.a)win();')
    invalid.scripts[2].source='notAFunction();'
    const duo=project('if(i.customDuo&&i.a)win();')
    const fps={...project('if(i.a)win();'),format:undefined}
    for(const game of [empty,invalid,duo,fps,project('win();'),project('s.n = ;')]){
      expect(findRoute(game)).toMatchObject({reason:'unsupported',attempts:0,wins:0})
    }
  })
  it('catches an invalid intermediate draw that a sampled replay misses',()=>{
    const game=seed('right 30','if(i.right)s.n+=1;if(s.n===30)win();')
    game.scripts[2].source+="if(s.n===17){backdrop('reef');backdrop('reef');}"
    const check={actions:'right 30',field:'won',op:'eq',value:1} as const
    expect(runInteractions(game,[check])[0].passed).toBe(true)
    expect(findRoute(game)).toMatchObject({reason:'unsupported',attempts:1,wins:0})
  })
})
