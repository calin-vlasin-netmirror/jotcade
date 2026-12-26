import {Exchange} from '../Exchange'
import {hostedProduction} from '../deploymentTarget'
import type {Project} from '../projects'
import type {StudioScene} from './scene'

export type SceneMarketProps={
  scene:StudioScene
  selected?:string
  disabled?:boolean
  onChange:(scene:StudioScene,focus?:string)=>void
  game?:Project
}

export function SceneMarket({game,...editor}:SceneMarketProps){
  if(hostedProduction)return null
  return <Exchange games={game?[game]:[]} editor={editor}/>
}
