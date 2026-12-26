import {describe,expect,it} from 'vitest'
import {proposal,resumeOffer,restoredBuild,type History} from './studioChat'
import type {Project} from './projects'
import {creativeWorld} from './creative/project'
import {orbit} from './creative/free/examples'
import {spaceSample} from './game2d/samples'

const thread='8bd821c1-a65e-49b0-96bd-78ead24d8fee'
const other='83777192-ca98-4994-b0e7-526c095ee147'
const config=creativeWorld(orbit)
const history:History={
  cursor:206,
  messages:[{role:'user',action:'build',text:'Fly in orbit'},{role:'assistant',action:'build',text:'Game ready'}],
  recovery:{position:206,config,expires:105},
}
describe('Recovering an already generated preview',()=>{
  it('uses the full server cursor and validates the game all over again on restore',()=>{
    expect(restoredBuild(history,thread,206,undefined,100)).toMatchObject({draft:{config,prompt:'Fly in orbit'},intent:'Fly in orbit'})
    expect(()=>restoredBuild({...history,recovery:{...history.recovery!,config:{}}},thread,206,undefined,100)).toThrow(/checks/)
    expect(()=>restoredBuild(history,thread,208,undefined,100)).toThrow(/no longer/)
    expect(resumeOffer(history,thread,undefined,105)).toBeUndefined()
    expect(resumeOffer({...history,cursor:208},thread,undefined,101)).toBeUndefined()
    expect(resumeOffer({...history,messages:[{role:'assistant',action:'build',text:'Ready'}]},thread,undefined,101)).toBeUndefined()
    expect(resumeOffer({...history,messages:history.messages.map(m=>({...m,action:'plan'}))},thread,undefined,101)).toBeUndefined()
  })
  it('requires both the messages and backup to match the current saved version',()=>{
    const game={title:'My orbit',description:'Edited',config,version:4,prompt:'Orbit'} as Project
    const edited:History={...history,recovery:{...history.recovery!,version:4},messages:history.messages.map(m=>({...m,version:4}))}
    expect(restoredBuild(edited,thread,206,game,101).draft.title).toBe('My orbit')
    expect(resumeOffer(edited,thread,{...game,version:5},101)).toBeUndefined()
    expect(resumeOffer(edited,thread,undefined,101)).toBeUndefined()
    expect(resumeOffer({...edited,messages:history.messages},thread,game,101)).toBeUndefined()
    expect(resumeOffer({...edited,recovery:history.recovery},thread,game,101)).toBeUndefined()
  })
  it('keeps the original idea for a build from a plan',()=>{
    const plan:History={...history,messages:[
      {role:'user',action:'plan',text:'Shoot the comets'},{role:'assistant',action:'plan',text:'A plan'},
      {...history.messages[0],text:'Build the game we just planned.'},history.messages[1],
    ]}
    expect(restoredBuild(plan,thread,206,undefined,103).draft.prompt).toBe('Shoot the comets')
  })
  it('uses the resulting engine’s prompt budget when restoring or saving a long idea after switching format',()=>{
    const idea='a'.repeat(499)+'🚀'+'b'.repeat(1899)
    const messages:History['messages']=[
      {role:'user',action:'discuss',text:idea},{role:'assistant',action:'discuss',text:'A Creative idea'},
      {role:'user',action:'discuss',text:'Try standard 2D instead.'},{role:'assistant',action:'discuss',text:'Ready'},
      {...history.messages[0],text:'Build the game we just planned.'},history.messages[1],
    ]
    const plan={...history,messages,recovery:{...history.recovery!,config:spaceSample}}
    const restored=restoredBuild(plan,thread,206,undefined,103)
    expect(restored.draft.prompt).toBe('a'.repeat(499))
    expect(restored.intent).toBe('Try standard 2D instead.')
    expect(proposal({config:spaceSample},idea).prompt).toBe(restored.draft.prompt)
    expect(proposal({config:spaceSample},'a'.repeat(501)).prompt).toHaveLength(500)
    expect(restoredBuild({...history,messages},thread,206,undefined,103).draft.prompt).toBe(idea)
    expect(proposal({config},idea+'extra').prompt).toBe(idea)
    expect(messages[0].text).toBe(idea)
  })
  it('only suggests opening a different valid thread on an empty new chat',()=>{
    const empty:History={messages:[],resumeThread:other}
    expect(resumeOffer(empty,thread)).toEqual({thread:other})
    for(const id of [thread,'https://example.test/',other+'?x=1',''])expect(resumeOffer({...empty,resumeThread:id},thread)).toBeUndefined()
    expect(resumeOffer(empty,thread,{version:1} as Project)).toBeUndefined()
    expect(resumeOffer({...empty,messages:history.messages},thread)).toBeUndefined()
  })
})
