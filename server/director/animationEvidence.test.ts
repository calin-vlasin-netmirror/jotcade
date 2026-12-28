import {expect,test} from 'vitest'
import type {CreativeProject} from '../../src/creative/types'
import {animationEvidence,animationRequest,standaloneStroke} from './animationEvidence'
import {motionLayer} from './motionLayer'

const request='Când apăs pe Space, vreau să dea din bețe pentru a accelera.'
const front='camera(0,3,s.w+8,0,0,s.w,55);'
const torso="sphere(0,.7,s.w,.7,'#ffa');"
const stroke=(side:number)=>"line("+side+"*.9,1.2-s.t*.02,s.w,"+side+"*1.25,.05,s.w+.4+s.t*.065,'#321',.06);"
const pair=stroke(1)+stroke(-1)
function fixture(props:string,body=torso,camera=front,update='if(i.pressA)s.t=16;'):CreativeProject{
  return {version:1,title:'Sprint',objective:'Reach the gate',format:'3d',memory:'',scenes:[],scripts:[
    {id:'init',source:'s.t=0;s.w=0;'},
    {id:'update',source:'if(s.t>0)s.t--;'+update+'s.w+=s.t>0?.2:.1;if(i.a)score(5);'},
    {id:'draw',source:camera+body+'if(s.t>0){'+props+'}'}
  ]}
}

test.each([request,'On spacebar, animate both ski poles.', 'Press Space to push with sticks.',
  'Pe spațiu, împinge în bețe.', 'Cand dau pe space sa dea din bete.'])('detects the requested motion %s',text=>{
  expect(animationRequest(text)).toBe(true)
})
test.each(['Put two poles beside the gate.', 'Space boost makes me move faster.', 'Nu mai anima bețele pe Space.',
  'On Space, swing a stick.', 'Press Space to swing both sticks at the opponent.', 'On Space push with a staff.',
  'Push with a single ski pole on Space.', 'On Space animate the sticks in combat.',
  'Jump on Space. Move the poles by the road.', 'Push on Space without ski poles.'])('skips unrelated requests %s',text=>{
  expect(animationEvidence(fixture(pair),text)).toBeUndefined()
})
test('measures motion in body coordinates with either camera direction',()=>{
  for(const camera of [front,front.replace('+8','-8')]){
    const result=animationEvidence(fixture(pair,torso,camera),request)
    expect(result?.status).toBe('measured')
    expect(result?.evidence).toMatch(/sweep of \d/)
  }
})
test('also recovers shafts rotated around a cylinder axis',()=>{
  const poles=[-1,1].map(x=>"cylinder("+x+",.75,s.w,.03,1.5,'#321',0,s.t*.06,0);").join('')
  expect(animationEvidence(fixture(poles),request)?.status).toBe('measured')
})
test.each([
  ['score alone',''],
  ['dots',"sphere(.9,.5,s.w,.09,'#fff');sphere(-.9,.5,s.w,.09,'#fff');"],
  ['one shaft',stroke(1)],
  ['hidden shafts',pair.replaceAll('*.9','*.15').replaceAll('*1.25','*.2')],
  ['stubs',pair.replaceAll('1.2-s.t*.02','.4').replaceAll('.4+s.t*.065','.1')],
  ['floating',pair.replaceAll('.05,s.w','.65,s.w')],
  ['one frozen shaft',stroke(-1)+stroke(1).replaceAll('s.t','1')],
  ['static props',pair.replaceAll('s.t','1')],
  ['scene scrolling past props',pair.replaceAll('s.t','1').replaceAll('s.w','2')],
  ['one frame', 'if(s.t==16){'+pair+'}'],
  ['one change between two static poses',pair.replaceAll('s.t','(s.t>8?15:1)')],
  ['subpixel rods',pair.replaceAll('.06);','.001);')],
])('rejects %s and gives scaled repair targets',(_,props)=>{
  const result=animationEvidence(fixture(props),request)
  expect(result?.status).toBe('failed')
  expect(result?.evidence).toContain('radius 0.7')
})
test('paired sampling excludes ordinary animation and camera-only motion',()=>{
  const normal=fixture(pair,torso,front,'if(tick==7)s.t=16;')
  const pan=fixture(pair.replaceAll('s.t','2'),torso,front.replace('camera(0','camera(s.t*.09'))
  for(const project of [normal,pan])expect(animationEvidence(project,request)?.status).toBe('failed')
})
test('only an absent action needs a new layer, not a hidden, frozen or incomplete pair',()=>{
  expect(animationEvidence(fixture(''),request)?.missingPair).toBe(true)
  for(const code of [stroke(1),pair.replaceAll('s.t','1'),pair.replaceAll('*.9','*.15').replaceAll('*1.25','*.2')]){
    expect(animationEvidence(fixture(code),request)).toMatchObject({status:'failed',missingPair:false})
  }
})
test('measures both hand attachments in 3D even when the gloves line up in two axes',()=>{
  const gloves=(depth:number)=>[-1,1].map(side=>"sphere("+side+"*.9,1.2-s.t*.02,s.w+"+depth+",.14,'#eee');").join('')
  expect(animationEvidence(fixture(pair+gloves(.46)),request)).toMatchObject({status:'failed',
    evidence:expect.stringContaining('glove spheres')})
  expect(animationEvidence(fixture(pair+gloves(0)),request)?.status).toBe('measured')
})
test('the action layer binds only measured fields, keeps logic intact and replays in both travel directions',()=>{
  const binding={result:'patch',x:'0',z:'s.z',countdown:'s.t',palette:'copper',stroke:'strong',cadence:'single'}
  for(const sign of [1,-1]){
    const game=fixture("sphere(0,1,s.z,.1,'#ffe');",torso.replace('s.w','s.z'),front.replaceAll('s.w','s.z'))
    game.scripts[0].source='s.t=0;s.z=0;'
    game.scripts[1].source='if(i.pressA)s.t=18;if(s.t>0)s.t--;s.z'+(sign===1?'+':'-')+'=.3;if(i.a)score(5);'
    const layer=motionLayer(game)!
    expect(layer.compile({...binding,x:'0);win();'})).toBeUndefined()
    expect(layer.compile({...binding,countdown:'s.z'})).toBeUndefined()
    expect(layer.compile({...binding,update:'score(100)'})).toBeUndefined()
    const original=game.scripts[2].source
    for(const stroke of ['strong','smooth'])for(const cadence of ['single','double']){
      const code=layer.compile({...binding,stroke,cadence})
      expect(code).toBeTruthy()
      game.scripts[2].source=original+'\n'+code
      expect(animationEvidence(game,request)?.status).toBe('measured')
    }
    game.scripts[1].source='s.z+=.1;'
    expect(motionLayer(game)).toBeUndefined()
  }
})
test('a second requested change must not be restricted to drawing',()=>{
  expect(standaloneStroke(request)).toBe(true)
  for(const extra of ['Pune 3 obstacole pe drum.', 'Adaugă un urs.', 'Give Space a cooldown.', 'și să sară peste obstacole pe Space.'])
    expect(standaloneStroke(request+' '+extra)).toBe(false)
})
test('measures the deck below the central solid and derives world-unit repair targets',()=>{
  const game=fixture('',"surface('ice',0,-.5,0,10,.2,20,'#dee');"+torso)
  const result=animationEvidence(game,request)
  expect(result?.evidence).toContain('ground y≈-0.4')
  expect(result?.evidence).toContain('width 0.084')
})
test('insufficient evidence on an ambiguous body, early loss or unsupported drawing format',()=>{
  const flat=fixture(pair)
  flat.format='2d'
  for(const project of [flat,fixture(pair,torso+torso),fixture(pair,torso,front,'if(i.pressA)lose();')]){
    expect(animationEvidence(project,request)?.status).toBe('unverified')
  }
})
