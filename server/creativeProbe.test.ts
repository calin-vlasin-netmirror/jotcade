import {expect,test} from 'vitest'
import alpine from '../docs/examples/alpine-drift.json'
import generated from './fixtures/generated-slalom.json'
import crystal from '../docs/examples/crystal-switchboard.json'
import edited from './fixtures/edited-board.json'
import covered from './fixtures/covered-board.json'
import relay from '../docs/examples/aurora-relay.json'
import {orbit} from '../src/creative/free/examples'
import {checkProject} from '../src/creative/project'
import type {CreativeProject} from '../src/creative/types'
import {probeCreative} from './creativeProbe'

function play(raw:unknown){
  const project=raw as CreativeProject
  const out=probeCreative(project)
  expect(out.issues).toEqual([])
  expect(out.runs).toBe(2)
  expect(out.ticks).toBeLessThanOrEqual(320)
  expect(new TextEncoder().encode(JSON.stringify(out)).length).toBeLessThanOrEqual(4500)
  return out
}
test.each([alpine,generated])('slalom reports real gate and finish events from the downhill input',p=>{
  const out=play(p)
  expect(out).toMatchObject({format:'3d',won:true,versusIdle:{stateChanged:true,outputChanged:true}})
  expect(out.samples.some(s=>s.input==='up'&&s.score===500&&s.status==='won')).toBe(true)
  expect(out.samples.some(s=>s.scene.includes('camera=')&&s.scene.includes('hero'))).toBe(true)
  expect(out.samples.some(s=>s.state.includes('pass=2'))).toBe(true)
  expect(out.scoreEvents.some(s=>s.endsWith('=100'))).toBe(true)
})
test.each([crystal,edited])('tile positions are inferred from the opening and opposite taps solve the board',p=>{
  const out=play(p)
  expect(out.taps).toHaveLength(2)
  expect(out).toMatchObject({format:'2d',won:true,versusIdle:{stateChanged:true,outputChanged:true}})
  expect(out.samples.some(s=>s.state.includes('moves=1')&&s.input==='tap')).toBe(true)
  expect(out.samples.some(s=>s.state.includes('moves=2')&&s.status==='won'&&s.score===1000)).toBe(true)
  expect(out.sounds).toContain('win')
  expect(out).toEqual(probeCreative(p as CreativeProject))
})
test('FPS observes pickup, interaction and open door via ordinary movement',()=>{
  const out=play(relay)
  expect(out.format).toBe('fps')
  expect(out.samples[0].scene).toContain('doorA(closed)')
  expect(out.samples.some(s=>s.scene.includes('doorA(open)'))).toBe(true)
  expect(out.samples.some(s=>s.state.includes('"charged":2'))).toBe(true)
  expect(out.won).toBe(true)
})
function fixture(update:string,draw:string):CreativeProject{
  return {...orbit,scripts:[
    {id:'init',source:'s.x=40;'},
    {id:'update',source:update},
    {id:'draw',source:draw},
  ]}
}
test('late runtime exceptions include the failing control and tick',()=>{
  const bad=fixture('if(i.up)s.x++;if(tick===72&&i.up)score(1/(s.x-s.x));',"circle(s.x,20,5,'#ffffff');")
  expect(checkProject(bad)).toEqual([])
  const report=probeCreative(bad)
  expect(report.issues[0]).toContain('up update at tick 72')
  const render=fixture('if(i.up)s.x++;if(tick===72)score(2);',"circle(s.x,20,5,'#ffffff');if(tick>=70)model('car',0,0,0,1,'red');")
  expect(checkProject(render)).toEqual([])
  expect(probeCreative(render).issues[0]).toMatch(/up frame at tick .*model/)
})
test('invisible or inconclusive samples are warnings, not hard failures',()=>{
  expect(play(covered).warnings.join(' ')).toContain('cover the initial board')
  const behind=fixture('if(i.up&&s.x>999)win();',"camera(0,0,0,0,0,-1);box(0,0,9,2,2,2,'red');")
  expect(play({...behind,format:'3d'}).samples[0].estimatedInView).toBe(0)
  const out=play(fixture('if(i.up&&s.x>999)win();',"circle(-500,-60,4,'#ffffff');"))
  expect(out.versusIdle).toMatchObject({stateChanged:false,outputChanged:false})
  expect(out.warnings.join(' ')).toMatch(/in view.*matched idle.*unverified/)
})
test('multi-byte HUD and busy scripts cannot expand the review or replay budget',()=>{
  const out=play(fixture('for(let k=0;k<700;k++){s.x+=i.up?1:0;}if(s.x>999999)win();',
    "for(let k=0;k<12;k++)text('"+'案'.repeat(100)+"',30,k*20,12,'white');"))
  expect(out.warnings.join(' ')).toContain('budget')
  expect(out.ticks).toBeLessThan(320)
})
