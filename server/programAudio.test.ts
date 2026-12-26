import {afterEach,expect,test,vi} from 'vitest'
import {compatibilitySource} from '../src/catalog'
import {blackout} from '../src/creative/blackout'
import {orbit,rally} from '../src/creative/free/examples'
import {createFree,packFree} from '../src/creative/free/game'
import {checkProject,creativeWorld,projectFiles} from '../src/creative/project'
import {creativeSound} from '../src/creative/sound'
import {changeFile,importProject} from '../src/creative/source'
import {applyProgram,programSnapshot} from './creativeProgram'
import {projectAudio} from './programAudio'

test.each([
  ['FĂRĂ MUZICĂ SAU SUNETE!', 'silent'],
  ['Nu vreau nici muzică, nici sunete.', 'silent'],
  ['Jocul să fie complet silențios.', 'silent'],
  ['Vreau o cursă 3D fără sunet.', 'silent'],
  ['Keep the game silent.', 'silent'],
  ['No music or SFX.', 'silent'],
  ['No audio.', 'silent'],
  ['Oprește efectele sonore, păstrează muzica.', 'no-effects'],
  ['No sound effects, with background music.', 'no-effects'],
  ['Mute all sound effects.', 'no-effects'],
  ['Fără muzică de fundal, dar cu efecte sonore.', 'no-music'],
  ['Don’t add music. Keep the gate sounds.', 'no-music'],
  ['No sound on jump.', undefined],
  ['Fără sunet de motor.', undefined],
  ['Remove sounds when I jump.', undefined],
  ['Nu scoate muzica, nu modifica sunetele.', undefined],
  ['Do not disable music. No obstacles.', undefined],
] as const)('resolves project-wide Creative audio exclusions in %s', (request,policy)=>{
  expect(projectAudio(request)).toBe(policy)
})

test('a later creator instruction overrides only the requested channel',()=>{
  expect(projectAudio('Fă porțile mov.', 'silent')).toBe('silent')
  expect(projectAudio('Apply the changes we just discussed.', 'no-effects')).toBe('no-effects')
  expect(projectAudio('Adaugă sunete.', 'silent')).toBe('no-music')
  expect(projectAudio('Turn on music.', 'silent')).toBe('no-effects')
  expect(projectAudio('Reactivează efectele sonore.', 'no-effects')).toBeUndefined()
  expect(projectAudio('Restore audio.', 'silent')).toBeUndefined()
})

test.each([orbit,rally])('silence alone is a valid edit of $format games, retaining source and save compatibility',original=>{
  const empty={result:'project',title:'',format:original.format,objective:'',memory:'',init:[],update:[],draw:[],modules:[]}
  const muted=applyProgram(empty,'auto',original,'Fără muzică și sunete.')
  expect(muted.audio).toBe('silent')
  expect(muted.scripts).toEqual(original.scripts)
  expect(compatibilitySource(creativeWorld(muted))).toBe(compatibilitySource(creativeWorld(original)))
  expect(importProject(JSON.stringify(muted))).toEqual(muted)
  expect(programSnapshot(muted).audio).toBe('silent')
  const {path,content}=projectFiles(muted)[0]
  expect(changeFile(muted,path,content.replace(original.title,'New title')).audio).toBe('silent')
  expect(()=>changeFile(muted,path,content.replace('silent','no-music'))).toThrow(/title and objective/)
  const renamed=applyProgram({...empty,title:'New name'},'auto',muted,'Redenumește jocul.')
  expect(renamed.audio).toBe('silent')
  expect(applyProgram(empty,'auto',renamed,'Restore audio.')).not.toHaveProperty('audio')
  expect(original).not.toHaveProperty('audio')
})

test('only known policies on free games pass validation',()=>{
  expect(checkProject({...orbit,audio:'invalid'})).not.toEqual([])
  expect(checkProject({...blackout,audio:'silent'})).not.toEqual([])
  expect(checkProject(blackout)).toEqual([])
})

test('a new game and resumed co-op game suppress incompatible cues without changing gameplay',()=>{
  const muted=applyProgram({result:'project',...programSnapshot(rally)},'3d',undefined,'No music or sound effects.')
  const original=createFree(rally)
  const snapshot=original.snapshot()
  snapshot.track={style:'drive',intensity:.4}
  const single=createFree(muted)
  const paired=createFree(muted,'',snapshot,true)
  expect(paired.frame().track).toBeUndefined()
  expect(paired.snapshot().track).toBeUndefined()
  let cues=0
  for(let tick=0;tick<400;tick++){
    original.step(packFree(4))
    if(original.takeCue())cues++
    single.step(packFree(4))
    paired.step(packFree(4),packFree(0))
    expect(single.takeCue()).toBe('')
    expect(paired.takeCue()).toBe('')
  }
  expect(cues).toBeGreaterThan(0)
  expect(single.state).toEqual(original.state)
  expect(paired.state).toEqual(original.state)
})

afterEach(()=>vi.unstubAllGlobals())

test('no automatic victory or loss cue bypasses the effects exclusion',()=>{
  const opened=vi.fn(),tone=vi.fn()
  vi.stubGlobal('AudioContext',class {
    state='running'
    createOscillator=tone
    constructor(){opened()}
  })
  const silent=creativeSound('silent')
  silent.unlock()
  silent.play('','won')
  silent.play('','lost')
  expect(opened).not.toHaveBeenCalled()
  const musicOnly=creativeSound('no-effects')
  musicOnly.unlock()
  musicOnly.play('coin','running')
  musicOnly.play('','won')
  musicOnly.play('','lost')
  const effectsOnly=creativeSound('no-music')
  effectsOnly.unlock()
  effectsOnly.arrange({style:'drive',intensity:.4},0)
  expect(opened).toHaveBeenCalledTimes(2)
  expect(tone).not.toHaveBeenCalled()
})
