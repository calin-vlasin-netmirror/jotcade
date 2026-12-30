import {validArena,type ArenaSpec} from '..'
import {playDraft} from './draft'

self.onmessage=({data:{spec,seed}}:MessageEvent<{spec:ArenaSpec;seed:number}>)=>{
  try{self.postMessage(validArena(spec)?[playDraft(spec,seed,false),playDraft(spec,seed,true)]:null)}catch{self.postMessage(null)}
}
