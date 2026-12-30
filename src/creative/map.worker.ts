import {tryMaps} from './mapCheck'
import type {CreativeProject} from './types'

self.onmessage=({data}:MessageEvent<{project:CreativeProject;base:string;first:CreativeProject}>)=>{
  try{self.postMessage(tryMaps(data.project,data.base,data.first))}catch{self.postMessage(null)}
}
