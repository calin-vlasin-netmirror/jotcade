import {test,expect} from 'vitest'
import {applyProgram} from '../creativeProgram'
import {readComposition} from '../creativeComposition'
import {editWorkspace,workspaceFiles} from './workspace'
import {runInteractions} from '../creativeInteractions'

const project=applyProgram({
  result:'project',format:'2d',title:'Testing',objective:'Cross the road',memory:'',
  init:['s.x=1;'],update:[],draw:["circle(s.x,285,80,'#ffcc00');"],modules:[],
  composition:{systems:[{id:'skate',label:'Travel',dependsOn:[],update:['if(i.right)s.x+=1;if(s.x>40)win();']}],
    tests:[{actions:['right 5'],field:'s.x',op:'eq',value:11}],remove:[]},
},'2d')
const change={id:'skate',before:'s.x+=1;',after:'s.x+=glide();'}
test('the developer patches systems, artwork and a new helper as one recompilable project',()=>{
  const tests=readComposition(project)!.tests
  expect(workspaceFiles(project)?.files.find(f=>f.id==='update')?.source).toBe('')
  const patch=editWorkspace(project,[change,{id:'travel',before:'',after:'function glide(){return 2;}'},
    {id:'draw',before:'#ffcc00',after:'#55ccff'}])
  const updated=applyProgram(patch!,'2d')
  expect(readComposition(updated)!.tests).toEqual(tests)
  expect(runInteractions(project,tests)[0].passed).toBe(false)
  expect(runInteractions(updated,tests)[0].passed).toBe(true)
  expect(updated.scripts[2].source).toContain('#55ccff')
  expect(updated.scripts[0]).toEqual(project.scripts[0])
})
test('bad file selectors, stale text, editing checks and invalid programs never change the private game',()=>{
  const saved=structuredClone(project)
  for(const edit of [
    {id:'../draw',before:'',after:'x'},{id:'constructor',before:'',after:'x'},
    {id:'update',before:'right 5',after:'wait'},{id:'draw',before:'f',after:'x'},
    {id:'init',before:'s.x=1;',after:''},{id:'skate',before:'missing',after:'s.x=10;'},
  ])expect(editWorkspace(project,[change,edit])).toBeUndefined()
  const broken=editWorkspace(project,[{...change,after:'while(true){}'}])
  expect(()=>applyProgram(broken!,'2d')).toThrow()
  expect(project).toEqual(saved)
})
