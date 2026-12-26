import {it,expect} from 'vitest'
import {workspaceCommand} from './studioTools'
it('only dispatches explicit local tools in Romanian and English',()=>{
  expect(workspaceCommand('Deschide editorul vizual.')).toBe('canvas')
  expect(workspaceCommand('/audio')).toBe('audio')
  expect(workspaceCommand('Verifică FPS')).toBe('checkup')
  expect(workspaceCommand('Insights',true)).toBe('improve')
  for(const input of ['Improve','Audio?','Editează harta și pune un pod','Add a new audio effect','test FPS shooter'])expect(workspaceCommand(input)).toBeUndefined()
})
