import type {Outcome,Play} from '../bases/level'
import {pool} from './pool'

/** Test players of a base. `played` hears about every game that is over. */
export function robots(base:string,played:()=>void):Play&{stop:()=>void}{
  const {ask,stop}=pool(()=>new Worker(new URL('./level.worker.ts',import.meta.url),{type:'module'}))
  return {stop,
    games:(project,testers)=>Promise.all(testers.map(async tester=>{
      const run=await ask<Outcome>({project,base,tester})
      played()
      return run
    })),
    idle:project=>ask<boolean>({project,base})}
}
