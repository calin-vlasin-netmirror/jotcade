import {expect,test,vi} from 'vitest'
import type {Mechanic} from '../../src/director/mechanics'
import {designGame,repairMechanics} from './design'
import {explicitControl} from './explicitControls'
import {verifyMechanics} from './mechanicProof'

const move:Mechanic={quote:'Q pregătește motorul.',rule:'Q pregătește motorul',effect:'change',field:'s.engineReady',control:'b'}
const design={
  title:'Flight',format:'2d',concept:'Take off',controls:'Q, Up, E, Down',goal:'Land',art:'Flat',audio:'Silent',
  constraints:[],roles:[{role:'gameplay',brief:'Implement'},{role:'qa',brief:'Check'}],
  steps:[{title:'Fly',prompt:'Take off and land',acceptance:'Land safely',check:'win',roles:['gameplay','qa']}],
}
function service(answer:unknown){
  return vi.fn<typeof fetch>().mockResolvedValue(Response.json({status:'completed',
    usage:{input_tokens:120,output_tokens:150},output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(answer)}]}],
  }))
}

test('aligns the automatic flight probes with explicit keys in one quoted passage, including deferred planning',async()=>{
  const prompt='Q pregătește motorul, Sus decolează cu motorul pregătit, E deschide parașuta numai în aer, Jos aterizează cu parașuta.'
  const mechanics=[
    {sourceId:1,rule:'Q pregătește motorul; înainte de această acțiune avionul rămâne nepregătit.',probe:{measure:'change',control:'b',field:'s.engineReady'}},
    {sourceId:1,rule:'Sus decolează cu motorul pregătit',probe:{measure:'change',control:'down',field:'s.flying'}},
    {sourceId:1,rule:'E deschide parașuta numai în aer',probe:{measure:'change',control:'a',field:'s.open'}},
    {sourceId:1,rule:'E deschide parașuta numai în aer; la sol, apăsarea este blocată.',probe:{control:'a',blocked:'s.open'}},
    {sourceId:1,rule:'Jos aterizează cu parașuta',probe:{measure:'change',control:'c',field:'s.altitude'}},
  ]
  const send=service({result:'design',outcome:'finite',assembly:'custom',hazardGoal:'none',...design,mechanics})
  const result=await designGame({prompt,autoRoute:true},'test',send,vi.fn())
  expect(result.mechanics?.map(m=>m.control)).toEqual(['c','up','b','a','down'])
  expect(result.mechanics?.map(m=>m.rule)).toEqual(mechanics.map(m=>m.rule))
  expect(result.mechanics?.every(m=>m.quote===prompt)).toBe(true)
  const {mechanics:prior,...plan}=result
  const retry=service({result:'design',mechanics:{action:mechanics[0],remaining:mechanics.slice(1)}})
  expect((await repairMechanics(prompt,plan,'test',retry,vi.fn())).mechanics).toEqual(prior)
  expect(send).toHaveBeenCalledTimes(1)
  expect(retry).toHaveBeenCalledTimes(1)
})

test('Romanian press labels align E and Q while keeping both denied and allowed routes mandatory',async()=>{
  const prompt='Q pregătește motorul, Sus decolează cu motorul pregătit, E deschide parașuta numai în aer, Jos aterizează cu parașuta.'
  const mechanics=[
    {sourceId:1,rule:'Apăsarea lui Q pregătește motorul; înainte de pregătire, celelalte acțiuni nu avansează secvența.',
      probe:{measure:'change',control:'a',field:'s.engineReady'}},
    {sourceId:1,rule:'Apăsarea E deschide parașuta numai când avionul este în aer; pe sol, comanda este blocată.',
      probe:{control:'a',blocked:'s.open'}},
  ]
  const send=service({result:'design',outcome:'finite',assembly:'custom',hazardGoal:'none',...design,mechanics})
  const {mechanics:rules}=await designGame({prompt,autoRoute:true},'test',send,vi.fn())
  expect(rules).toEqual([
    {quote:prompt,rule:mechanics[0].rule,control:'c',field:'s.engineReady',effect:'change'},
    {quote:prompt,rule:mechanics[1].rule,control:'b',field:'s.open',effect:'blocked'},
  ])
  const check=(guard:string)=>verifyMechanics({
    version:1,format:'2d',title:'Flight',objective:'Fly',scenes:[],memory:'',scripts:[
      {id:'init',source:'s.engineReady=false;s.flying=false;s.open=false;'},
      {id:'update',source:'if(i.pressC)s.engineReady=true;if(i.up&&s.engineReady)s.flying=true;if('+guard+')s.open=true;if(i.down)score(0);'},
      {id:'draw',source:"circle(120,s.flying?120:270,s.open?30:10,'white');"},
    ],
  },{status:'passed',runs:0,ticks:0,repaired:false,won:false,checks:[]},rules!,[
    {id:1,actions:'c',comparison:'wait'},{id:2,actions:'b',comparison:'c;up;b'},
  ])
  expect(check('i.b&&s.flying')).toEqual([])
  expect(check('i.b')).toHaveLength(1)
  expect(check('i.a&&s.flying')).toHaveLength(1)
})

test('conditional alignment never guesses about the forbidden input or its prerequisites',()=>{
  const quote='E deschide parașuta numai în aer.'
  const blocked:Mechanic={quote,rule:'',control:'a',effect:'blocked',field:'s.open'}
  for(const rule of [
    'Apăsarea lui Q deschide parașuta numai în aer; pe sol, comanda este blocată.',
    'Apăsarea E deschide parașuta numai la sol; în aer, comanda este blocată.',
    'Apăsarea E deschide parașuta numai în aer; pe sol, comanda nu este blocată.',
    'Apăsarea E deschide parașuta numai în aer; Q este blocată.',
    'Apăsarea E deschide parașuta numai în aer.',
  ]){
    const row={...blocked,rule}
    expect(explicitControl(row)).toBe(row)
  }
})

test.each([
  ['E ridică pachetul doar în piață.','E ridică pachetul doar dacă personajul e în piață.','b'],
  ['Q consumă un punct și lovește cu putere 1, E consumă două și lovește cu putere 2.','Q consumă exact 1 punct de magie.','c'],
  ['Space toggles a debris shield.','Space comută scutul de resturi între pornit și oprit.','a'],
  ['Spațiu avansează ambele cu 1 numai când sunt aliniate.','Spațiu crește ambele lumini cu 1.','a'],
  ['Press Space to jump.','Apasă Spațiu pentru a sări.','a'],
  ['Press E to pick up the parcel.','E picks up a parcel.','b'],
  ['Săgeata stânga mută nava.','Left moves the ship.','left'],
  ['ArrowRight moves the player.','Dreapta mută jucătorul.','right'],
  ['↑ moves north.','Press Up to move north.','up'],
  ['Jos mută piesa.','Down moves the piece.','down'],
] as const)('reconciles a concrete binding from both sources: %s',(quote,rule,control)=>{
  const original:Mechanic={...move,quote,rule,control:'tap'}
  expect(explicitControl(original)).toEqual({...original,control})
  expect(original.control).toBe('tap')
})

test.each([
  ['Q or E opens the gate.','Q opens the gate.'],
  ['Apasă simultan Stânga și Dreapta.','Stânga pornește motorul.'],
  ['Q + E opens the gate.','Q opens the gate.'],
  ['Q opens the door, then press E to enter.','Q opens the door.'],
  ['Space opens the door.','E opens the door.'],
  ['E toggles the door.','E toggles the door; Up and Down stay blocked.'],
  ['The party picks up a parcel.','Up moves the party.'],
  ['The right hand moves.','Right moves the hand.'],
  ['E un oraș înzăpezit.','E pornește motorul.'],
  ['Space station turns.','Space starts the ship.'],
  ['Do not press Q to open.','Q opens the gate.'],
  ['Q opens the door.','Without Q the gate stays shut.'],
  ['Q pregătește motorul.','Apăsarea lui Q deschide ușa.'],
  ['E deschide parașuta numai în aer.','Apăsarea E deschide parașuta numai la sol.'],
])('leaves ambiguous, conflicting, conditional and negative language intact: %s',(quote,rule)=>{
  const row={...move,quote,rule}
  expect(explicitControl(row)).toBe(row)
})

test('preserves negative probes, neutral controls and exact victory conditions',()=>{
  const condition={field:'s.laps',op:'eq',value:3} as const
  const untouched:Mechanic[]=[
    {...move,control:'any'},{...move,control:'idle'},{...move,effect:'blocked'},
    {...move,effect:'lost',field:'lost',condition},{...move,effect:'cycle',control:'idle'},
    {...move,effect:'won',field:'won',condition,quote:'Q starts the plane. E wins.',rule:'Q starts the plane to win.'},
  ]
  for(const row of untouched)expect(explicitControl(row)).toBe(row)
  const win:Mechanic={...move,quote:'Q wins after three laps.',rule:'Q wins after three laps.',effect:'won',field:'won',condition}
  expect(explicitControl(win)).toEqual({...win,control:'c'})
})
