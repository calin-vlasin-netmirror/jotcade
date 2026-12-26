import {afterEach,describe,expect,it,vi} from 'vitest'
import {applyProgram} from '../../server/creativeProgram'
import {duoPlay} from '../../server/staging/duoPlay'
import {compatibilitySource} from '../catalog'
import {checkProject,creativeWorld} from './project'
import {orbit,rally} from './free/examples'
import {createFree,packFree} from './free/game'
import {audioEvents} from './free/audioEvents'
import {audioEdit,changeMix,directAudio,parseAudio,setMixes,withChannels} from './audioDesign'
import {audioHeader,audioToken,defaultMix,encodeMixes,mixMap,stageMix,type Mix} from './audioProfile'
import {listenerPoint,stageAudio} from './stageAudio'
import {creativeSound} from './sound'
import type {FreeFrame} from './free/api'

const empty={result:'project',title:'',format:'2d',objective:'',memory:'',init:[],update:[],draw:[],modules:[]}
const voiced={...orbit,scripts:orbit.scripts.map(f=>f.id==='update'?{...f,source:`
  if(tick===1){ stage(2);sound('coin',790,84);emitEvent('npcVoice','Hello![[ro]]Salut!'); }
  if(tick===3)sound('alarm',4,7,-2);
  if(tick===4)sound('jump');
  if(i.right){s.x+=2;score(s.x);}
`}:f)}
describe('Creative stage audio',()=>{
  it.each([orbit,rally])('edits $format draw metadata, preserving replay hashes and visuals',game=>{
    const project=audioEdit(game,'Adaugă muzică adaptivă și ambianță de pădure în lumea 2')!
    expect(project).toBeDefined()
    expect(checkProject(project)).toEqual([])
    const mixes=mixMap(project)
    expect(stageMix(mixes,2)).toMatchObject({style:'adaptive',bed:'forest'})
    expect(stageMix(mixes,1)).toMatchObject({style:'script',bed:'none'})
    expect(compatibilitySource(creativeWorld(game))).toBe(compatibilitySource(creativeWorld(project)))
    expect(createFree(game).frame()).toEqual(createFree(project).frame())
    expect(setMixes(project,[])).toEqual(game)
    expect(directAudio(game,'Change the road.',project)).toEqual(project)
    expect(audioToken(directAudio(game,'Do not change the music.',project))).toBe(audioToken(project))
  })
  it('applies local edits only for known commands and lets the model add missing dialogue events',()=>{
    expect(audioEdit(orbit,'Pune muzică și adaugă un inamic.')).toBeUndefined()
    expect(audioEdit(orbit,'Add voices')).toBeUndefined()
    expect(audioEdit(orbit,'Add spatial effects')).toBeUndefined()
    expect(audioEdit(voiced,'Pune sunete spațiale')).toBeDefined()
    expect(audioEdit(voiced,'Add spatial effects')).toBeDefined()
    expect(audioEdit(orbit,'Can I have some music?')).toBeUndefined()
    expect(audioEdit(orbit,'Păstrează muzica')).toBeUndefined()
    const next=audioEdit(voiced,'Pune voci în română și muzică de luptă')!
    expect(stageMix(mixMap(next),1)).toMatchObject({voice:'ro',style:'battle'})
  })
  it('respects channel exclusions except where explicitly enabled',()=>{
    const disabled=withChannels(orbit,false,false)
    const score=audioEdit(disabled,'Add adaptive music')!
    expect(score.audio).toBe('no-effects')
    const restored=audioEdit(score,'Add forest ambience')!
    expect(restored).not.toHaveProperty('audio')
    expect(checkProject(restored)).toEqual([])
    expect(mixMap(directAudio(disabled,'Adaptive music and rain ambience'))).toEqual([])
  })
  it('creates bounded stage profiles, parses individual levels and keeps unsupported fields inert',()=>{
    const map=parseAudio('Stage 2 calm music 30% and rain ambience 60%, effects 44%; world 5 battle music and no spatial effects',[])
    expect(stageMix(map,2)).toMatchObject({style:'calm',bed:'rain',music:30,air:60,effects:44})
    expect(stageMix(map,5)).toMatchObject({style:'battle',spatial:false})
    expect(stageMix(map,4)).toEqual(defaultMix)
    expect(()=>parseAudio('Music in world 257',map)).toThrow(/stage/)
    expect(()=>encodeMixes(changeMix(map,0,{music:101}))).toThrow(/values/)
    for(const token of ['x','1,1,9,0,1,1,1,0','2,1,1,0,1,1,1,0;2,1,1,0,1,1,1,0','1,1,1,0,256,1,1,0','999,0,0,1,1,1,1,1']){
      const project={...orbit,scripts:[{id:'draw',source:audioHeader+token}]}
      expect(mixMap(project)).toEqual([])
    }
  })
  it('recognizes explicit ambient beds without mistaking lighting requests for audio',()=>{
    expect(stageMix(mixMap(audioEdit(orbit,'Add ambient waves.')!),1).bed).toBe('waves')
    expect(stageMix(mixMap(directAudio(orbit,'Add ambient waves in stage 2.')),2).bed).toBe('waves')
    expect(audioEdit(orbit,'Add ambient forest lighting.')).toBeUndefined()
  })
  it('never treats visual ambience, voice chat or weather alone as a request for playback',()=>{
    for(const request of ['Ambient forest lighting','Pune lumină ambientală caldă','Voice chat in a forest','A castle on a rainy day']){
      expect(directAudio(orbit,request)).toBe(orbit)
    }
  })
  it('reserves a slot for the default after 16 stage overrides',()=>{
    let map=changeMix([],1,{style:'battle'})
    for(let i=2;i<=16;i++)map=changeMix(map,i,{style:'calm'})
    expect(()=>changeMix(map,17,{style:'drive'})).toThrow(/override/)
    expect(mixMap(setMixes(orbit,changeMix(map,0,{style:'drive'})))).toHaveLength(17)
  })
  it('keeps palette at the start, audio directly below it and existing scene trailers intact',()=>{
    const project={...orbit,scripts:orbit.scripts.map(f=>f.id==='draw'?{...f,source:'// @jotcade-palette-v1 []\n'+f.source+'\n// trailing hook'}:f)}
    const edited=setMixes(project,parseAudio('Music in world 2',[]))
    expect(edited.scripts[2].source.startsWith('// @jotcade-palette-v1 []\n'+audioHeader)).toBe(true)
    expect(setMixes(edited,[])).toEqual(project)
  })
  it('accepts a server patch changing only the mix, with no gameplay rewrite',()=>{
    const next=applyProgram(empty,'auto',orbit,'În lumea 2 pune muzică adaptivă și ambianță de ploaie.')
    expect(stageMix(mixMap(next),2)).toMatchObject({style:'adaptive',bed:'rain'})
    expect(next.scripts.slice(0,2)).toEqual(orbit.scripts.slice(0,2))
  })
  it('keeps speech and spatial cues across coalesced ticks and clears coordinates on the next cue',()=>{
    const game=createFree(voiced),events=audioEvents(game)
    for(let i=0;i<2;i++){game.step();events.capture()}
    expect(events.render()).toMatchObject({stage:2,cue:'coin',source:[790,84],spoken:'Hello![[ro]]Salut!'})
    game.step();events.capture()
    expect(events.render()).toEqual({stage:2,cue:'alarm',source:[4,7,-2],spoken:undefined})
    game.step();events.capture()
    expect(events.render()).toEqual({stage:2,cue:'jump',source:undefined,spoken:undefined})
    const saved=createFree(voiced,'',game.snapshot())
    expect(audioEvents(saved).render()).toEqual({stage:2,cue:'',source:undefined,spoken:undefined})
  })
  it.each(['coop','versus','custom'] as const)('delivers the same cue to both %s views',mode=>{
    const game=duoPlay({...voiced,scripts:voiced.scripts.map(f=>f.id==='update'?{...f,source:'if(i.customDuo)s.x=1;'+f.source}:f)},mode)
    const idle=packFree(0)
    game.step(idle,idle);game.step(idle,idle)
    for(const seat of [0,1])expect(game.render(seat)).toMatchObject({stage:2,source:[790,84],cue:'coin',spoken:'Hello![[ro]]Salut!'})
  })
})
const frame=(tick:number):FreeFrame=>({tick,status:'running',commands:[],score:0})
const profiles=(patch:Partial<Mix>)=>changeMix([],0,patch)
const ctx={} as AudioContext
afterEach(()=>vi.unstubAllGlobals())

describe('runtime mix',()=>{
  it('positions 2D cues relative to the screen and 3D cues relative to the camera',()=>{
    expect(listenerPoint(frame(0),[480,270])).toEqual([0,0,-1])
    const scene:FreeFrame={...frame(0),commands:[{op:'camera',args:[10,0,10,11,0,10]}]}
    expect(listenerPoint(scene,[11,2,13])).toEqual([3,2,-1])
    expect(listenerPoint(scene,[NaN,0])).toBeUndefined()
  })
  it('reacts to pickups, danger and elapsed ticks without leaking combat into a new world',()=>{
    const sound=stageAudio(undefined,profiles({style:'adaptive'}))
    const style=(t:number,cue='',stage=1)=>sound.mix(ctx,frame(t),{stage,cue},'en',1).track?.style
    expect([style(1),style(2,'coin'),style(4,'hit'),style(6),style(130),style(131,'shot'),style(132,'',2)])
      .toEqual(['calm','drive','battle','battle','calm','battle','calm'])
  })
  it('never uses a remote speech service, never queues overlapping lines and stops on mute',()=>{
    const speak=vi.fn(),cancel=vi.fn()
    const voices=[{lang:'ro-RO',localService:false}]
    vi.stubGlobal('speechSynthesis',{getVoices:()=>voices,speak,cancel})
    vi.stubGlobal('SpeechSynthesisUtterance',class {constructor(public text:string){}})
    vi.stubGlobal('AudioContext',class {state='running';async close(){}})
    const sound=creativeSound(undefined,profiles({voice:'auto'}))
    const deliver=(tick:number)=>sound.frame(frame(tick),{cue:'',stage:1,spoken:'Bun venit!'},'ro')
    deliver(1)
    sound.unlock()
    deliver(2)
    expect(speak).not.toHaveBeenCalled()
    voices.push({lang:'ro-RO',localService:true})
    deliver(3);deliver(4)
    expect(speak).toHaveBeenCalledTimes(1)
    expect(speak.mock.calls[0][0]).toMatchObject({text:'Bun venit!',voice:voices[1]})
    sound.level(0)
    expect(cancel).toHaveBeenCalledTimes(1)
    deliver(900)
    expect(speak).toHaveBeenCalledTimes(1)
    sound.close()
  })
  it('bounds loop allocations and releases the ambience on end and close',()=>{
    const start=vi.fn(),stop=vi.fn()
    const context={
      createBuffer:vi.fn(()=>({getChannelData:()=>new Float32Array(66150)})),
      createBufferSource:()=>({start,stop,connect(){},disconnect(){}}),
      createGain:()=>({gain:{setTargetAtTime(){}},connect(){},disconnect(){}})
    } as unknown as AudioContext
    const effects=stageAudio(undefined,changeMix(profiles({bed:'rain'}),2,{bed:'forest'}))
    for(let i=0;i<1200;i++)effects.mix(context,frame(i),{stage:i<400||i>=800?1:2,cue:''},'en',1)
    effects.mix(context,{...frame(1200),status:'won'},{stage:1,cue:''},'en',1)
    expect(context.createBuffer).toHaveBeenCalledTimes(2)
    expect(start).toHaveBeenCalledTimes(3)
    expect(stop).toHaveBeenCalledTimes(3)
    effects.dispose()
    expect(stop).toHaveBeenCalledTimes(3)
  })
})
