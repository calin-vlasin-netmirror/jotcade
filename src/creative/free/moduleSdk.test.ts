import {describe,it,expect} from 'vitest'
import {createFree,packFree} from './game'
import {moduleTemplates} from './modules'
import {orbit} from './examples'
import {expeditionDrive} from './expeditionDrive'
import {checkProject} from '../project'
import type {ScriptFile} from '../types'
import {exportPack,readPack,installPack,removeModule,verifyPack,patchModule,packLimit} from './moduleSdk'
import {applyProgram,focusedProgram} from '../../../server/creativeProgram'

const files=[
  {id:'double',source:'function twice(n){return n*2}'},
  {id:'unrelated',source:'function helper(n){return n}'},
  {id:'coins',source:'function profit(n){return bonus(n)+10}'},
  {id:'premium_bonus',source:'function bonus(n){return twice(n)+4}'},
]
const streak=moduleTemplates.find(t=>t.id==='streak')!
const active={id:streak.id,source:streak.source}
describe('Creative module SDK',()=>{
  it('exports dependency closure only and imports the same pack in Creative 2D and 3D',()=>{
    const pack=exportPack(files,'coins')
    expect(pack.files.map(f=>f.id)).toEqual(['double','coins','premium_bonus'])
    expect(readPack(JSON.stringify(pack))).toEqual(pack)
    for(const p of [orbit,expeditionDrive]){
      const scripts=installPack(p.scripts,pack.files)
      expect(checkProject({...p,scripts})).toEqual([])
      expect(()=>installPack(scripts,pack.files)).toThrow(/already installed/)
      expect(scripts.length-p.scripts.length).toBe(3)
    }
  })
  it('rejects missing dependencies and collisions without overwriting user data',()=>{
    expect(()=>exportPack([files[2]])).toThrow(/bonus/)
    expect(()=>exportPack([files[0],files[0]])).toThrow(/Duplicate/)
    const first=installPack(orbit.scripts,[files[0]])
    expect(()=>installPack(first,[{id:'double',source:'function twice(n){return n}'}])).toThrow(/different code/)
    expect(first.at(-1)).toEqual(files[0])
    expect(first.at(-1)).not.toBe(files[0])
  })
  it('rejects invalid envelopes, reserved names and host code before installation',()=>{
    const pack=exportPack(files)
    expect(()=>readPack(JSON.stringify({...pack,version:2}))).toThrow(/version/)
    expect(()=>readPack(JSON.stringify({...pack,title:'extra'}))).toThrow(/version/)
    expect(()=>readPack(' '.repeat(packLimit+1))).toThrow(/260/)
    for(const bad of [
      {id:'draw',source:files[0].source},{id:'../file',source:files[0].source},
      {id:'nested',source:'function run(){fetch("url")}'},{id:'owner',source:'const user=1;'},
      {id:'inline',source:'function run(){};run()'},
      {id:'hook',source:'// @jotcade-hook update other\nfunction ok(){}'},
      {id:'draw_hook',source:'// @jotcade-hook draw change\nfunction change(){win()}'},
    ])expect(()=>verifyPack([bad])).toThrow()
  })
  it('turns on hooks only by request, keeps gameplay and removes the original wiring exactly',()=>{
    const p={...orbit,scripts:[
      {id:'init',source:'s.n=0'},
      {id:'update',source:'if(i.a)score(++s.n)'},
      {id:'draw',source:"circle(100,100,20,'#eeeeee')"},
    ]}
    const inactive=installPack(p.scripts,[active])
    expect(inactive.slice(0,3)).toEqual(p.scripts)
    const scripts=installPack(inactive,[active],true)
    expect(checkProject({...p,scripts})).toEqual([])
    const game=createFree({...p,scripts})
    game.step(packFree(16));game.step(packFree(16))
    expect(game.frame().commands.some(c=>c.op==='text'&&c.args[0]==='Streak ×2')).toBe(true)
    expect(game.state.score).toBe(2)
    expect(removeModule(scripts,streak.id)).toEqual(p.scripts)
  })
  it('changes one function through the AI patch protocol without rewriting siblings or comments',()=>{
    const first='function stepOne(n){return n+1}'
    const last='function stepTwo(n){return n+2}'
    const current={...orbit,scripts:[...orbit.scripts,{id:'steps',source:first+'\n// editor note\n'+last}]}
    const patch=['// @jotcade-patch','function stepTwo(n){return n+3}']
    const next=applyProgram({result:'project',format:'2d',title:'',objective:'',memory:'',init:[],update:[],draw:[],
      modules:[{id:'steps',source:patch}]},'2d',current)
    expect(next.scripts.at(-1)?.source).toBe(first+'\n// editor note\n'+patch[1])
    expect(current.scripts.at(-1)?.source).toContain(last)
    expect(()=>patchModule('steps',patch.join('\n'))).toThrow(/existing/)
    expect(()=>patchModule('steps',patch.join('\n').replace('(n)','(n,v)'),current.scripts.at(-1))).toThrow(/argument/)
  })
  it('keeps helper signatures available when context excludes an oversized file',()=>{
    const p={...orbit,scripts:[...orbit.scripts,{id:'steps',source:'function movePilot(n){return n+1}\n//'+'a'.repeat(20000)}]}
    const result=focusedProgram(p,'movePilot',6000)
    expect(result.omittedFiles).toContain('steps')
    expect(result.interfaces).toEqual([{id:'steps',provides:['movePilot(n)'],needs:[],hooks:[]}])
  })
})
