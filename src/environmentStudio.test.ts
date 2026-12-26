import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import {describe,expect,it} from 'vitest'
import {EnvironmentStudio} from './EnvironmentStudio'
import {mazeAdventure,moonlitAdventure} from './game3d/adventure'
import {blackout} from './creative/blackout'
import {orbit,rally} from './creative/free/examples'
import {creativeWorld} from './creative/project'
import {gameChanges} from './game2d/WorldSettings'
import {isWorldSpec} from './game2d/rules'
import type {SpatialEnvironment} from './game3d/spatialEnvironment'
import type {StageEnvironment} from './game3d/environment'
import {environmentChanges,environmentIdea,environmentPrefix,environmentScopes,resetEnvironment,spatialScopes,spatialChanges,previewMap} from './game3d/environmentUi'

const stages=moonlitAdventure().stages!
const neon:SpatialEnvironment={
  theme:'neon',material:'metal',lighting:'moonlight',vegetation:'none',density:0,weather:'sparks',
  intensity:2,decor:['pipes','cables','panels','vents'],mist:1,accent:'#2277FF',
}
const changed=creativeWorld({...blackout,environments:[{id:blackout.scenes[1].id,environment:neon}]})
const scopes=environmentScopes(stages)
const forest:StageEnvironment={
  biome:'forest',lighting:'moonlight',vegetation:'oaks',density:3,decor:['waterfall','fireflies'],
  mist:1,weather:'rain',intensity:1,landmark:'castle',surface:'grass',accent:'#00FFCC',
}
const world2=stages.map(stage=>stage.world===2 ? {...stage,environment:forest} : stage)
const render=(prompt:string,selected=0)=>renderToStaticMarkup(createElement(EnvironmentStudio,{
  stages:world2,selected,gameTitle:'Giovanni',prompt,generate:()=>{},onClose:()=>{},
}))

describe('Environment Studio',()=>{
  it('uses a single scope in Maze and Creative 3D, leaves 2D and the existing adventure selector alone',()=>{
    expect(spatialScopes(mazeAdventure()).map(o=>o.scope)).toEqual(['Maze'])
    expect(spatialScopes(creativeWorld(rally)).map(o=>o.scope)).toEqual(['3D world'])
    expect(spatialScopes(creativeWorld(orbit))).toEqual([])
    expect(spatialScopes(moonlitAdventure())).toEqual([])
    for(const [spec,scope,example] of [[mazeAdventure(),'Maze','Neon vault'],[creativeWorld(rally),'3D world','Orbital city']] as const){
      const html=renderToStaticMarkup(createElement(EnvironmentStudio,{
        spatial:spatialScopes(spec),selected:0,gameTitle:spec.title,prompt:'',generate:()=>{},onClose:()=>{},
      }))
      expect(html).toContain('value="'+scope+'" selected')
      expect(html).toContain(example)
      expect(html).not.toContain('stage')
    }
  })
  it('uses the saved map order for the target and restores selections in English and Romanian',()=>{
    const maps=spatialScopes(changed)
    expect(maps.map(s=>s.scope)).toEqual(['All maps','Map 1','Map 2'])
    expect(maps[2].label).toContain(blackout.scenes[1].name)
    expect(environmentIdea('Vreau iederă pe harta 2',maps,0).scope).toBe('Map 2')
    expect(environmentIdea('Add rain to all maps',maps,1).scope).toBe('All maps')
    expect(environmentIdea('Environment [All maps]: Rain',maps,1)).toEqual({scope:'All maps',text:'Rain'})
    expect(environmentIdea('More ice',maps,1).scope).toBe('Map 2')
    const html=renderToStaticMarkup(createElement(EnvironmentStudio,{
      spatial:maps,selected:1,gameTitle:changed.title,prompt:'',generate:()=>{},onClose:()=>{},
    }))
    expect(html).toContain('value="Map 2" selected')
    expect(html).toContain('Reset to default')
    expect(html).toContain('moderate sparks')
    expect(html).toContain('pipes, cables')
  })
  it('labels changes and resets in the saved draft history for all three engines',()=>{
    const before=creativeWorld(blackout)
    const diff=spatialChanges(before,changed)
    expect(diff).toHaveLength(1)
    expect(diff[0]).toMatchObject({first:1,label:expect.stringContaining('Map 2'),to:expect.stringContaining('Neon')})
    expect(gameChanges(changed,before)[0][2]).toBe('Game default')
    expect(gameChanges(mazeAdventure(),{...mazeAdventure(),atmosphere:neon})[0]).toEqual([
      'Maze environment','Game default',expect.stringContaining('Neon'),
    ])
    const world=creativeWorld({...rally,environments:[{id:'world',environment:neon}]})
    expect(gameChanges(creativeWorld(rally),world)[0][0]).toBe('3D world environment')
    expect(spatialChanges(changed,changed)).toEqual([])
  })
  it('previews edited maps without modifying order, scripts or draft data',()=>{
    const snapshot=JSON.stringify(changed)
    const sample=previewMap(changed,1)
    expect(isWorldSpec(sample)).toBe(true)
    expect(sample.creative?.scenes[0].id).toBe(blackout.scenes[1].id)
    expect(sample.creative?.scripts).toBe(changed.creative?.scripts)
    expect(sample.creative?.environments).toBe(changed.creative?.environments)
    expect(previewMap(changed,0)).toBe(changed)
    expect(previewMap(changed,7)).toBe(changed)
    expect(JSON.stringify(changed)).toBe(snapshot)
  })
  it('offers the actual stages, worlds and full campaign',()=>{
    expect(scopes).toHaveLength(19)
    expect(scopes[0]).toMatchObject({scope:'All stages',stages})
    expect(scopes[2]).toMatchObject({scope:'World 2',stages:stages.slice(5,10)})
    expect(scopes.at(-1)).toMatchObject({scope:'Stage 15',stages:[stages[14]]})
    expect(environmentScopes(stages.slice(0,7))[2].stages).toHaveLength(2)
  })
  it('uses the selected preview stage for a freeform idea and preserves explicit scopes on retry',()=>{
    expect(environmentIdea('Create a meadow',scopes,8).scope).toBe('Stage 9')
    expect(environmentIdea('Zăpadă în lumea 3',scopes,2).scope).toBe('World 3')
    expect(environmentIdea('Fă nivelul 2 mai luminos',scopes,2).scope).toBe('Stage 2')
    expect(environmentIdea('Rain in all levels',scopes,1).scope).toBe('All stages')
    expect(environmentIdea('Fă nivelul 19 mai luminos',scopes,2).scope).toBe('Stage 3')
    expect(environmentIdea(environmentPrefix('Stage 3')+'Snow',scopes,11)).toEqual({scope:'Stage 3',text:'Snow'})
    expect(environmentPrefix('World 2')+resetEnvironment).toBe('Environment [World 2]: Reset environment to default.')
  })
  it('groups identical adjacent changes, separates exceptions and handles resets',()=>{
    expect(environmentChanges(stages,world2)).toEqual([expect.objectContaining({
      first:5,last:9,label:'Stages 6–10 environment',from:'Game default',to:expect.stringContaining('light rain'),
    })])
    const changed=world2.with(7,{...world2[7],environment:{...forest,lighting:'dawn'}})
    expect(environmentChanges(stages,changed).map(row=>row.label)).toEqual([
      'Stages 6–7 environment','Stage 8 environment','Stages 9–10 environment',
    ])
    expect(environmentChanges(changed,world2)[0].from).toContain('dawn')
    expect(environmentChanges(world2,stages)[0].to).toBe('Game default')
    expect(environmentChanges(stages,stages)).toEqual([])
  })
  it('shows existing scenery, a reset action for custom targets and the scope-adjusted character budget',()=>{
    const view=render('Another look',5)
    expect(view).toContain('value="Stage 6" selected')
    expect(view).toContain('waterfall, fireflies')
    expect(view).toContain('Reset to default')
    expect(view).toContain('Resetting is free')
    expect(render('Snow',1)).not.toContain('Reset to default')
    expect(render('z'.repeat(490))).toContain('Shorten your description')
    expect(render('')).toContain('data-testid="environment-generate" disabled')
  })
  it('retains the free reset when generation is unavailable',()=>{
    const html=renderToStaticMarkup(createElement(EnvironmentStudio,{
      stages:world2,selected:5,gameTitle:'Giovanni',prompt:'Make it snow',unavailable:'No credits',generate:()=>{},onClose:()=>{},
    }))
    expect(html).toContain('No credits')
    expect(html).toContain('data-testid="environment-generate" disabled')
    expect(html).toContain('data-testid="environment-reset"')
    expect(html).not.toContain('data-testid="environment-reset" disabled')
  })
})
