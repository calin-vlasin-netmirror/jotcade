import {describe,expect,test} from 'vitest'
import {allBaseGames} from '../../server/staging/baseGames.fixture'
import {initialProp,readLayout,withLayout,type Placement} from '../creative/free/layout'
import {applyDials,readDials,type Dial} from '../creative/free/tuning'
import {artStyles,projectDirection,setDirection} from '../graphicsDirector'
import {checkProject} from '../creative/project'
import type {CreativeProject} from '../creative/types'
import {sealed} from './common'
import {mapTable} from './desk'

// Games must stay adjustable after the bases have changed.
const games=allBaseGames().map(([name,text]):[string,CreativeProject]=>[name,JSON.parse(text)])
const edited=(project:CreativeProject,id:string,extra:string):CreativeProject=>({...project,scripts:project.scripts.map(file=>file.id===id?{...file,source:file.source+extra}:file)})
const bare=(project:CreativeProject):CreativeProject=>({...project,scripts:project.scripts.map(file=>({...file,source:file.source.replace(/^(\/\/ @jotcade-base \{)"seal":"\w+",/,'$1')}))})
/** A file that only the base writes. */
const inner=(project:CreativeProject)=>project.scripts.at(-1)!.id
const wanted=(dial:Dial)=>new Map([[dial.key,dial.value<dial.max?dial.value+1:dial.value-1]])
const based=(project:CreativeProject)=>readDials(project).some(dial=>!('inferred' in dial))

describe.each(games.filter((_,k)=>k%3===0))('%s',(_name,project)=>{
  test('a game of an earlier version of its base can still be changed',()=>{
    const old=sealed(bare(edited(project,inner(project),'\n// As an earlier version wrote it.'))),[dial]=readDials(old)
    expect(readDials(old)).toEqual(readDials(project))
    expect(!!mapTable(old)).toBe(!!mapTable(project))
    const next=applyDials(old,wanted(dial))
    expect(next.scripts).toEqual(applyDials(project,wanted(dial)).scripts)
    expect(readDials(next)[0].value).toBe(wanted(dial).get(dial.key))
  })
  test('a game from before the seal is known by its files',()=>{
    expect(readDials(bare(project))).toEqual(readDials(project))
    expect(applyDials(bare(project),wanted(readDials(project)[0])).scripts[0].source).toMatch(/^\/\/ @jotcade-base \{"seal":"A\w+",/)
  })
  test('files that somebody edited are never written over',()=>{
    const [dial]=readDials(project)
    for(const id of [inner(project),'init','update'])expect(based(edited(project,id,'\ns.mine=1;'))&&readDials(edited(project,id,'\ns.mine=1;'))[0]?.key===dial.key).toBe(false)
    // The own mechanic is for editing, and it stays.
    const own=edited(project,'twist','\n// Mine.')
    expect(applyDials(own,wanted(dial)).scripts.find(file=>file.id==='twist')!.source).toMatch(/\/\/ Mine\.$/)
  })
  test('things placed in the scene, the light and the colours stay',()=>{
    const prop=initialProp(project.format!),look=setDirection(withLayout(project,[prop]),{...artStyles[1]})
    const next=applyDials(look,wanted(readDials(look)[0]))
    expect(readDials(look)).toEqual(readDials(project))
    expect([readLayout(withLayout(project,[prop])),checkProject(next),projectDirection(next)?.id]).toEqual([[prop],[],artStyles[1].id])
    expect(next.scripts.at(-1)).toEqual(look.scripts.at(-1))
    expect(readDials(applyDials(next,new Map([[readDials(next)[0].key,readDials(look)[0].value]])))).toEqual(readDials(look))
    expect(applyDials(next,new Map([[readDials(next)[0].key,readDials(look)[0].value]])).scripts).toEqual(look.scripts)
  })
})
test('things that react to the player stay too',()=>{
  const project=games.find(([name])=>name==='platform 0 2d')![1],item:Placement={...initialProp('2d'),x:560,y:452,action:{kind:'pickup',radius:19,points:75}}
  const placed=withLayout(project,[item],{mode:'contact',x:'s.p.x',depth:'s.p.y',hud:'top'}),next=applyDials(placed,wanted(readDials(placed)[0]))
  expect([mapTable(placed)?.base,checkProject(next),readLayout(next)]).toEqual(['platform',[],[item]])
  expect(applyDials(next,new Map([[readDials(next)[0].key,readDials(placed)[0].value]])).scripts).toEqual(placed.scripts)
})
