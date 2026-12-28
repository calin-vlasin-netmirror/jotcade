import {expect,test} from 'vitest'
import {createFree} from '../../src/creative/free/game'
import {inputs} from '../../src/creative/interactions'
import type {CreativeProject} from '../../src/creative/types'
import type {PlaytestReport} from '../../src/creative/playtest'
import type {GameDesign} from '../../src/director/types'
import {checkProofs} from './proofs'
import {pursuitRoute} from './pursuitRoute'
import {proveVictory} from './victoryProof'

// Synthetic course. The first gate is one tick after a segment boundary.
// Reaching it requires a lane change before any collision is observed.
function course(charge:number):CreativeProject{
  return {version:1,format:'2d',title:'Conduit',objective:'Steer through the powered gates.',memory:'',scenes:[],scripts:[
    {id:'init',source:'s.x=0;s.charge=20;'},
    {id:'update',source:[
      'if(i.pressA)s.charge='+charge+';',
      's.charge--;',
      'if(i.pressLeft)s.x--;',
      'if(i.pressRight)s.x++;',
      'if(s.charge<0||(tick===31&&s.x!==2)||(tick===80&&s.x!==1))lose();',
      'else if(tick>=90)win();',
    ].join('\n')},
    {id:'draw',source:"circle(400+s.x*40,280,25,'#ffee99');"},
  ]}
}

test.each([33,25])('replays a real boost and two-way dodge from spawn for a charge of %d ticks',charge=>{
  const game=course(charge)
  const original=structuredClone(game)
  const route=pursuitRoute(game)!
  expect(route).toBeTruthy()
  expect(route.length).toBeLessThanOrEqual(200)
  expect(route.split(';').length).toBeLessThanOrEqual(32)
  expect(route).toContain('right+a')
  expect(route).toContain('left+a')
  if(charge===25)expect(route).toContain('wait 23')
  const moves=inputs(route)!
  for(const mask of [0,16,3,255]){
    const sim=createFree(game)
    for(const {bits,duration} of moves)for(let n=0;n<duration;n++)sim.step(bits&~mask)
    expect(sim.state.status).toBe(mask?'lost':'won')
  }
  const report:PlaytestReport={status:'passed',runs:0,ticks:0,checks:[],won:false,repaired:false}
  expect(proveVictory(game,report,[route])).toMatchObject({ok:true,tick:90,actions:route})
  const plan:GameDesign={title:'Conduit',concept:'Steer',controls:'Arrows',goal:game.objective,art:'Circle',
    format:'2d',audio:'None',constraints:[],roles:[{role:'qa',brief:'Verify'}],steps:[{
      title:'Boost',prompt:'Stay charged.',acceptance:'Boost to survive.',roles:['qa'],check:'win',
      proofs:[{label:'Stay charged',effect:'survive',control:'a'}],
    }]}
  expect(checkProofs(game,plan,0,report,[],[route]).failures).toEqual([])
  expect(pursuitRoute(game)).toBe(route)
  expect(game).toEqual(original)
})

test('invalid simulations and unwinnable or overlong pursuits yield no recipe',()=>{
  expect(pursuitRoute(course(1))).toBeUndefined()
  const game=course(35)
  game.scripts[1].source='if(tick>600)win();'
  expect(pursuitRoute(game)).toBeUndefined()
  game.scripts[1].source='broken('
  expect(pursuitRoute(game)).toBeUndefined()
  expect(pursuitRoute({...game,format:undefined})).toBeUndefined()
})
