import {expect,test} from 'vitest'
import {creativeWorld} from '../../src/creative/project'
import {arenaWorld} from '../../src/arena/project'
import {defaultArena} from '../../src/arena/spec'
import {neonRift} from '../../src/creative/free/neonRift'
import {orbit,rally} from '../../src/creative/free/examples'
import {pearlbound} from '../../src/creative/free/pearlbound'
import {checkWorld} from '../../src/game2d/rules'
import {applyProgram} from '../creativeProgram'
import {publicRisk,publicStrings,releaseRisk} from './safety'

const publish=(code:string)=>{
  const draw=code.startsWith('text(')?[code]:[]
  const config=creativeWorld(applyProgram({
    result:'project',format:'2d',title:'Tile Cave',objective:'Reach the exit',memory:'',init:['s.x=60;s.y=60;s.t=0;s.r=7;',...draw.length?[]:[code]],
    draw:["circle(s.x,s.y,14,'#ffcc00');",...draw],update:['if(i.pressA){score(100);win();}'],modules:[],
  },'2d'))
  expect(checkWorld(config).ok,code).toBe(true)
  return releaseRisk({title:'Tile Cave',description:'Find the exit',prompt:'',config},'')
}
const phones=['+40 722 123 456','+1 (415) 555-2671','0040722123456','Tel.+40722123456','Tel.0040722123456','nr+40722123456','(0040) 722 123 456']

test.each([
  's.t=s.t+0.01666667;',
  's.map=["1111111111111111","1000000000000001","0011111111111100","1111111111111111"];',
  's.rows=["0012 0034 0012 0056","0012003400560012"];',
  's.level=`0011002200330044\n0010002000300040`;',
  's.r=(s.r*1664525+1013904223)%4294967296;',
  's.r=s.r+1234567890;',
  's.x=s.x+100-(20-10)*2-300;',
  "s.label='Score '+1234567890;",
  's.label=`Score ${s.r+1234567890}`;',
  '// s.r*1664525+1013904223 repeats too soon\ns.r=9;',
])('ordinary numbers in a script never block sharing: %s',code=>expect(publish(code)).toBeUndefined())
test.each([
  ...phones.map(phone=>`s.label='Call me ${phone}';`),
  "s.label='+40 722 123 456';","text('0040 722 123 456',480,60,22,'#ffffff');",'s.label=`Call\n+40722123456`;',
  "s.label='\\x2b40722123456';",'// call +40 722 123 456\ns.r=9;',
  "s.label='mail test@example.com';","s.label='Join discord.gg/abc';","s.label='Send me your password';",
])('contact details in a script still block sharing: %s',code=>expect(publish(code)).toMatch(/contact details/))
test('titles and stories of heroes are read before a lane battle is shared',()=>{
  const risk=(story:string)=>releaseRisk({title:'Wildwood',description:'',prompt:'',config:arenaWorld({...defaultArena(),cast:{flint:{title:'The Kiln Keeper',story}}})},'')
  expect(risk('He held the bridge alone for one night. Stay close when the shield goes up.')).toBeUndefined()
  expect(risk('Call me +40 722 123 456 for more heroes.')).toMatch(/contact details/)
  // A hero may be called like a part of the game that stays private.
  for(const id of ['memory','prompt','artwork','flint'])
    expect(publicStrings({config:{arena:{cast:{[id]:{title:'The Keeper',story:'He held the gate.'}}},memory:'private'}}),id).toEqual(['The Keeper','He held the gate.'])
})
test('human text keeps the full phone and e-mail check',()=>{
  for(const phone of phones)expect(publicRisk(phone),phone).toMatch(/contact details/)
  expect(publicRisk('Write to test@example.com')).toBeTruthy()
  for(const text of ['Win 1000000000 points','Reach 10000000000','Get +10 000 000 points','Runs at 1.0012345678901 speed','Beat 2000 1500 1200 900'])
    expect(publicRisk(text),text).toBeUndefined()
})
test('messages in older rule files are checked line by line',()=>{
  const config=creativeWorld(orbit)
  const rules=(source:string)=>releaseRisk({title:'Fort',description:'',prompt:'',
    config:{...config,creative:{...orbit,format:undefined,scripts:[{id:'main',source}]}}},'')
  expect(rules('start -> message Call +40 722 123 456')).toMatch(/contact details/)
  expect(rules('start -> set clock 0.0012345678901\nstart -> add clock 1000000000')).toBeUndefined()
})
test('the built-in games can be shared',()=>{
  for(const project of [orbit,rally,neonRift,pearlbound])
    expect(releaseRisk({title:project.title,description:'',prompt:'',config:creativeWorld(project)},''),project.title).toBeUndefined()
})
