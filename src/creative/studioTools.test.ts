import {it,expect} from 'vitest'
import {workspaceCommand} from './studioTools'
it('only dispatches explicit local tools in Romanian and English',()=>{
  expect(workspaceCommand('Deschide editorul vizual.')).toBe('canvas')
  expect(workspaceCommand('/audio')).toBe('audio')
  expect(workspaceCommand('Verifică FPS')).toBe('checkup')
  expect(workspaceCommand('Insights',true)).toBe('improve')
  // Games with maps have their own editor for them.
  for(const input of ['Edit map','Edit the maps','Editează harta','Editorul de hartă'])expect([workspaceCommand(input,false,true),workspaceCommand(input)==='map'],input).toEqual(['map',false])
  for(const input of ['Balance','/balance','Balance the game','Echilibrează jocul'])expect([workspaceCommand(input,false,true,true),workspaceCommand(input)],input).toEqual(['balance',undefined])
  for(const input of ['Improve','Audio?','Editează harta și pune un pod','Add a new audio effect','test FPS shooter'])expect(workspaceCommand(input)).toBeUndefined()
})
