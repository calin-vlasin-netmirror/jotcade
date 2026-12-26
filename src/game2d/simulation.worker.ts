import { createWorld, frame, inputLimit, tickWorld, type World } from './rules'
import { CHAIN } from './quests'
import { decodeWorldInput, encodeWorldInput, decodeMazeInput, encodeMazeInput, MAZE_STRIDE } from './resume'

// This static, same-origin worker runs only the platform's interpreter. All
// object data and rules are structured-cloned, including on saved-run replay.
let world: World | undefined
self.onmessage=({data}:MessageEvent)=>{
  try {
    let inputs=''
    if(!world){
      world=createWorld(data.spec)
      const stride=world.maze?MAZE_STRIDE:1
      if(typeof data.tape!=='string' || data.tape.length%stride || data.tape.length>inputLimit(data.spec)*stride)throw Error()
      for(let i=0;i<data.tape.length/stride;i++){
        const move=world.maze?decodeMazeInput(data.tape,i):decodeWorldInput(data.tape,i)
        if(move<0)throw Error()
        if(!world.maze && move>=CHAIN)i+=2
        tickWorld(world,move)
        if(world.status!=='running')throw Error()
      }
    }else {
      if (!Array.isArray(data) || !data.length || data.length>3)throw Error()
      // A paused chain accept fills the whole three-symbol batch. Reject
      // mixed batches before applying any movement to the world.
      if(!world.maze && data.length>1 && data.some(move=>move>=CHAIN))throw Error()
      for(const move of data){
        const encoded=world.maze?encodeMazeInput(move):encodeWorldInput(move)
        if(!encoded)throw Error()
        tickWorld(world,move)
        inputs+=encoded
        if(world.status!=='running')break
      }
    }
    self.postMessage({frame:frame(world),inputs})
  } catch {
    self.postMessage(null)
  }
}
