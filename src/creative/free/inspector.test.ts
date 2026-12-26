import {describe,expect,it} from 'vitest'
import {createFree} from './game'
import {orbit,rally} from './examples'
import {initialProp,layoutId,readLayout,withLayout} from './layout'
import {inspectProject,patchInspector} from './inspector'
import type {CreativeProject} from '../types'

function edit(p:CreativeProject,changes:Record<string,string>){
  const fields=inspectProject(p)
  return patchInspector(p,new Map(Object.entries(changes).map(([name,value])=>{
    const f=fields.find(f=>f.section+' / '+f.label===name)
    if(!f)throw Error('Missing setting '+name)
    return [f.id,value]
  })))
}
function extend(source:string){
  return {...orbit,scripts:[{id:'init',source:source+'\n'+orbit.scripts[0].source},...orbit.scripts.slice(1)]}
}

describe('Creative game inspector',()=>{
  it('edits old 2D and 3D games without changing the original project or unrelated scripts',()=>{
    const p=edit(orbit,{'Starting values / X':'352','Appearance / Ship · Color':'#ff433c'})
    expect(orbit.scripts[0].source).toMatch(/^s.x=480/)
    expect(p.scripts[1]).toBe(orbit.scripts[1])
    expect(createFree(p).frame().commands.find(c=>c.args[0]==='ship')?.args).toEqual(['ship',352,452,72,'#ff433c'])
    const q=edit(rally,{'Starting values / Clock':'125','Appearance / Sky Color':'#000'})
    expect(q.scripts[0].source).toContain('s.clock=125;')
    expect(createFree(q).frame().commands[0].args[0]).toBe('#000')
  })
  it('edits literal records and arrays, supports negative values, and leaves formulas, comments and loops alone',()=>{
    const p=extend("// s.ignore=8;\ns.hero={pos:[-3.5,2],visible:true,derived:6*4,name:'Mai'}; s.crate=body(10,10,16,8);")
    const fields=inspectProject(p)
    expect(fields.some(f=>/Ignore|Derived|^K$/.test(f.label))).toBe(false)
    const injected='"; s.hits=99; //'
    const next=edit(p,{'Starting values / Hero · Pos · 1':'1.5','Starting values / Hero · Visible':'false',
      'Starting values / Hero · Name':injected,'Starting values / Crate · Width':'25'})
    expect(next.scripts[0].source).toContain('// s.ignore=8;\ns.hero={pos:[1.5,2],visible:false,derived:6*4,name:'+JSON.stringify(injected)+'}; s.crate=body(10,10,25,8);')
    expect(inspectProject(next).find(f=>f.label==='Hero · Name')?.value).toBe(injected)
  })
  it('supports entity components and helper functions, excluding entity and component identifiers',()=>{
    const p=extend("ecsSpawn('pilot',{health:{hp:5,max:6},motion:{speed:20}}); ecsAttach('pilot','inventory',{coin:1});")
    p.scripts.push({id:'tuning',source:'function config(){const dashSpeed=20; return dashSpeed;}'})
    const next=edit(p,{'Pilot · Motion / Speed':'80','Pilot · Inventory / Coin':'21','Tuning · Config / Dash Speed':'10'})
    expect(next.scripts[0].source).toContain("motion:{speed:80}}); ecsAttach('pilot','inventory',{coin:21});")
    expect(next.scripts.at(-1)?.source).toContain('dashSpeed=10;')
    expect(()=>edit(p,{'Pilot · Health / Hp':'7'})).toThrow(/health/)
    expect(()=>edit(p,{'Pilot · Inventory / Coin':'1.5'})).toThrow(/whole/)
  })
  it('rejects invalid edits before they reach preview or apply',()=>{
    const p=extend('s.flag=true; s.crate=body(10,10,16,8);')
    for(const value of ['','1e500','34;win()','Infinity','0x10'])expect(()=>edit(p,{'Starting values / X':value})).toThrow(/number/)
    expect(()=>edit(p,{'Starting values / Flag':'0'})).toThrow(/on or off/)
    expect(()=>edit(p,{'Appearance / Ship · Color':'#12'})).toThrow(/color/)
    expect(()=>edit(p,{'Starting values / Crate · Height':'0'})).toThrow(/positive/)
    expect(()=>patchInspector(p,new Map([['init:0','42']]))).toThrow(/Settings changed/)
  })
  it('supports dynamic entity templates and keeps conditional spawns valid before a player joins',()=>{
    const p=extend("s.wave=1; s.tint='#ffb77f19'; if(i.paired)ecsSpawn('ally',{health:{hp:3,max:3}});")
    p.scripts.push({id:'drones',source:"function launchDrone(){ecsSpawn('bot'+s.wave,{health:{hp:1,max:1}});}"})
    const fields=inspectProject(p)
    expect(fields.some(f=>f.section.includes('Launch Drone template')&&f.attribute==='hp')).toBe(true)
    expect(fields.some(f=>f.kind==='color'&&f.value==='#ffb77f19')).toBe(true)
    expect(()=>edit(p,{'Ally · Health / Max':'2'})).toThrow(/health/)
    expect(edit(p,{'Ally · Health / Max':'2','Ally · Health / Hp':'1'}).scripts[0].source).toContain('hp:1,max:2')
  })
  it('leaves generated placement files byte-for-byte intact',()=>{
    const p=withLayout(rally,[initialProp('3d')])
    expect(inspectProject(p).some(f=>f.script===layoutId)).toBe(false)
    expect(readLayout(edit(p,{'Starting values / Clock':'56'}))).toEqual([initialProp('3d')])
  })
})
