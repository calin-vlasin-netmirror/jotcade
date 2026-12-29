import {createFree} from './game'
import {audioEvents} from './audioEvents'
import {encode} from '../tape'
import type {CreativeProject} from '../types'
import {outcomeOf} from './daily'

let game:ReturnType<typeof createFree>|undefined,events:ReturnType<typeof audioEvents>|undefined
// The Studio asks for the state when its creator points at something.
function look(){try{return game?.snapshot()}catch{return undefined}}
self.onmessage=({data}:MessageEvent<{project:CreativeProject;resume:string}|{look:true}|number[]>)=>{
  if('look' in data){self.postMessage({look:look()});return}
  try{
    let inputs=''
    if(!Array.isArray(data)){
      if(game)throw Error('Already started')
      game=createFree(data.project,data.resume)
      events=audioEvents(game)
    }else{
      if(!game||!events||!data.length||data.length>4)throw Error('Invalid input')
      for(const sample of data){
        if(game.state.status!=='running')break
        game.step(sample)
        events.capture()
        inputs+=encode(sample)
      }
    }
    const {eventValue}=game,outcome=game.state.status==='running'?undefined:outcomeOf(eventValue)
    self.postMessage({inputs,frame:game.frame(),...events.render(),...(outcome?{outcome,look:look()}:{})})
  }catch(e){
    self.postMessage({error:((e as Error).message||'Invalid game program').slice(0,150)})
  }
}
