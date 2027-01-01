import {it,expect} from 'vitest'
import {arenaCommand,workspaceCommand} from './studioTools'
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
it('opens the tools of a lane battle from a whole command, and leaves requests to the chat',()=>{
  for(const input of ['Paint my heroes','/paint heroes','Make painted heroes','hero art','Pictează eroii','Pictează-mi eroii.','vreau eroi pictați','fă-mi eroii pictați',
    'Make the heroes like in Frostveil','Paint my heroes like Frostveil','Vreau eroi ca în Frostveil','fă eroii ca în Frostveill','Eroi ca cei din Frost Veil.','vreau să pictez eroii'])
    expect([arenaCommand(input,true),arenaCommand(input)],input).toEqual(['heroes',undefined])
  expect(['Balance','Echilibrează jocul','3D models'].map(input=>arenaCommand(input))).toEqual(['balance','balance','figures'])
  for(const input of ['Paint the river','Make the heroes stronger','Paint my heroes red and add a boss','Make a map like in Frostveil','Fă harta ca în Frostveil','Make the heroes faster like in Frostveil','Edit map','Audio','Pictează harta'])
    expect(arenaCommand(input,true),input).toBeUndefined()
})
