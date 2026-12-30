import {describe,expect,test,vi} from 'vitest'
import {buildStage,designGame} from '.'
import {basesGuide} from './baseChoice'
import {aimSamples} from './aimSamples'
import {boards} from './boards'
import {kitFor,playBase,playChanged,systemsResponse} from './ownSystems'
import {platformSamples} from './platformSamples'
import {raceSamples} from './raceSamples'
import {storySamples} from './storySamples'
import {aimingFits,basesFor,jumpingFits,racingFits,storyFits} from '../../src/director/baseWords'
import {readAim} from '../../src/bases/aim'
import {readPlatform} from '../../src/bases/platform'
import {readRace} from '../../src/bases/race'
import {readStory} from '../../src/bases/story'
import {applyDials,readDials} from '../../src/creative/free/tuning'
import type {CreativeProject} from '../../src/creative/types'
import {isGameDesign,testedBases,type GameDesign} from '../../src/director/types'

vi.setConfig({testTimeout:90_000})
const plain=(text:string)=>text.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase()

test.each([
  ['Vreau un joc de curse cu mașini',true],['A kart racing game with penguins',true],['Cursă de bărci pe un râu',true],['Drive a taxi and avoid traffic',true],['Conduc o motocicletă prin deșert',true],
  ['Horse race in the mountains',true],['Sanie cu câini pe gheață',true],['Formula 1 pe Marte',true],['Un joc de drift noaptea în oraș',true],['Barcă cu motor pe un râu plin de crocodili, trebuie să scap de pirați.',true],['O albină duce polenul cât mai mult și schimbă florile',false],['Rennspiel mit Schnecken',true],
  ['Campionat de karturi cu 3 piste și garaj între curse',true],['A kart championship with four tracks and a garage for upgrades',true],
  ['Parchez o rulotă într-un camping',false],['First person racing',false],['Racing for two players',false],['A platform game with cars',false],['Un puzzle cu mașini',false],
  ['Un joc cu pisici care prind pește',false],['Tower defense cu tancuri',false],['Fotbal cu mașini',false],
] as const)('racing · %s: %s',(text,fits)=>{expect(racingFits(plain(text))).toBe(fits)})
test.each([
  ['Un joc cu platforme în pădure',true],['A platformer about a ninja frog',true],['Sar peste prăpăstii până la castel',true],['Endless runner in space',true],['Climb the tower before the lava',true],
  ['Un joc gen Mario cu un arici',true],['O vulpe aleargă și sare peste bușteni',true],['Jump and run mit einer Katze',true],['Side-scrolling adventure of a robot',true],
  ['A racing game where cars jump',false],['Metroidvania in a cave with jumps',false],['Puzzle platformer with switches',false],['Swing on a rope and jump',false],['Platformer for two players',false],
  ['Șah cu dinozauri',false],['Un joc cu pisici care prind pește',false],['Un joc cu o trambulină',false],
] as const)('jumping · %s: %s',(text,fits)=>{expect(jumpingFits(plain(text))).toBe(fits)})
test.each([
  ['Un joc gen Angry Birds cu vulpi',true],['Minigolf pe Marte',true],['Mini golf in a garden',true],['A basketball free throw game',true],['Aruncă mingea la coș',true],['Tras cu arcul la ținte',true],['Trag cu arcul la mere puse pe sperietori, cu vânt.',true],
  ['Bowling cu dovleci',true],['Biliard într-un conac',true],['Curling cu pinguini',true],['Throw darts at balloons',true],['Praștie care dărâmă castele',true],['Catapult against a fortress',true],['Popice cu dinozauri',true],
  ['Tennis with robots',false],['Un joc de fotbal cu șuturi la țintă',false],['Aim and shoot waves of zombies',false],['First person archery',false],['Darts for two players',false],['Un joc cu pisici care prind pește',false],['Ghicește cuvântul',false],
] as const)('aiming · %s: %s',(text,fits)=>{expect(aimingFits(plain(text))).toBe(fits)})
test.each([
  ['A 2D detective game in a night train: search cabins, collect clues, question passengers and name the thief.',true],['Un RPG mic pe o insulă, în 3D: vorbesc cu trei personaje, primesc misiuni, adun resurse, fac unelte și înving un golem în peșteră.',true],
  ['An adventure about a lost puppy',true],['O aventură cu un dragon care și-a pierdut focul',true],['Un joc cu povești în care ajut oamenii din sat',true],['A mystery in a haunted house',true],['Vânătoare de comori pe o insulă',true],
  ['Help the villagers and find the lost city',true],['Ein Abenteuer im Wald',true],['Une aventure sous la mer',true],['Una aventura en el desierto',true],['Explorez o stație spațială părăsită',true],
  ['Visual novel despre liceu',false],['A co-op adventure',false],['Platform adventure with a fox',false],['Turn-based RPG with cards',false],['Farming RPG with seasons',false],['Tower defense',false],['Un joc cu pisici care prind pește',false],
  ['Quiz about history',false],['A racing game',false],
] as const)('adventure · %s: %s',(text,fits)=>{expect(storyFits(plain(text))).toBe(fits)})
test('friends who all do the same share a tested base, and other wishes for several players stay custom',()=>{
  const offered=(text:string)=>basesFor(plain(text))
  for(const [text,name] of [['Racing for two players','raceTrack'],['Un joc de curse pentru doi jucători','raceTrack'],['A co-op adventure','storyWorld'],['Platformer for two players','platformWorld'],
    ['Multiplayer zombie waves with friends','waveAction'],['Online multiplayer kart racing for 4 players','raceTrack'],['Cooperative platform game about two foxes','platformWorld'],['O aventură multijucător pe o insulă','storyWorld']] as const)
    expect(offered(text),text).toContain(name)
  for(const text of ['Darts for two players','Sudoku multiplayer','A MOBA for 4 players','Racing on split screen for two players','Co-op platformer where one player builds bridges and the other jumps','PvP arena shooter multiplayer first person',
    'Curse pentru doi jucători pe aceeași tastatură'])expect(offered(text),text).toEqual([])
  expect(basesGuide(['raceTrack'])).toContain('Play together')
  expect(basesGuide(['puzzleBoard'])).not.toContain('Play together')
})
test('a flat base is never offered for 3D, and every base has a guide that names it',()=>{
  expect(basesFor('sudoku with numbers','2d')).toEqual(['puzzleBoard'])
  expect(basesFor('sudoku with numbers','3d')).toEqual([])
  expect(basesFor('minigolf in a castle','3d')).toEqual(['aimShot'])
  for(const name of testedBases){
    expect(basesGuide([name])).toContain(name+' is a tested')
    expect(basesGuide([name])).toContain('Choose '+name+' when')
    expect(basesGuide([name])).toContain('hazardGoal none, no proofs, mechanics=[]')
  }
  expect(basesGuide([])).toBe('')
  expect(basesGuide([...testedBases])).toContain('Several tested bases are offered')
  expect(new TextEncoder().encode(basesGuide([...testedBases])).length).toBeLessThan(13_000)
})

const roles=['director','design','gameplay','qa'].map(role=>({role,brief:'Build and test the game'}))
const first={title:'The game',prompt:'Build the complete game on the base.',acceptance:'It can be won',check:'controls',proofs:[],roles:['gameplay','qa']}
const design={result:'design',hazardGoal:'none',concept:'A small game',controls:'Keys and touch',goal:'Win',art:'Drawn',audio:'Effects',constraints:[],mechanics:[],roles,steps:[first]}
function mock(...replies:unknown[]){
  const record=vi.fn(),bodies:{input:string;instructions:string;text:{format:{name:string;schema:{properties:Record<string,{enum?:string[]}>}}}}[]=[]
  const send=vi.fn<typeof fetch>().mockImplementation(async(_url,init)=>{
    bodies.push(JSON.parse(String(init?.body)))
    if(!replies.length)throw Error('Unexpected provider request')
    return Response.json({status:'completed',usage:{input_tokens:111,output_tokens:57,input_tokens_details:{cached_tokens:12}},
      output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(replies.shift())}]}]})
  })
  return {record,send,bodies}
}
const hooksOf=(names:string[],code:Record<string,readonly string[]>)=>Object.fromEntries(names.map(name=>[name,code[name]??[]]))
const cases=[
  {assembly:'raceTrack',prompt:'A kart race with funny animals.',wire:'jotcade_race_board_v1',sample:raceSamples[0],read:readRace,
    moments:['init','step','lap','prize','pass','hit','jump','draw'],code:{init:['t.fans=0;'],step:['t.fans=min(100,t.fans+0.05);','t.fill=t.fans/100;'],lap:['t.fans=min(100,t.fans+20);','note("Cheers!");'],draw:['for(let k=0;k<3;k++)ring(s.p.x,s.p.y,1+k*0.4,s.look.good);']}},
  {assembly:'platformWorld',prompt:'Un joc cu platforme despre o vulpe.',wire:'jotcade_platform_board_v1',sample:platformSamples[0],read:readPlatform,
    moments:['init','step','jump','prize','kill','hit','check','draw'],code:{init:['t.luck=0;'],prize:['t.luck++;','if(t.luck%5===0)note("Noroc!");'],step:['t.fill=t.luck%5/5;'],draw:['ring(s.p.x,s.p.y-0.6,1+t.fill,s.look.good);']}},
  {assembly:'aimShot',prompt:'Un joc gen Angry Birds cu gremlini.',wire:'jotcade_aim_board_v1',sample:aimSamples[0],read:readAim,
    moments:['init','step','shot','score','miss','level','draw'],code:{init:['t.heat=0;'],shot:['t.heat++;','if(t.heat%4===0){moreShots(1);note("Bonus!");}'],step:['t.fill=t.heat%4/4;'],draw:['ring(s.ball.x,s.ball.y,0.6+t.fill*0.4,s.look.good);']}},
  {assembly:'storyWorld',prompt:'Un RPG mic pe o insulă, în 3D: vorbesc cu oamenii și primesc misiuni.',wire:'jotcade_story_board_v1',sample:storySamples[1],read:readStory,
    moments:['init','step','talk','item','kill','hit','quest','place','make','draw'],code:{init:['t.trust=0;'],talk:['t.trust++;','if(t.trust%4===0)note("Trust!");'],step:['t.fill=t.trust%4/4;'],draw:['ring(s.p.x,s.p.y,0.8+t.fill*0.4,s.look.good);']}},
] as const
describe.each(cases)('$assembly',({assembly,prompt,wire,sample,read,moments,code})=>{
  const format=/3d/.test(String((sample as {view?:string}).view??(sample.answer as Record<string,unknown>).view??(sample.answer as Record<string,unknown>).camera))?'3d' as const:'2d' as const
  const plan={...design,assembly,format,title:sample.title}
  const made=async()=>{
    const {send,record,bodies}=mock(plan,sample.answer),ready=await designGame({prompt,autoRoute:true},'test',send,record)
    return {bodies,send,ready,game:await buildStage({prompt,design:ready,index:0,preview:true,components:true,inferredPlan:true},'test',send,record)}
  }
  test('one sentence becomes a finished game in two requests, without a paid check',async()=>{
    const {bodies,send,ready,game}=await made()
    expect(bodies[0].text.format.schema.properties.assembly.enum).toContain(assembly)
    expect(bodies[0].instructions).toContain(assembly+' is a tested base')
    expect(ready).toMatchObject({assembly,format,steps:[{check:'controls'}]})
    expect(isGameDesign(ready)).toBe(true)
    expect(send).toHaveBeenCalledTimes(2)
    expect(bodies[1].text.format.name).toBe(wire)
    expect(game).toMatchObject({provisional:true,autoplay:{verdict:'clean',base:true},playtest:{won:true}})
    expect(read(game.config.creative)).toMatchObject({title:sample.title})
  })
  test('a complex order adds its own systems, and a small edit is still played by the same player',()=>{
    const base=boards[assembly].response(sample.answer,sample.title,format),join=(value:unknown)=>(value as string[]).join('\n')
    const project:CreativeProject={version:1,format,title:sample.title,objective:String(base.objective),memory:String(base.memory),scenes:[],
      scripts:[{id:'init',source:join(base.init)},{id:'update',source:join(base.update)},{id:'draw',source:join(base.draw)},...(base.modules as {id:string;source:string[]}[]).map(({id,source})=>({id,source:join(source)}))]}
    expect(kitFor(project)!.hooks.map(([key])=>key)).toEqual(moments)
    const wired=systemsResponse({result:'game',systems:[{name:'A',does:'One.'},{name:'B',does:'Two.'}],name:'New system',hint:'It works by itself.',helpers:[],code:hooksOf([...moments],code)},project)
    const own=(wired.modules as {id:string;source:string[]}[]).find(file=>file.id==='twist')!.source.join('\n')
    expect(own).toContain('// New system. It works by itself.')
    expect(playBase(project)).toMatchObject({verdict:'clean',base:true,won:{},lost:{}})
    const edited={...project,scripts:project.scripts.map((file,k)=>k===2?file:{...file,source:k?file.source:file.source+'\n// a small edit'})}
    expect(playChanged(edited)).toMatchObject({verdict:'clean',base:true,won:{},lost:{}})
  })
  test('has its own Balance dials',async()=>{
    const project=(await made()).game.config.creative!,dials=readDials(project)
    expect(dials.length).toBeGreaterThan(4)
    const dial=dials[0],next=dial.value===dial.max?dial.value-dial.step:dial.value+dial.step
    expect(readDials(applyDials(project,new Map([[dial.key,next]])))[0].value).toBe(next)
  })
})
test('a plan with an unknown base, or a flat one in 3D, is not accepted',async()=>{
  const {send,record}=mock({...design,assembly:'aimShot',format:'2d',title:'Golf'}),plan=await designGame({prompt:'Minigolf in a garden',autoRoute:true},'test',send,record)
  expect(isGameDesign(plan)).toBe(true)
  expect(isGameDesign({...plan,format:'3d'})).toBe(true)
  expect(isGameDesign({...plan,assembly:'puzzleBoard',format:'3d'})).toBe(false)
  expect(isGameDesign({...plan,assembly:'other'} as unknown as GameDesign)).toBe(false)
})
