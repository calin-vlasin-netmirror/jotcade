import { createCreative, type CreativeInput } from './physics'
import { checkProject } from './project'

// Only the trusted simulation and bounded Jot interpreter run in this worker.
// Return the current scene and the new input suffix, never the whole project.
let game:ReturnType<typeof createCreative>|undefined
self.onmessage=({data})=>{
  try{
    const start=game?.state.tick??0
    if(!game){
      if(checkProject(data.project).length)throw Error()
      game=createCreative(data.project,data.resume)
      self.postMessage({frame:game.state,inputs:''})
      return
    }
    if(!Array.isArray(data)||data.length<1||data.length>4)throw Error()
    for(const input of data as CreativeInput[])game.step(input)
    self.postMessage({frame:game.state,inputs:game.save().slice(start*4)})
  }catch{
    self.postMessage(null)
  }
}
