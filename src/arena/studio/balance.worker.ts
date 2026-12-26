import {createPairedArena,stepArena,validArena,HZ,type ArenaSpec} from '..'
import {draftSeed,report,type Result,type Appearance} from './balanceReport'
self.onmessage=({data}:{data:{spec:ArenaSpec;rounds:number}})=>{
  const {spec,rounds}=data
  if(!validArena(spec)||![1,10,100].includes(rounds))throw Error('Invalid match settings')
  const games:Result[]=[]
  for(let n=0;n<rounds;n++){
    const state=createPairedArena(spec,draftSeed(Math.floor(n/2)),n%2===1)
    while(state.winner===null)stepArena(state)
    const heroes:Appearance[]=[]
    for(const h of state.units)if(h.kind==='hero'&&h.team!==2){
      heroes.push({hero:h.hero,team:h.team,kills:h.kills,deaths:h.deaths})
    }
    games.push({winner:state.winner,seconds:state.tick/HZ,atLimit:state.tick>=spec.minutes*60*HZ,heroes})
    self.postMessage(report(games,rounds))
  }
}
