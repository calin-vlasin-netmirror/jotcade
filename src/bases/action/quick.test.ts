import {expect,test} from 'vitest'
import {compileAction} from '../../../server/director/waveAction'
import {waveSamples} from '../../../server/director/waveSamples'
import {applyDials,readDials} from '../../creative/free/tuning'
import {checkProject} from '../../creative/project'
import {readAction} from './index'
import {actionWords} from './quick'

const {answer,title,format}=waveSamples[0]
const {project}=compileAction(answer,title,format)
const spec=readAction(project)!
const tuned=(text:string)=>{const next=actionWords(project,text);return next&&readAction(next.project)}

test.each([
  ['Fă ursul mai rapid','heroSpeed',125],['mai mulți inamici','foeCount',125],['inamici mai puțini','foeCount',80],['Make the enemies much slower','foeSpeed',63],
  ['mai puțin damage','damage',80],['trage de două ori mai repede','fireRate',200],['Boss-ul să aibă mai multă viață','bossHealth',125],
  ['șeful e prea... ',undefined,0],['Reduce viteza inamicilor cu 30%','foeSpeed',70],['double damage','damage',200],['un pic mai mulți inamici','foeCount',112],
  ['inamicii mai puțin puternici','foeHealth',80],['stronger enemies','foeHealth',125],
] as const)('%s',(text,key,value)=>{
  const next=tuned(text)
  if(!key)return expect(next).toBeUndefined()
  expect(next?.tune[key]).toBe(value)
})
test('counted things, several changes and overall difficulty',()=>{
  expect(tuned('Vreau 6 valuri')?.waves).toBe(6)
  expect(tuned('10 vieți')?.hero.hp).toBe(10)
  expect(tuned('mai multe vieți')?.hero.hp).toBeGreaterThan(spec.hero.hp)
  expect(tuned('Inamici mai lenți și mai puțini, 5 valuri')).toMatchObject({waves:5,tune:{foeSpeed:80,foeCount:80}})
  const easy=tuned('Fă jocul mai ușor')!
  expect(easy.tune.foeHealth).toBeLessThan(100)
  expect(easy.tune.bossHealth).toBeLessThan(100)
  expect(actionWords(project,'double damage')!.done).toEqual(['Weapon damage 100% to 200%'])
})
test.each(['Adaugă un dragon','mai mulți inamici roșii','un boss mai rapid','mai mulți inamici rapizi','more fast enemies','20 valuri','90 de secunde','inamici',
  'Vreau un magazin','mai mare','fă ursul mai mare și albastru','',"don't make it faster",'nu mai mulți inamici','mai rapid și cu muzică rock'])('"%s" is left for the AI',text=>{
  expect(actionWords(project,text)).toBeUndefined()
})
test('the Balance sliders change the same numbers and keep the game complete',()=>{
  const dials=readDials(project)
  expect(dials.map(d=>d.key)).toEqual(['damage','fireRate','heroSpeed','health','foeCount','foeSpeed','foeHealth','bossHealth','waves'])
  const next=applyDials(project,new Map([['foeCount',150],['health',9]]))
  expect(checkProject(next)).toEqual([])
  expect(readAction(next)).toMatchObject({hero:{hp:9},tune:{foeCount:150,damage:100}})
  expect(()=>applyDials(project,new Map([['foeCount',500]]))).toThrow('between 25 and 400')
  expect(()=>applyDials(project,new Map([['foeCount',100]]))).toThrow('Change a setting')
  expect(()=>applyDials(project,new Map([['seconds',90]]))).toThrow('changed')
})
test('a mechanic edited by hand survives a change of numbers',()=>{
  const own={...project,scripts:project.scripts.map(file=>file.id==='twist'?{...file,source:file.source+'\n// mine'}:file)}
  expect(actionWords(own,'mai rapid')!.project.scripts.find(file=>file.id==='twist')!.source).toContain('// mine')
  const other={...project,scripts:project.scripts.map(file=>file.id==='foes'?{...file,source:file.source+'\n// mine'}:file)}
  expect(actionWords(other,'mai rapid')).toBeUndefined()
})
