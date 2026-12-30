import {validArena,type ArenaSpec} from '..'
import {draftSeed,report,type Result} from './balanceReport'
import {playDraft} from './draft'
self.onmessage=({data}:{data:{spec:ArenaSpec;rounds:number}})=>{
  const {spec,rounds}=data
  if(!validArena(spec)||![1,10,100].includes(rounds))throw Error('Invalid match settings')
  const games:Result[]=[]
  for(let n=0;n<rounds;n++){
    games.push(playDraft(spec,draftSeed(Math.floor(n/2)),n%2===1))
    self.postMessage(report(games,rounds))
  }
}
