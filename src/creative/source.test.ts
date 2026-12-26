import {describe,expect,it} from 'vitest'
import {mazeAdventure} from '../game3d/adventure'
import type {Project} from '../projects'
import {proposal,turnBody} from '../studioChat'
import {creativeWorld,fromBunker,projectFiles} from './project'
import {changeFile,importProject,projectFormat,sourceLimit} from './source'
import {orbit,rally} from './free/examples'

const maze=mazeAdventure()
const imported=fromBunker(maze)
const draft:Project={id:'thread',version:7,title:maze.title,description:maze.description,config:maze,prompt:'Idea',updated:1,plays:0,live:null}
const files=projectFiles(imported)
const script=files.find(file=>file.path.endsWith('.jot'))!
const scene=files.find(file=>file.path.startsWith('scenes/'))!

describe('Creative files in Studio',()=>{
  it.each([orbit,rally])('round-trips $format files and locks the format and script list',project=>{
    const copy=importProject(JSON.stringify(project))
    expect(copy).toEqual(project)
    expect(projectFormat(copy)).toBe(project.format!.toUpperCase())
    const files=projectFiles(copy)
    const draw=files.find(file=>file.path==='scripts/draw.js')!
    const source=draw.content+'\n'
    const edited=changeFile(copy,draw.path,source)
    expect(edited.scripts.find(file=>file.id==='draw')?.source).toBe(source)
    expect(copy).toEqual(project)
    expect(()=>changeFile(copy,draw.path,'window.location.reload()')).toThrow()
    expect(()=>changeFile(copy,'scripts/draw.jot',source)).toThrow()
    const manifest=JSON.parse(files[0].content)
    expect(manifest.format).toBe(project.format)
    expect(changeFile(copy,'game.json',JSON.stringify({...manifest,title:'New game'})).title).toBe('New game')
    expect(()=>changeFile(copy,'game.json',JSON.stringify({...manifest,format:undefined}))).toThrow('title and objective')
    expect(()=>changeFile(copy,'game.json',JSON.stringify({...manifest,scripts:['init']}))).toThrow('title and objective')
  })
  it('imports a complete playable project without carrying over account or conversation data',()=>{
    const result=importProject(JSON.stringify(imported))
    expect(result).toEqual(imported)
    expect(()=>importProject(JSON.stringify({...imported,prompt:'Private idea'}))).toThrow()
    expect(()=>importProject(' '.repeat(sourceLimit+1))).toThrow()
    expect(()=>importProject('a')).toThrow('Invalid JSON')
  })
  it('updates script, scene, design and manifest without mutating the original',()=>{
    const source=script.content+'\non start -> message Welcome'
    const first=changeFile(imported,script.path,source)
    expect(first.scripts[0].source).toBe(source)
    expect(imported.scripts[0].source).toBe(script.content)
    const next=changeFile(first,scene.path,JSON.stringify({...JSON.parse(scene.content),texture:'wood'}))
    expect(next.scenes[0].texture).toBe('wood')
    expect(next.scripts).toEqual(first.scripts)
    const notes=changeFile(next,'design.md','Keep the red door.')
    expect(notes.memory).toBe('Keep the red door.')
    const manifest=JSON.parse(projectFiles(notes)[0].content)
    const final=changeFile(notes,'game.json',JSON.stringify({...manifest,title:'The red door'}))
    expect(final.title).toBe('The red door')
    expect(final.memory).toBe(notes.memory)
  })
  it('rejects edits that break a different file or execute arbitrary code',()=>{
    expect(()=>changeFile(imported,script.path,'on start -> eval foo')).toThrow()
    expect(()=>changeFile(imported,scene.path,JSON.stringify({...JSON.parse(scene.content),entities:[]}))).toThrow()
    expect(()=>changeFile(imported,scene.path,'{}')).toThrow('scene ID')
    expect(()=>changeFile(imported,'game.json','{}')).toThrow('title and objective')
    expect(()=>changeFile(imported,'../design.md','x')).toThrow()
    expect(()=>changeFile(imported,'design.md','<script>')).toThrow()
  })
})

describe('Creative generation from chat',()=>{
  it('asks for a non-building plan separately from a versioned conversion',()=>{
    expect(turnBody('new',0,'plan','Indoor station',undefined,'creative')).toEqual({
      prompt:'Indoor station',dimension:'creative',chat:{thread:'new',after:0,action:'plan'},
    })
    expect(turnBody('thread',2,'build','Apply',draft,'creative')).toEqual({
      prompt:'Apply',dimension:'creative',format:'fps',projectId:'thread',version:7,chat:{thread:'thread',after:2,action:'build'},
    })
    expect(turnBody('thread',2,'build','Patrol',draft).dimension).toBeUndefined()
    expect(()=>turnBody('thread',2,'plan','Plan',draft)).toThrow()
  })
  it('sends a format only for Creative and preserves the project format during edits',()=>{
    expect(turnBody('new',0,'build','A puzzle',undefined,'creative')).not.toHaveProperty('format')
    expect(turnBody('new',0,'discuss','A puzzle',undefined,'2d','3d')).not.toHaveProperty('format')
    for(const format of ['2d','3d','fps'] as const){
      for(const action of ['discuss','plan','build'] as const){
        expect(turnBody('new',0,action,'A puzzle',undefined,'creative',format)).toMatchObject({dimension:'creative',format})
      }
    }
    for(const p of [orbit,rally,imported]){
      const body=turnBody('thread',2,'build','Apply',{...draft,config:creativeWorld(p)},'auto','3d')
      expect(body).toMatchObject({dimension:'creative',format:p.format??'fps',version:7})
    }
  })
  it('preserves a custom title through conversion and rejects stale proposals',()=>{
    const config=creativeWorld(imported)
    const proposalData=proposal({config,version:7},'Apply',{...draft,title:'My title'})
    expect(proposalData.title).toBe('My title')
    expect(proposalData.prompt).toBe(draft.prompt)
    expect(turnBody('thread',4,'discuss','How?',{...draft,...proposalData}).dimension).toBe('creative')
    expect(()=>proposal({config,version:6},'Apply',draft)).toThrow('Reload Studio')
  })
})
