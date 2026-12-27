import { suggestsMaze3D } from './game3d/intent'
import {authorChecks} from './creative/authorChecks'
import {planningHints} from './director/architecture'
import {asksForReview,needsChoiceReview,studioIntent} from './studioFlow'
import {requestsResearch} from './studioIdeas'

type Mode = 'world' | 'runner' | '3d'
export function homeBuild(idea:string,mode?:Mode){
  const prompt=idea.trim()
  if(!prompt||studioIntent(prompt)==='chat'||asksForReview(prompt)||needsChoiceReview([],prompt,undefined)||
    requestsResearch(prompt)||planningHints(prompt).length)return
  const checks=authorChecks(prompt)
  if(checks.format||checks.error)return
  const engine=mode==='runner'?'runner':mode==='3d'&&suggestsMaze3D(prompt)?'fps':'creative'
  return {action:'start',mode:'autonomous',prompt,engine,
    format:mode==='3d'?'3d':mode?'2d':'auto',...(!mode?{autoRoute:true}:{})}
}

export function openStudio(idea:string,mode?:Mode,creative=true) {
  try {
    sessionStorage.setItem('jotcade.studio.idea',idea.trim())
  } catch {
    return false
  }
  // Explicit Auto prevents a previous Studio tab preference from taking over a new idea.
  const format = mode==='3d' ? (suggestsMaze3D(idea)?'fps':'3d') : mode ? '2d' : 'auto'
  location.assign(creative
    ? '/studio?mode=creative&format='+format
    : mode==='3d'?'/studio?mode=3d':mode==='world'?'/studio?mode=2d':'/studio')
  return true
}
