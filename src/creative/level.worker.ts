import {idleWins,playAs} from '../bases/testers'
import type {Tester} from '../bases/level'
import type {CreativeProject} from './types'

self.onmessage=({data}:MessageEvent<{project:CreativeProject;base:string;tester?:Tester}>)=>{
  const {project,base,tester}=data
  try{self.postMessage(tester?playAs(project,base,tester):idleWins(project,base))}catch{self.postMessage(null)}
}
