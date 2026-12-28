import {createFree,packFree} from '../../src/creative/free/game'
import {sourceSize} from '../../src/creative/free/modules'
import {inputs} from '../../src/creative/interactions'
import {HZ} from '../../src/creative/tape'
import type {CreativeProject} from '../../src/creative/types'

// Candidate input discovery only. The regular victory and mechanic proofs
// replay the chosen route from spawn and independently test counterexamples.
export function pursuitRoute(game:CreativeProject):string|undefined{
  if(!game.format||game.studio)return
  const compile=sourceSize(game.scripts)
  const idle=packFree(0)
  const moves=[['a',packFree(16)],['left+a',packFree(17)],['right+a',packFree(18)]] as const
  let work=0,ticks=0
  try{
    // A segment starts with a boost and optional lane change, then releases
    // the buttons. Backtracking handles obstacles straddling two segments.
    for(const interval of [HZ,24,36]){
      let branches=0
      work+=compile
      const search=(sim:ReturnType<typeof createFree>,prefix:string,depth:number):string|undefined=>{
        if(depth===16||branches>=32||work>2_000_000||ticks>=2100)return
        const before=sim.snapshot()
        for(const [action,bits] of moves){
          if(++branches>32)return
          const route=prefix+action+';wait '+(interval-1)
          if(route.length>200)continue
          // Reuse the live simulation on the first branch. Only restore a
          // snapshot to explore another input at exactly the same tick.
          if(action!=='a'){
            work+=compile
            if(work>2_000_000||ticks>=2100)return
            sim=createFree(game,'',before)
          }
          for(let i=0;i<interval&&sim.state.status==='running';i++){
            work+=sim.step(i?idle:bits)
            if(++ticks>2100||work>2_000_000)return
          }
          if(sim.state.status==='won'&&inputs(route))return route
          if(sim.state.status==='running'){
            const found=search(sim,route+';',depth+1)
            if(found)return found
          }
        }
      }
      const route=search(createFree(game),'',0)
      if(route)return route
      if(work>2_000_000||ticks>=2100)return
    }
  }catch{ /* Invalid program or snapshot. Never infer a win. */ }
}
