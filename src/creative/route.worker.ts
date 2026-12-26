import type {CreativeProject} from './types'
import {checkVariations} from './variations'
import {findRoute} from './routeFinder'

// One disposable Worker for one local search. The main thread owns the deadline.
self.onmessage=({data}:{data:CreativeProject})=>{
  try{
    const result=findRoute(data,{progress:attempts=>postMessage({attempts})})
    // An optional comparison must never prevent replay of a proven win.
    let variations:ReturnType<typeof checkVariations>=[]
    try{if(result.route)variations=checkVariations(data,result.route.actions)}catch{/* The original replay still stands. */}
    postMessage({result,variations})
  }catch{postMessage({error:true})}
}
